import { createReadStream, existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { type ClientMessage, type ServerMessage, isGameKind, isLeaderGame } from '../shared/types.ts';
import { isIcon, isReaction } from '../shared/emoji.ts';
import { FIND_REWARD, isLookId } from '../shared/looks.ts';
import { THEME_CODES, codeOfLook, lookOf } from './secrets.ts';
import { BUYBACK_BELOW, BUYBACK_NAMES, BUYBACKS_PER_DAY } from '../shared/buyback.ts';
import { Buybacks, buybacksLeft, noteBuyback } from './buyback.ts';
import { creditWeekly, weeklyAvailable } from './weekly.ts';
import { objectivesView, whenObjectiveDone } from './objectives.ts';
import { validTimeZone } from './npc.ts';
import { giveGifts } from './gifts.ts';
import { accountApi, cleanName, usernameProblem } from './accounts.ts';
import { type AnyTable, GAME_NAMES, OPEN_GAMES, type TableSnapshot, openTable, parsePermanent, reconcileChips, restoreTable, saveTable } from './games.ts';
import type { HoldemRoom } from './holdem/room.ts';
import type { CrapsRoom } from './craps/room.ts';
import type { RouletteRoom } from './roulette/room.ts';
import type { ShoveltossRoom } from './shoveltoss/room.ts';
import type { BaccaratRoom } from './baccarat/room.ts';
import { Jackpot, type JackpotSnapshot } from './slots/jackpot.ts';
import { GameError, NO_TIMERS, Room, isGameError, newCode } from './room.ts';
import { GlobalChat } from './chat.ts';
import { type Wallet, Wallets, creditBuyback, findSecretTable, publicId } from './wallets.ts';
import { backUp, loadSave, writeSave } from './savefile.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 3100);
// 0.0.0.0 lets phones and other computers on the same network open the game.
const HOST = process.env.HOST ?? '0.0.0.0';
const DEV = process.env.NODE_ENV !== 'production';
// Saved tables live in DATA_DIR if set, else on the Railway volume when one is attached (Railway
// sets RAILWAY_VOLUME_MOUNT_PATH), else in data/ next to the code.
const DATA_DIR = process.env.DATA_DIR ?? process.env.RAILWAY_VOLUME_MOUNT_PATH ?? path.join(root, 'data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');
/**
 * A one-time fresh start: with RESET_SAVE set to a label (e.g. "pre-1.0"), the first start that
 * finds a save made before that reset moves it aside as a dated backup on the same volume and
 * starts with nobody's wallet and no tables. The label goes into every save after, so restarting
 * with it still set changes nothing; a new label resets again.
 */
const RESET_SAVE = process.env.RESET_SAVE?.trim() || null;
const IDLE_ROOM_MS = 30 * 60 * 1000; // forget a table nobody has been at for half an hour
const AWAY_SEAT_MS = 5 * 60 * 1000; // free the seat of someone gone this long

// ─── Rooms and persistence ───────────────────────────────────────────────

const chat = new GlobalChat();
const rooms = new Map<string, AnyTable>();
const sockets = new Map<AnyTable, Set<WebSocket>>();

/** The table as a blackjack table, for blackjack's own moves; anything else refuses them. */
function blackjack(room: AnyTable): Room {
  if (room.game !== 'blackjack') throw new GameError("That isn't a move at this table.");
  return room;
}

/** The table as a Hold'em table, for poker's own moves. */
function holdem(room: AnyTable): HoldemRoom {
  if (room.game !== 'holdem') throw new GameError("That isn't a move at this table.");
  return room;
}

/** The table as a craps table, for craps' own moves. */
function craps(room: AnyTable): CrapsRoom {
  if (room.game !== 'craps') throw new GameError("That isn't a move at this table.");
  return room;
}

/** The table as a roulette table, for roulette's own moves. */
function roulette(room: AnyTable): RouletteRoom {
  if (room.game !== 'roulette') throw new GameError("That isn't a move at this table.");
  return room;
}

/** The table as a baccarat table, for its own moves. */
function baccarat(room: AnyTable): BaccaratRoom {
  if (room.game !== 'baccarat') throw new GameError("That isn't a move at this table.");
  return room;
}

/** The table as a Shoveltoss table, for its own moves. */
function shoveltoss(room: AnyTable): ShoveltossRoom {
  if (room.game !== 'shoveltoss') throw new GameError("That isn't a move at this table.");
  return room;
}

const POKER_MOVES = ['fold', 'check', 'call', 'bet', 'raise', 'allin'];
// A wallet is in use while its owner is remembered at any table; those are never evicted.
const buybacks = new Buybacks();
/** Weekly games (server/weekly.ts): the same games as buybacks, kept apart so one can't stand in for the other. */
const weeklies = new Buybacks();
/** Casino-wide progressive jackpot shared by every slots lounge. */
const jackpot = new Jackpot();
const wallets = new Wallets((token) => [...rooms.values()].some((r) => r.players.has(token)));

/**
 * Tables that always exist and are never cleaned up, from PERMANENT_TABLES: comma-separated
 * four-letter codes, each optionally followed by its game, e.g. "HOME,POKR:holdem" (blackjack when
 * left out). Handy for a standing table friends can bookmark.
 */
const permanent = parsePermanent(process.env.PERMANENT_TABLES ?? '');
for (const w of permanent.warnings) console.warn(w);
const PERMANENT = permanent.tables;

// The secret tables (server/secrets.ts) are permanent blackjack tables too, so their codes
// always work and a random new table can never be given one.
for (const code of THEME_CODES) {
  if (PERMANENT.has(code) && PERMANENT.get(code) !== 'blackjack') console.warn(`Ignoring PERMANENT_TABLES for ${code}: it's a secret blackjack table`);
  PERMANENT.set(code, 'blackjack');
}

/**
 * Make sure every permanent table exists, e.g. after a restart or the first time it's listed. A
 * saved table that plays a different game from the one now asked for is closed and opened again
 * as the new game.
 */
function openPermanentTables() {
  for (const [code, game] of PERMANENT) {
    const existing = rooms.get(code);
    if (existing?.game === game) continue;
    if (existing) {
      console.warn(`Permanent table ${code} was ${GAME_NAMES[existing.game].toLowerCase()}; opening it as ${GAME_NAMES[game].toLowerCase()}`);
      existing.destroy();
    }
    rooms.set(code, openTable(game, code, broadcast, wallets, undefined, undefined, jackpot));
  }
  const list = [...PERMANENT].map(([code, game]) => (game === 'blackjack' ? code : `${code} (${GAME_NAMES[game]})`));
  console.log(`Permanent tables: ${list.join(', ')}`);
}

/**
 * What's saved to disk: everyone's wallet, and who sits at which table. Version 3 records each
 * table's game; version 2 (no game: all blackjack) and version 1 (a bare list of tables holding
 * their own bankrolls) still load.
 */
interface SaveFile {
  version: 2 | 3;
  wallets: Wallet[];
  rooms: TableSnapshot[];
  /** Shared slots progressive jackpot state. */
  jackpot?: JackpotSnapshot;
  /** The RESET_SAVE this save was made after, if any. */
  reset?: string;
}

/** The reset this server's saves are made after: RESET_SAVE once it has been done, else the save's own. */
let resetDone: string | undefined;

/** Authenticated players, including those reading chat away from a table. */
const socketToken = new WeakMap<WebSocket, string>();

function sendState(room: AnyTable) {
  const set = sockets.get(room);
  if (!set?.size) return;
  // One view per player: Hold'em shows each player only their own cards. Blackjack's and roulette's
  // views are the same for everyone, so they're made once.
  const shared = room.game !== 'holdem' ? JSON.stringify({ t: 'state', state: room.view() } satisfies ServerMessage) : null;
  for (const ws of set) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    ws.send(shared ?? JSON.stringify({ t: 'state', state: room.view(socketToken.get(ws)) } satisfies ServerMessage));
  }
}

/** A daily objective done: its player's browsers are told (the money is already in their bankroll). */
whenObjectiveDone((token, { objective, reward }) => {
  const message = JSON.stringify({ t: 'objective', label: objective.label, tier: objective.tier, reward } satisfies ServerMessage);
  for (const set of sockets.values()) for (const ws of set) if (socketToken.get(ws) === token && ws.readyState === WebSocket.OPEN) ws.send(message);
  scheduleSave();
});

function broadcast(room: AnyTable) {
  sendState(room);
  // A wallet is shared between tables, so anyone also seated elsewhere shows the new balance there too.
  // Slots lounges also share the progressive jackpot, so every open slots lounge sees the pot update.
  for (const other of rooms.values()) {
    if (other !== room && ((room.game === 'slots' && other.game === 'slots') || [...room.players.keys()].some((t) => other.players.has(t)))) sendState(other);
  }
  scheduleSave();
}

/** Money a token has riding on rounds still being played, at any table. */
const staked = (token: string) => [...rooms.values()].reduce((sum, r) => sum + r.stakedFor(token), 0);

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(save, 1500);
}
let saveFailed = false;
function save() {
  saveTimer = null;
  try {
    const data: SaveFile = { version: 3, wallets: wallets.snapshot(staked), rooms: [...rooms.values()].map(saveTable), jackpot: jackpot.snapshot(), reset: resetDone };
    // Never half-written, and backed up hourly and daily (server/savefile.ts).
    writeSave(DATA_FILE, JSON.stringify(data));
    backUp(DATA_FILE);
    if (saveFailed) console.log(`Saving tables to ${DATA_FILE} works again`);
    saveFailed = false;
  } catch (e) {
    // Keep the game running; say so once rather than on every change.
    if (!saveFailed) console.error(`Could not save tables to ${DATA_FILE}:`, e);
    saveFailed = true;
  }
}

function load() {
  console.log(`Saved tables: ${DATA_FILE}`);
  if (process.env.RAILWAY_ENVIRONMENT && !process.env.RAILWAY_VOLUME_MOUNT_PATH && !process.env.DATA_DIR) {
    console.warn('No Railway volume is attached, so tables and bankrolls are lost on every redeploy.');
  }
  // An unreadable save falls back to the newest good backup, and with none the server won't start
  // (this throws), so it never starts empty and then saves over everyone.
  const loaded = loadSave(DATA_FILE);
  if (!loaded) {
    console.log('No saved tables yet, starting fresh');
    // A brand new save counts as made after any reset asked for.
    resetDone = RESET_SAVE ?? undefined;
    return;
  }
  {
    const data = loaded.data as SaveFile | TableSnapshot[];
    const madeAfter = Array.isArray(data) ? undefined : data.reset;
    if (RESET_SAVE && madeAfter !== RESET_SAVE) {
      // Moved aside rather than deleted: to undo, stop the server and rename it back to rooms.json.
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backup = path.join(DATA_DIR, `rooms.before-${RESET_SAVE.replace(/[^\w.-]/g, '_')}-${stamp}.json`);
      let backedUp = false;
      try {
        renameSync(DATA_FILE, backup);
        backedUp = true;
      } catch (e) {
        // No backup, no reset: carry on with the save as it is rather than lose it.
        console.error(`Could not move the save aside for RESET_SAVE=${RESET_SAVE}, so it isn't reset:`, e);
      }
      if (backedUp) {
        resetDone = RESET_SAVE;
        jackpot.reset();
        const people = Array.isArray(data) ? 0 : data.wallets.length;
        console.log(`Reset the save (RESET_SAVE=${RESET_SAVE}): ${people} wallet(s) and their tables moved to ${backup}; starting fresh`);
        save();
        return;
      }
    }
    resetDone = madeAfter;
    // Older saves are a bare list of tables, each holding its own bankrolls; Room.restore turns
    // those into wallets.
    const saved = Array.isArray(data) ? { wallets: [], rooms: data } : data;
    jackpot.restore('jackpot' in saved ? saved.jackpot : undefined);
    for (const w of saved.wallets) wallets.put(w);
    for (const s of saved.rooms) {
      // One table that can't come back is left out (its chips go home below), not everyone.
      let table: ReturnType<typeof restoreTable> = null;
      try {
        table = restoreTable(s, broadcast, wallets, jackpot);
      } catch (e) {
        console.error(`Left out saved table ${s.code}: it couldn't be restored:`, e);
        continue;
      }
      if (table) rooms.set(s.code, table);
      else console.warn(`Left out saved table ${s.code}: its game (${s.game}) isn't open here`);
    }
    // Chips a wallet had on a table that didn't come back go back into its bankroll.
    for (const [token, amount] of reconcileChips(wallets, rooms.values())) {
      console.log(`Returned $${amount} of chips to ${wallets.get(token).name ?? token.slice(0, 6)}'s bankroll from a table that's gone`);
    }
    const note = Array.isArray(data) ? ', moving bankrolls from tables into wallets' : ` and ${saved.wallets.length} wallet(s)`;
    console.log(`Restored ${rooms.size} table(s)${note} from ${loaded.file}`);
  }
}

// Every half minute, free the seats of people who've been away five minutes, and settle buyback
// games left untouched for fifteen at whatever they'd secured.
setInterval(() => {
  for (const room of rooms.values()) room.freeAwaySeats(AWAY_SEAT_MS);
  for (const [token, amount] of buybacks.abandoned()) {
    const at = [...rooms.values()].find((r) => r.players.has(token));
    if (!at?.grantBuyback(token, amount)) creditBuyback(wallets.get(token), amount);
    scheduleSave();
  }
  for (const [token, amount] of weeklies.abandoned()) {
    if (!wallets.has(token)) continue;
    creditWeekly(wallets.get(token), amount);
    for (const r of rooms.values()) if (r.players.has(token)) broadcast(r);
    scheduleSave();
  }
}, 30_000).unref();

setInterval(() => {
  for (const [code, room] of rooms) {
    if (!PERMANENT.has(code) && room.connectedCount === 0 && Date.now() - room.lastActive > IDLE_ROOM_MS) {
      room.destroy();
      rooms.delete(code);
      sockets.delete(room);
      scheduleSave();
    }
  }
  wallets.prune();
  for (const l of limits) l.sweep();
  // Every minute, so a table goes close to its half hour rather than up to ten minutes after.
}, 60 * 1000).unref();

// ─── HTTP ────────────────────────────────────────────────────────────────

let handler: http.RequestListener;

/**
 * Which build this server is serving: the name of its main script, which changes with every
 * build (index-DeCaTfbe). Pages compare it with the script they're running, so one that started
 * before a deploy finds out and reloads (src/build.tsx). Null in development, where Vite updates
 * pages itself.
 */
const BUILD: string | null = (() => {
  if (DEV) return null;
  try {
    return readFileSync(path.join(root, 'dist', 'index.html'), 'utf8').match(/\/assets\/(index-[\w-]+)\.js/)?.[1] ?? null;
  } catch {
    return null;
  }
})();
const server = http.createServer((req, res) => {
  secure(res);
  // A mistake handling one request answers that request with an error; it never takes the server,
  // and everyone's tables, down with it.
  try {
    if (handOff(req, res)) return;
    if (req.url?.startsWith('/api/')) return api(req, res);
    handler(req, res);
  } catch (e) {
    failed(res, e);
  }
});

/** Answers a request that went wrong with a plain 500, once, and logs why. */
function failed(res: http.ServerResponse, e: unknown) {
  console.error('A request failed:', e);
  if (res.headersSent) return res.destroy();
  res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Something went wrong.');
}

/** A URL path with its %-escapes decoded, or null if one is malformed (a lone "%"), which would make decodeURIComponent throw. */
function decodePath(p: string): string | null {
  try {
    return decodeURIComponent(p);
  } catch {
    return null;
  }
}

/**
 * Headers on every answer: no other site may show the casino in a frame (where a hidden click
 * could place a bet), addresses (with table codes in them) aren't sent to other sites, files are
 * only ever what their type says, and the browser offers the page no camera, microphone or
 * location. In production, browsers are also told to come back over HTTPS only.
 */
function secure(res: http.ServerResponse) {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'same-origin');
  res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (!DEV) res.setHeader('strict-transport-security', 'max-age=31536000');
}

/**
 * The page's content security policy (production only: Vite's development server runs scripts of
 * its own). Only the site's own scripts run, so text from a player that was ever mishandled still
 * couldn't run as code; the game socket may only reach this same host. Styles may be inline for
 * the style attributes the components set; images and sounds may come from data: and blob: URLs
 * (the felt's texture, the 3D pit's canvases).
 */
function contentPolicy(req: http.IncomingMessage) {
  const host = String(req.headers.host ?? '').toLowerCase();
  const socket = /^[a-z0-9.-]+(:\d+)?$/.test(host) ? ` wss://${host} ws://${host}` : '';
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${socket}`,
    "media-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * One address for everyone: with CANONICAL_HOST set (e.g. "buddies.casino"), opening the game on
 * any other address (the old Railway one, www) lands on a tiny hand-off page that forwards the
 * browser there, carrying its saved game data (player token, name, icon, last table, settings)
 * after a "#", which browsers never send to a server; src/migrate.ts adopts it on arrival. A
 * server redirect couldn't: only the browser can read what it saved for the old address.
 *
 * Only page loads are handed off, with a 200 so Railway's health check still passes. Files, the
 * API and the game socket keep working on every address, so a tab opened before still plays.
 */
const CANONICAL_HOST = (() => {
  const h = process.env.CANONICAL_HOST?.trim().toLowerCase();
  if (!h) return null;
  if (/^[a-z0-9.-]+$/.test(h)) return h;
  console.warn(`Ignoring CANONICAL_HOST "${h}": give a bare host name like buddies.casino`);
  return null;
})();

function handOff(req: http.IncomingMessage, res: http.ServerResponse) {
  if (!CANONICAL_HOST || req.method !== 'GET') return false;
  const fwd = req.headers['x-forwarded-host'];
  const host = String((Array.isArray(fwd) ? fwd[0] : fwd) ?? req.headers.host ?? '')
    .split(':')[0]
    .toLowerCase();
  if (!host || host === CANONICAL_HOST) return false;
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  // Page loads only: not the API, the socket, or files (anything with an extension).
  if (path.startsWith('/api/') || path === '/ws' || /\.[a-z0-9]+$/i.test(path)) return false;
  const target = JSON.stringify(`https://${CANONICAL_HOST}`);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Moving to ${CANONICAL_HOST}</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1c1210;color:#f5eddc;font:16px system-ui,sans-serif">
<p>Taking you to <a style="color:#e6cc90" href="https://${CANONICAL_HOST}/">${CANONICAL_HOST}</a>…</p>
<script>
  var data = {};
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key && key.indexOf('holecard.') === 0) data[key] = localStorage.getItem(key);
    }
  } catch (e) {}
  var to = ${target} + location.pathname + location.search;
  location.replace(Object.keys(data).length ? to + '#migrate=' + encodeURIComponent(JSON.stringify(data)) : to);
</script>
</body>
</html>`);
  return true;
}

/** Reads a small JSON request body; null if it's too big or isn't JSON. */
function readJson(req: http.IncomingMessage, limit = 1024): Promise<unknown> {
  return new Promise((resolve) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > limit) {
        resolve(null);
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

/**
 * The read-only HTTP endpoints:
 * - GET /api/leaderboard: the top 50 for the leaderboard page. The page sends your player token in
 *   a header (never the URL) so the server can mark where you stand.
 * - GET /api/tables: public tables with a seat free, empty ones too, for the lobby: busiest
 *   first, at most 20 of each game.
 * - GET /api/profile: your own profile and card back collection, by the token header.
 * - GET /api/players/K7Q2-M9XD: anyone's record by their public ID, for their profile page.
 * - GET /api/build: { build }, the build being served, for pages left open across a deploy (src/build.tsx).
 * And the weekly game (server/weekly.ts), by the token header, the time zone in x-time-zone:
 * - GET /api/weekly: { available, view? }, view being a game you've started and not collected.
 * - POST /api/weekly/start: starts this week's game (or returns the one you're playing), using up the week.
 * - POST /api/weekly/move, { move }: a move in it. POST /api/weekly/collect: { amount }, into your bankroll.
 * And POST /api/profile, { name, emoji }: your username and icon, from the profile page. They're
 * saved to your wallet and shown straight away at any table you're sitting at; the name must be
 * free (server/accounts.ts), and the old one is released.
 * And the account endpoints under /api/account (server/accounts.ts): checking a username, signing
 * up, logging in and setting a password.
 * And in development only, POST /api/dev/reset?what=collection|everything|broke, to start your
 * collection (or bankroll and stats too) over, or go broke to try the buyback games, while
 * testing; production answers 404.
 */
function api(req: http.IncomingMessage, res: http.ServerResponse) {
  const reply = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname;
  const header = req.headers['x-player-token'];
  const token = typeof header === 'string' && header.length >= 16 && header.length <= 64 ? header : null;
  if (DEV && req.method === 'POST' && path === '/api/dev/reset') {
    const what = url.searchParams.get('what');
    if (!token || !wallets.reset(token, what === 'everything', what === 'broke')) return reply(404, { error: 'No profile to reset.' });
    // Anyone at a table with this player sees the new bankroll straight away.
    for (const r of rooms.values()) if (r.players.has(token)) broadcast(r);
    scheduleSave();
    return reply(200, wallets.profile(token, staked(token)));
  }
  if (
    accountApi(req.method ?? 'GET', path, url.searchParams, {
      wallets,
      token,
      ip: clientIp(req),
      allow: (kind, key) =>
        (kind === 'check' ? nameChecks : kind === 'signup' ? signupsPerHour : key === clientIp(req) ? loginsByIp : loginsByName).take(key),
      body: () => readJson(req),
      reply,
      profile: (t) => wallets.profile(t, staked(t)),
      renamed: (t, name) => {
        for (const r of rooms.values()) if (r.rename(t, name)) broadcast(r);
      },
      changed: scheduleSave,
    })
  )
    return;
  if (path === '/api/weekly' || path.startsWith('/api/weekly/')) {
    if (!apiReads.take(clientIp(req))) return reply(429, { error: 'Too many requests. Try again in a minute.' });
    // Only someone with a bankroll plays: a newcomer gets theirs when they first sit down.
    if (!token || !wallets.has(token)) return reply(200, { available: false });
    const w = wallets.get(token);
    const tz = req.headers['x-time-zone'];
    if (req.method === 'GET' && path === '/api/weekly') {
      const view = weeklies.current(token);
      return reply(200, view ? { available: true, view } : { available: weeklyAvailable(w, tz) });
    }
    if (req.method !== 'POST') return reply(404, { error: 'Not found' });
    if (path === '/api/weekly/start') {
      const open = weeklies.current(token);
      if (open) return reply(200, open);
      // Development can play it again whenever asked to, for working on it.
      if (!weeklyAvailable(w, tz) && !(DEV && url.searchParams.has('again'))) return reply(409, { error: "You've had this week's game. Come back next week." });
      w.weeklyAt = Date.now();
      scheduleSave();
      return reply(200, weeklies.begin(token, BUYBACK_BELOW));
    }
    if (path === '/api/weekly/move') {
      void readJson(req)
        .then((body) => {
          const move = (body as { move?: unknown } | null)?.move;
          const view = move && typeof move === 'object' ? weeklies.move(token, move as never) : null;
          reply(view ? 200 : 400, view ?? { error: "That move isn't one you can make." });
        })
        .catch((e) => failed(res, e));
      return;
    }
    if (path === '/api/weekly/collect') {
      const amount = weeklies.collect(token);
      if (amount === null) return reply(400, { error: 'Nothing to collect yet.' });
      creditWeekly(w, amount);
      // Anyone at a table with this player sees the new bankroll straight away.
      for (const r of rooms.values()) if (r.players.has(token)) broadcast(r);
      scheduleSave();
      return reply(200, { amount });
    }
    return reply(404, { error: 'Not found' });
  }
  if (req.method === 'POST' && path === '/api/profile') {
    if (!apiReads.take(clientIp(req))) return reply(429, { error: 'Too many requests. Try again in a minute.' });
    if (!token) return reply(400, { error: 'Reload the page and try again.' });
    void readJson(req).then((body) => {
      const b = (body ?? {}) as { name?: unknown; emoji?: unknown };
      const name = cleanName(b.name);
      const problem = usernameProblem(wallets, name, token);
      if (problem) return reply(400, { error: problem });
      const emoji = b.emoji === null || b.emoji === undefined || b.emoji === '' ? null : b.emoji;
      if (emoji !== null && !isIcon(emoji)) return reply(400, { error: "That icon isn't one of the choices." });
      // Never sat down: nothing to save on the server yet; the name is kept on the device until you do.
      if (!wallets.has(token)) return reply(200, null);
      const w = wallets.setUsername(token, name);
      w.emoji = emoji;
      for (const r of rooms.values()) if (r.rename(token, name)) broadcast(r);
      scheduleSave();
      reply(200, wallets.profile(token, staked(token)));
    }).catch((e) => failed(res, e));
    return;
  }
  if (req.method === 'GET' && path.startsWith('/api/players/')) {
    if (!apiReads.take(clientIp(req))) return reply(429, { error: 'Too many requests. Try again in a minute.' });
    const id = decodePath(path.slice('/api/players/'.length));
    const player = id === null ? null : wallets.player(id.toUpperCase());
    return player ? reply(200, player) : reply(404, { error: "There's no player with that ID." });
  }
  // The build being served, so a page left open across a deploy knows it's out of date.
  if (req.method === 'GET' && path === '/api/build') return reply(200, { build: BUILD });
  if (req.method !== 'GET' || !['/api/leaderboard', '/api/tables', '/api/profile', '/api/objectives', '/api/jackpot'].includes(path)) return reply(404, { error: 'Not found' });
  if (!apiReads.take(clientIp(req))) return reply(429, { error: 'Too many requests. Try again in a minute.' });
  if (path === '/api/jackpot') return reply(200, jackpot.view());
  if (path === '/api/tables') {
    // Development lists every table, private and full ones too (themed tables first), so they
    // can be opened from the lobby while working on them. Production lists public tables with a
    // seat free, empty or not, until they're forgotten.
    const listed = [...rooms.values()].map((r) => r.listing(DEV)).filter((l) => l !== null);
    listed.sort(
      (a, b) =>
        Number(!!b.theme) - Number(!!a.theme) || b.people.length - a.people.length || b.open - a.open || a.code.localeCompare(b.code),
    );
    // A cap for each game, so one game's empty tables can't crowd another's out of the list.
    const shown = new Map<string, number>();
    const capped = listed.filter((l) => {
      const n = (shown.get(l.game) ?? 0) + 1;
      shown.set(l.game, n);
      return n <= (DEV ? 100 : 20);
    });
    return reply(200, capped);
  }
  if (path === '/api/profile') return reply(200, token ? wallets.profile(token, staked(token)) : null);
  // Today's daily objectives (server/objectives.ts) and how far you've got, in your own day: the
  // time zone you sat down in, else this request's x-time-zone.
  if (path === '/api/objectives') {
    const tz = req.headers['x-time-zone'];
    const w = token && wallets.has(token) ? wallets.get(token) : null;
    if (w && !validTimeZone(w.tz) && validTimeZone(tz)) w.tz = tz;
    return reply(200, objectivesView(w, tz));
  }
  const game = url.searchParams.get('game');
  reply(200, wallets.leaderboard(token, 50, isLeaderGame(game) ? game : 'all'));
}

if (DEV) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root,
    appType: 'spa',
    server: { middlewareMode: true, hmr: { server } },
  });
  handler = (req, res) => vite.middlewares(req, res);
} else {
  const dist = path.join(root, 'dist');
  if (!existsSync(dist)) throw new Error('No build found. Run `pnpm build` first.');
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json',
    '.mp3': 'audio/mpeg',
  };
  handler = (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const wanted = decodePath(url.pathname);
    if (wanted === null || wanted.includes('\0')) {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('That address is malformed.');
    }
    let file = path.join(dist, path.normalize(wanted));
    // Inside the build and nowhere else: not even a folder beside it whose name starts the same.
    const inside = file.startsWith(dist + path.sep);
    if (!inside || !existsSync(file) || statSync(file).isDirectory()) {
      // Missing hashed bundles (e.g. a lazy chunk from before a deploy) are 404, not index.html.
      if (wanted.startsWith('/assets/')) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        return res.end('Not found.');
      }
      file = path.join(dist, 'index.html');
    }
    const ext = path.extname(file);
    if (ext === '.html') res.setHeader('content-security-policy', contentPolicy(req));
    // Never store index.html in browser/proxy caches or BFCache, so a page can't revert to an old
    // bundle whose hashed assets are still cached locally for a year.
    const cache = file.includes(`${path.sep}assets${path.sep}`)
      ? 'public, max-age=31536000, immutable'
      : ext === '.html'
        ? 'no-store'
        : 'no-cache';
    res.writeHead(200, {
      'content-type': types[ext] ?? 'application/octet-stream',
      'cache-control': cache,
    });
    createReadStream(file)
      .on('error', (e) => failed(res, e))
      .pipe(res);
  };
}

// ─── Abuse limits ────────────────────────────────────────────────────────
// None of these are felt in normal play. They stop a script from opening tables or wallets
// without end, guessing table codes, or flooding the server with messages.

/** Most tables open at once. Far below the ~330,000 codes, so finding a free one stays instant. */
const MAX_ROOMS = 500;
/** An empty table can be closed to make room once it's been quiet this long. */
const EVICTABLE_AFTER_MS = 15 * 60 * 1000;
// The limits by address are loose enough for a group on one network (friends on one Wi-Fi, an
// office, or a phone carrier that puts many people behind one address), and still stop one script.
const MAX_CONNECTIONS_PER_IP = 60;
const MAX_MESSAGES_PER_SECOND = 20;

/** Allows `max` events per key in any `windowMs`. */
class RateLimit {
  private readonly hits = new Map<string, number[]>();
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}
  take(key: string) {
    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    const ok = recent.length < this.max;
    if (ok) recent.push(now);
    this.hits.set(key, recent);
    return ok;
  }
  /** Drop keys with nothing recent, so the map doesn't grow forever. */
  sweep() {
    const now = Date.now();
    for (const [key, hits] of this.hits) if (hits.every((t) => now - t >= this.windowMs)) this.hits.delete(key);
  }
}

const newTablesPerMinute = new RateLimit(5, 60_000);
const newTablesPerHour = new RateLimit(20, 60 * 60_000);
const joinsPerMinute = new RateLimit(60, 60_000); // by address: also makes guessing codes impractical
const chatLimit = new RateLimit(5, 10_000); // per player, including reconnects and other tabs
// The lobby's table list six times a minute, the leaderboard page twice, and a few reads as pages
// open: room for some 40 people on one address at once.
const apiReads = new RateLimit(300, 60_000);
// Accounts (server/accounts.ts): usernames checked as they're typed and taken by an address, and
// logins by address and by username or account (the tight one: it's what stops guessing a password).
const nameChecks = new RateLimit(120, 60_000);
const signupsPerHour = new RateLimit(30, 60 * 60_000);
const loginsByIp = new RateLimit(30, 60_000);
const loginsByName = new RateLimit(10, 60_000);
const limits = [newTablesPerMinute, newTablesPerHour, joinsPerMinute, chatLimit, apiReads, nameChecks, signupsPerHour, loginsByIp, loginsByName];
const connectionsByIp = new Map<string, number>();

/**
 * The visitor's address. Behind Railway's proxy that's the first X-Forwarded-For entry, which a
 * client could forge; that only weakens the per-address limits, while the per-connection and
 * overall caps still hold. Trusting a later entry instead risks lumping everyone together.
 */
function clientIp(req: http.IncomingMessage) {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

/** Only pages served by this server may open the game socket. Clients that send no Origin pass. */
function sameOrigin(req: http.IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const fwdHost = req.headers['x-forwarded-host'];
  return host === req.headers.host || host === (Array.isArray(fwdHost) ? fwdHost[0] : fwdHost);
}

/** Room for one more table: close the longest-quiet empty one if we're at the cap. */
function makeRoomForTable() {
  if (rooms.size < MAX_ROOMS) return;
  let quietest: AnyTable | undefined;
  for (const r of rooms.values()) {
    if (
      !PERMANENT.has(r.code) &&
      r.connectedCount === 0 &&
      Date.now() - r.lastActive > EVICTABLE_AFTER_MS &&
      (!quietest || r.lastActive < quietest.lastActive)
    )
      quietest = r;
  }
  if (!quietest) throw new GameError('There are too many tables open right now. Try again in a little while.');
  quietest.destroy();
  rooms.delete(quietest.code);
  sockets.delete(quietest);
}

// ─── WebSocket ───────────────────────────────────────────────────────────

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
let reactionSeq = 0;
const rejectedOrigins = new Set<string>();

server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/ws') return; // leave Vite's HMR socket alone
  const refuse = (status: string) => {
    socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };
  if (!sameOrigin(req)) {
    const o = String(req.headers.origin);
    if (rejectedOrigins.size < 50 && !rejectedOrigins.has(o)) {
      rejectedOrigins.add(o);
      console.warn(`Refused a game connection from another site: ${o} (host ${req.headers.host})`);
    }
    return refuse('403 Forbidden');
  }
  const ip = clientIp(req);
  if ((connectionsByIp.get(ip) ?? 0) >= MAX_CONNECTIONS_PER_IP) return refuse('429 Too Many Requests');
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

const alive = new WeakSet<WebSocket>();
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate();
      continue;
    }
    alive.delete(ws);
    ws.ping();
  }
}, 25_000).unref();

wss.on('connection', (ws, req: http.IncomingMessage) => {
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));

  const ip = clientIp(req);
  connectionsByIp.set(ip, (connectionsByIp.get(ip) ?? 0) + 1);
  ws.on('close', () => {
    const n = (connectionsByIp.get(ip) ?? 1) - 1;
    if (n > 0) connectionsByIp.set(ip, n);
    else connectionsByIp.delete(ip);
  });
  const joinsHere = new RateLimit(10, 60_000);
  let lastReaction = 0;
  let second = 0;
  let messagesThisSecond = 0;

  let room: AnyTable | null = null;
  let token: string | null = null;
  const send = (m: ServerMessage) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));

  const detach = () => {
    socketToken.delete(ws);
    if (room && token) {
      sockets.get(room)?.delete(ws);
      room.disconnect(token);
    }
    room = null;
  };

  ws.on('message', async (raw) => {
    // Far beyond anyone tapping chips; a flood closes the connection.
    const now = Math.floor(Date.now() / 1000);
    if (now !== second) {
      second = now;
      messagesThisSecond = 0;
    }
    if (++messagesThisSecond > MAX_MESSAGES_PER_SECOND) return ws.close(1008, 'Too many messages');
    let msg: ClientMessage;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    try {
      if (msg.t === 'join' || msg.t === 'chat-join') {
        if (msg.t === 'chat-join' && token) return;
        if (typeof msg.token !== 'string' || msg.token.length < 16 || msg.token.length > 64)
          return send({ t: 'error', message: 'Reload the page and try again.', fatal: true });
        // Browsing the site doesn't use up the table-code guessing limit.
        if (!joinsHere.take('join') || (msg.t === 'join' && !joinsPerMinute.take(ip)))
          return send({ t: 'error', message: 'Too many tries. Wait a minute and try again.', fatal: true });
        // You sit down as your username (server/accounts.ts), whatever name the browser sent. A
        // browser without one is asked for it first (src/components/SignUp.tsx).
        const name = wallets.has(msg.token) ? wallets.get(msg.token).username : undefined;
        if (!name) return send({ t: 'error', message: 'Pick a username first: reload the page.', fatal: true });
        if (msg.t === 'chat-join') {
          token = msg.token;
          socketToken.set(ws, token);
          return send({ t: 'chat-welcome', publicId: publicId(token), chat: chat.history, build: BUILD });
        }
        detach();
        let target: AnyTable;
        if (msg.code) {
          const code = String(msg.code).toUpperCase().trim();
          const found = rooms.get(code);
          if (!found)
            return send({ t: 'error', message: `There's no table with the code ${code}. Check the code, or open a new table.`, fatal: true });
          target = found;
        } else {
          // A new table plays the game asked for: blackjack unless told otherwise.
          const game = msg.game ?? 'blackjack';
          if (!isGameKind(game)) return send({ t: 'error', message: "That isn't a game this casino plays.", fatal: true });
          if (!OPEN_GAMES.includes(game)) return send({ t: 'error', message: `${GAME_NAMES[game]} isn't open yet.`, fatal: true });
          // A look must be a card back you've collected (every one in development, for testing).
          const look = msg.look == null || msg.look === '' ? null : String(msg.look);
          if (look !== null) {
            const found = wallets.has(msg.token) ? (wallets.get(msg.token).backs ?? []) : [];
            const code = codeOfLook(look);
            if (!isLookId(look) || !code || (!DEV && !found.includes(code)))
              return send({ t: 'error', message: "You haven't found that card back yet: find its secret table first.", fatal: true });
          }
          if (!newTablesPerMinute.take(ip) || !newTablesPerHour.take(ip))
            return send({ t: 'error', message: "You've opened a lot of tables. Wait a bit before opening another.", fatal: true });
          makeRoomForTable();
          target = openTable(game, newCode((c) => rooms.has(c)), broadcast, wallets, typeof msg.stakes === 'string' ? msg.stakes : undefined, look, jackpot);
          rooms.set(target.code, target);
        }
        let player;
        try {
          player = target.join(msg.token, name, msg.tz, msg.emoji);
        } catch (e) {
          // Don't leave behind a table nobody managed to sit at.
          if (target.players.size === 0) {
            target.destroy();
            rooms.delete(target.code);
          }
          throw e;
        }
        room = target;
        token = msg.token;
        if (!sockets.has(room)) sockets.set(room, new Set());
        sockets.get(room)!.add(ws);
        socketToken.set(ws, token);
        send({ t: 'welcome', code: room.code, playerId: player.id, build: BUILD, publicId: publicId(token), chat: chat.history });
        room.connect(token);
        // The first visit to a secret themed table adds its card back to your collection and
        // FIND_REWARD to your bankroll; so does a gift from the house that's due (server/gifts.ts).
        // Everyone at the table sees the new bankroll straight away.
        const w = wallets.get(token);
        // Your own day, for counting your buybacks (server/buyback.ts).
        if (validTimeZone(msg.tz)) w.tz = msg.tz;
        send({ t: 'buybacks', ...buybacksLeft(w) });
        // The browser is told each one's look, never a code it wasn't given.
        const found = room.theme && findSecretTable(w, room.theme) ? [{ theme: room.theme }] : [];
        const gifts = giveGifts(w, msg.tz);
        for (const { theme, ...u } of [...found, ...gifts]) send({ t: 'unlocked', reward: FIND_REWARD, look: lookOf(theme), ...u });
        if (found.length || gifts.length) {
          broadcast(room);
          scheduleSave();
        }
        return;
      }

      if (msg.t === 'chat') {
        if (!token || !socketToken.has(ws) || !wallets.has(token)) throw new GameError('Pick a username first.');
        if (!chatLimit.take(token)) throw new GameError('Wait a few seconds before sending another message.');
        const out = JSON.stringify({ t: 'chat', message: chat.post(wallets.get(token), msg.text) } satisfies ServerMessage);
        for (const peer of wss.clients) {
          if (socketToken.has(peer) && peer.readyState === WebSocket.OPEN) peer.send(out);
        }
        return send({ t: 'chat-result' });
      }

      if (!room || !token) return send({ t: 'error', message: 'Join a table first.' });
      switch (msg.t) {
        // ─── Blackjack's moves ───
        case 'bet':
          blackjack(room).setBet(token, Number(msg.amount));
          break;
        case 'ready':
          blackjack(room).setReady(token, Boolean(msg.ready));
          break;
        case 'action':
          if (!['hit', 'stand', 'double', 'split', 'surrender'].includes(msg.action)) return;
          await blackjack(room).act(token, msg.action);
          break;
        case 'insurance':
          blackjack(room).insurance(token, Boolean(msg.take));
          break;
        case 'deal':
          blackjack(room).dealNow(token);
          break;
        case 'side':
          blackjack(room).setSide(token, msg.bet, Number(msg.amount));
          break;
        case 'rebet':
          blackjack(room).setRebet(token, Boolean(msg.on), msg.size === 'half' || msg.size === 'double' ? msg.size : 'same');
          break;
        case 'stack':
          blackjack(room).setStack(token, msg.limit === null ? null : Number(msg.limit));
          break;
        case 'reload':
          blackjack(room).reload(token);
          break;

        // ─── Hold'em's moves ───
        case 'poker': {
          const kind = msg.action?.kind;
          if (!POKER_MOVES.includes(kind)) return;
          holdem(room).act(token, { kind, to: msg.action.to === undefined ? undefined : Number(msg.action.to) });
          break;
        }
        case 'holdem':
          if (msg.do === 'top-up') holdem(room).topUp(token);
          else if (msg.do === 'sit-out' || msg.do === 'sit-in') holdem(room).setSittingOut(token, msg.do === 'sit-out');
          break;

        // ─── Roulette's moves ───
        case 'roulette': {
          const move = msg.move;
          if (move?.kind === 'bets') roulette(room).setBets(token, move.bets);
          else if (move?.kind === 'ready') roulette(room).setReady(token, Boolean(move.ready));
          else if (move?.kind === 'now') roulette(room).spinNow(token);
          else if (move?.kind === 'same') roulette(room).setSameBets(token, Boolean(move.on));
          break;
        }

        // ─── Craps' moves ───
        case 'craps': {
          const move = msg.move;
          if (move?.kind === 'bets') craps(room).setBets(token, move.bets);
          else if (move?.kind === 'clear') craps(room).clearBets(token);
          else if (move?.kind === 'roll') craps(room).roll(token);
          else if (move?.kind === 'shoot') craps(room).setShoots(token, Boolean(move.on));
          else if (move?.kind === 'ready') craps(room).setReady(token, Boolean(move.ready));
          break;
        }

        // ─── Shoveltoss's moves ───
        case 'shoveltoss': {
          const move = msg.move;
          if (move?.kind === 'bets') shoveltoss(room).setBets(token, move.bets);
          else if (move?.kind === 'ready') shoveltoss(room).setReady(token, Boolean(move.ready));
          else if (move?.kind === 'now') shoveltoss(room).tossNow(token);
          break;
        }

        case 'slots':
          if (room.game !== 'slots') throw new GameError("That isn't a move at this table.");
          room.play(token, msg.bet, msg.serial, msg.free);
          break;
        // ─── Baccarat's moves ───
        case 'baccarat': {
          const move = msg.move;
          if (move?.kind === 'bets') baccarat(room).setBets(token, move.bets);
          else if (move?.kind === 'ready') baccarat(room).setReady(token, Boolean(move.ready));
          else if (move?.kind === 'now') baccarat(room).dealNow(token);
          break;
        }

        // ─── Every table ───
        // Buyback mini games replace the free $1,000 rebuy (server/buyback.ts).
        case 'buyback': {
          // Development can pick a game and play it whatever your bankroll; production can't.
          const game = DEV && msg.game && msg.game in BUYBACK_NAMES ? msg.game : undefined;
          // One started and not collected carries on, whatever the count.
          if (game || buybacks.current(token)) {
            send({ t: 'buyback', view: buybacks.begin(token, BUYBACK_BELOW, game) });
            break;
          }
          const floor = room.buybackFloor(token);
          const w = wallets.get(token);
          if (buybacksLeft(w).left === 0)
            throw new GameError(`That's your ${BUYBACKS_PER_DAY} buybacks for today. You get ${BUYBACKS_PER_DAY} more tomorrow.`);
          noteBuyback(w);
          send({ t: 'buyback', view: buybacks.begin(token, floor) });
          send({ t: 'buybacks', ...buybacksLeft(w) });
          scheduleSave();
          break;
        }
        case 'buyback-move': {
          const view = buybacks.move(token, msg.move);
          if (view) send({ t: 'buyback', view });
          break;
        }
        case 'buyback-collect': {
          const game = buybacks.current(token)?.game;
          const amount = buybacks.collect(token);
          if (game && amount !== null) room.grantBuyback(token, amount);
          send({ t: 'buyback', view: null });
          scheduleSave();
          break;
        }
        case 'emoji':
          room.setEmoji(token, msg.emoji);
          break;
        case 'visibility':
          room.setPublic(token, Boolean(msg.public));
          break;
        case 'react': {
          // A few a second at most; extra taps are dropped rather than refused.
          const playerId = room.seatedId(token);
          if (!isReaction(msg.emoji) || !playerId || Date.now() - lastReaction < 400) break;
          lastReaction = Date.now();
          const out = JSON.stringify({ t: 'reaction', id: ++reactionSeq, playerId, emoji: msg.emoji } satisfies ServerMessage);
          for (const peer of sockets.get(room) ?? []) if (peer.readyState === WebSocket.OPEN) peer.send(out);
          break;
        }
        case 'leave':
          room.leave(token);
          detach();
          send({ t: 'left' });
          break;
      }
    } catch (e) {
      if (msg?.t === 'chat') {
        if (!isGameError(e)) console.error(e);
        send({ t: 'chat-result', error: isGameError(e) ? e.message : 'Could not send your message.' });
      } else if (isGameError(e)) send({ t: 'error', message: e.message, fatal: msg.t === 'join' });
      else {
        console.error(e);
        send({ t: 'error', message: 'Something went wrong on the server.' });
      }
    }
  });

  ws.on('close', detach);
});

load();
openPermanentTables();
server.listen(PORT, HOST, () => {
  console.log(`buddies.casino is open${DEV ? ' (dev)' : ''}`);
  if (CANONICAL_HOST) console.log(`  Other addresses hand off to https://${CANONICAL_HOST}`);
  if (NO_TIMERS) console.log('  Timers off: turns never run out (the bar restarts); no clock on insurance or betting');
  console.log(`  This computer: http://localhost:${PORT}`);
  if (HOST === '0.0.0.0' || HOST === '::') {
    for (const addrs of Object.values(networkInterfaces())) {
      for (const a of addrs ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  Your network:  http://${a.address}:${PORT}`);
      }
    }
  }
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    save();
    process.exit(0);
  });
}
