import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type { ClientMessage, ServerMessage } from '../shared/types.ts';
import { Room, isGameError, newCode, type RoomSnapshot } from './room.ts';
import { type Wallet, Wallets } from './wallets.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 3100);
// 0.0.0.0 lets phones and other computers on the same network open the game.
const HOST = process.env.HOST ?? '0.0.0.0';
const DEV = process.env.NODE_ENV !== 'production';
// Saved tables live in DATA_DIR if set, else on the Railway volume when one is attached (Railway
// sets RAILWAY_VOLUME_MOUNT_PATH), else in data/ next to the code.
const DATA_DIR = process.env.DATA_DIR ?? process.env.RAILWAY_VOLUME_MOUNT_PATH ?? path.join(root, 'data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');
const IDLE_ROOM_MS = 6 * 60 * 60 * 1000; // forget empty tables after six hours

// ─── Rooms and persistence ───────────────────────────────────────────────

const rooms = new Map<string, Room>();
const sockets = new Map<Room, Set<WebSocket>>();
const wallets = new Wallets();

/** What's saved to disk: everyone's wallet, and who sits at which table. */
interface SaveFile {
  version: 2;
  wallets: Wallet[];
  rooms: RoomSnapshot[];
}

function sendState(room: Room) {
  const set = sockets.get(room);
  if (!set?.size) return;
  const msg = JSON.stringify({ t: 'state', state: room.view() } satisfies ServerMessage);
  for (const ws of set) if (ws.readyState === WebSocket.OPEN) ws.send(msg);
}

function broadcast(room: Room) {
  sendState(room);
  // A wallet is shared between tables, so anyone also seated elsewhere shows the new balance there too.
  for (const other of rooms.values()) {
    if (other !== room && [...room.players.keys()].some((t) => other.players.has(t))) sendState(other);
  }
  scheduleSave();
}

/** Money a token has riding on rounds still being played, at any table. */
const onTables = (token: string) => [...rooms.values()].reduce((sum, r) => sum + r.stakedFor(token), 0);

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(save, 1500);
}
let saveFailed = false;
function save() {
  saveTimer = null;
  try {
    const data: SaveFile = { version: 2, wallets: wallets.snapshot(onTables), rooms: [...rooms.values()].map((r) => r.snapshot()) };
    mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    writeFileSync(DATA_FILE, JSON.stringify(data));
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
  if (!existsSync(DATA_FILE)) {
    console.log('No saved tables yet, starting fresh');
    return;
  }
  try {
    const data = JSON.parse(readFileSync(DATA_FILE, 'utf8')) as SaveFile | RoomSnapshot[];
    // Older saves are a bare list of tables, each holding its own bankrolls; Room.restore turns
    // those into wallets.
    const saved = Array.isArray(data) ? { wallets: [], rooms: data } : data;
    for (const w of saved.wallets) wallets.put(w);
    for (const s of saved.rooms) rooms.set(s.code, Room.restore(s, broadcast, wallets));
    const note = Array.isArray(data) ? ', moving bankrolls from tables into wallets' : ` and ${saved.wallets.length} wallet(s)`;
    console.log(`Restored ${rooms.size} table(s)${note} from ${DATA_FILE}`);
  } catch (e) {
    console.error('Could not read saved tables, starting fresh:', e);
  }
}

setInterval(() => {
  for (const [code, room] of rooms) {
    if (room.connectedCount === 0 && Date.now() - room.lastActive > IDLE_ROOM_MS) {
      room.destroy();
      rooms.delete(code);
      sockets.delete(room);
      scheduleSave();
    }
  }
  wallets.prune((token) => [...rooms.values()].some((r) => r.players.has(token)));
}, 10 * 60 * 1000).unref();

// ─── HTTP ────────────────────────────────────────────────────────────────

let handler: http.RequestListener;
const server = http.createServer((req, res) => handler(req, res));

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
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json',
    '.mp3': 'audio/mpeg',
  };
  handler = (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let file = path.join(dist, path.normalize(decodeURIComponent(url.pathname)));
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': types[ext] ?? 'application/octet-stream',
      'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    createReadStream(file).pipe(res);
  };
}

// ─── WebSocket ───────────────────────────────────────────────────────────

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/ws') return; // leave Vite's HMR socket alone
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

wss.on('connection', (ws) => {
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));

  let room: Room | null = null;
  let token: string | null = null;
  const send = (m: ServerMessage) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));

  const detach = () => {
    if (room && token) {
      sockets.get(room)?.delete(ws);
      room.disconnect(token);
    }
    room = null;
  };

  ws.on('message', async (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    try {
      if (msg.t === 'join') {
        const name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 18);
        if (!name) return send({ t: 'error', message: 'Enter a name to sit down.' });
        if (typeof msg.token !== 'string' || msg.token.length < 16 || msg.token.length > 64)
          return send({ t: 'error', message: 'Reload the page and try again.', fatal: true });
        detach();
        let target: Room;
        if (msg.code) {
          const code = String(msg.code).toUpperCase().trim();
          const found = rooms.get(code);
          if (!found)
            return send({ t: 'error', message: `There's no table with the code ${code}. Check the code, or open a new table.`, fatal: true });
          target = found;
        } else {
          target = new Room(newCode((c) => rooms.has(c)), broadcast, wallets);
          rooms.set(target.code, target);
        }
        const player = target.join(msg.token, name);
        room = target;
        token = msg.token;
        if (!sockets.has(room)) sockets.set(room, new Set());
        sockets.get(room)!.add(ws);
        send({ t: 'welcome', code: room.code, playerId: player.id });
        room.connect(token);
        return;
      }

      if (!room || !token) return send({ t: 'error', message: 'Join a table first.' });
      switch (msg.t) {
        case 'bet':
          room.setBet(token, Number(msg.amount));
          break;
        case 'ready':
          room.setReady(token, Boolean(msg.ready));
          break;
        case 'action':
          if (!['hit', 'stand', 'double', 'split', 'surrender'].includes(msg.action)) return;
          await room.act(token, msg.action);
          break;
        case 'insurance':
          room.insurance(token, Boolean(msg.take));
          break;
        case 'deal':
          room.dealNow(token);
          break;
        case 'rebet':
          room.setRebet(token, Boolean(msg.on));
          break;
        case 'rebuy':
          room.rebuy(token);
          break;
        case 'leave':
          room.leave(token);
          sockets.get(room)?.delete(ws);
          room.disconnect(token);
          room = null;
          send({ t: 'left' });
          break;
      }
    } catch (e) {
      if (isGameError(e)) send({ t: 'error', message: e.message, fatal: msg.t === 'join' });
      else {
        console.error(e);
        send({ t: 'error', message: 'Something went wrong on the server.' });
      }
    }
  });

  ws.on('close', detach);
});

load();
server.listen(PORT, HOST, () => {
  console.log(`BLKJK is open${DEV ? ' (dev)' : ''}`);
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
