import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { BUYBACKS_PER_DAY, type BuybackView } from '../shared/buyback.ts';
import type { ObjectivesView, Tier } from '../shared/objectives.ts';
import { CHAT_HISTORY, type ChatMessage, type ClientMessage, type GameKind, type Profile, type ServerMessage, type TableView } from '../shared/types.ts';
import { noteBuild } from './build.tsx';

// Storage keys keep the app's old name: changing them would make every returning player a
// stranger to the server, losing their seat and bankroll.
const TOKEN_KEY = 'holecard.token';
const NAME_KEY = 'holecard.name';
/** The table you were last at, so opening the app again takes you back to your bankroll there. */
const TABLE_KEY = 'holecard.table';
/** The icon you show beside your name ('' for none). */
const EMOJI_KEY = 'holecard.emoji';
/**
 * Set once you've been greeted with your starting chips (src/components/Welcome.tsx), and once
 * you've been told about the secret tables (src/components/Secrets.tsx). New names for 1.0: its
 * fresh start (RESET_SAVE) makes everyone a new player, so browsers that saw the old ones see
 * both again. (The old 'holecard.welcomed' and 'holecard.secretsShown' are left unread.)
 */
const WELCOMED_KEY = 'holecard.welcomed.1';
const SECRETS_KEY = 'holecard.secretsShown.1';
/** Set when you log out, so the next first-visit card opens on logging back in. */
const LOGGED_OUT_KEY = 'holecard.loggedOut';

/**
 * Your buybacks left today, as the server last said (server/buyback.ts), for every game's buyback
 * button. Kept here rather than in a connection, so the button needn't be handed it.
 */
let buybackCount: { left: number; day: string } | null = null;
/** Goes up with each new count, so a button can tell it missed one. */
let buybackVersion = 0;
const buybackWatchers = new Set<() => void>();

function setBuybackCount(count: { left: number; day: string }) {
  buybackCount = count;
  buybackVersion++;
  for (const f of buybackWatchers) f();
}

/** Your own calendar day, as the server counts it for you (like 2026-12-10). */
const today = () => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());

/** How many buybacks you can still start today: a fresh BUYBACKS_PER_DAY once your day turns. */
export function useBuybacksLeft(): number {
  const [drawn, redraw] = useState(buybackVersion);
  useEffect(() => {
    const f = () => redraw(buybackVersion);
    buybackWatchers.add(f);
    // A count that came between drawing and watching (it often lands just as you sit down).
    if (buybackVersion !== drawn) f();
    return () => void buybackWatchers.delete(f);
  }, []);
  return buybackCount && buybackCount.day === today() ? buybackCount.left : BUYBACKS_PER_DAY;
}

function store(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return value ?? null;
  }
}

/** A per-browser secret that ties this device to its seat and bankroll. */
function token(): string {
  let t = store(TOKEN_KEY);
  if (!t || t.length < 16) {
    // Not crypto.randomUUID(): browsers only offer it on HTTPS or localhost, and the game is
    // usually opened over plain http on the local network. getRandomValues works everywhere.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    t = store(TOKEN_KEY, Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''))!;
  }
  return t;
}

function forget(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing stored, nothing to forget */
  }
}

export const savedName = () => store(NAME_KEY) ?? '';
/** Whether this browser has seen the welcome; and marking that it has. */
export const welcomed = () => store(WELCOMED_KEY) === '1';
export const markWelcomed = () => void store(WELCOMED_KEY, '1');
/** Whether this browser has been told about the secret tables; and marking that it has. */
export const secretsShown = () => store(SECRETS_KEY) === '1';
export const markSecretsShown = () => void store(SECRETS_KEY, '1');
/** Whether someone logged out on this browser (and hasn't signed up or logged in since). */
export const loggedOut = () => store(LOGGED_OUT_KEY) === '1';
/** Keep a name (from the profile page) for the next time you sit down. */
export const rememberName = (name: string) => void store(NAME_KEY, name);
/** Keep an icon (from the profile page); null for none. */
export const rememberEmoji = (emoji: string | null) => void store(EMOJI_KEY, emoji ?? '');

/**
 * Save your name and icon: kept on this device for the next time you sit down, and saved to your
 * profile (once you have one), which renames you on the leaderboard and at any table you're at.
 * Returns your profile, or null if you've never sat down; throws with a message to show if not.
 */
export async function saveNameAndIcon(name: string, emoji: string | null): Promise<Profile | null> {
  const res = await fetch('/api/profile', {
    method: 'POST',
    headers: { 'x-player-token': token(), 'content-type': 'application/json' },
    body: JSON.stringify({ name, emoji }),
  }).catch(() => null);
  const body = res ? ((await res.json().catch(() => null)) as (Profile & { error?: string }) | null) : null;
  if (!res?.ok) throw new Error(body?.error ?? "Couldn't save that. Try again.");
  rememberName(name);
  rememberEmoji(emoji);
  if (body?.username) setAccount({ username: body.username, hasPassword: body.hasPassword });
  return body;
}

// ─── Your account (docs/accounts-plan.md) ─────────────────────────────

/**
 * This browser's account: undefined while it's being found out, null if it has no username yet
 * (a first visit: src/components/SignUp.tsx asks for one), or its username and whether it has a
 * password. Fetched once per page, from your profile.
 */
export type Account = { username: string; hasPassword: boolean } | null | undefined;
let account: Account = undefined;
let accountAsked = false;
let accountVersion = 0;
const accountWatchers = new Set<() => void>();

/** Records what the server says the account now is (after signing up, renaming, setting a password). */
export function setAccount(a: { username: string; hasPassword: boolean } | null) {
  account = a;
  // Signed up or logged in again: no longer someone who logged out.
  if (a) forget(LOGGED_OUT_KEY);
  accountVersion++;
  for (const f of accountWatchers) f();
}

/** Asks the server who this browser is, once, asking again until it answers. */
function askAccount() {
  if (accountAsked) return;
  accountAsked = true;
  const ask = (wait: number) =>
    void fetch('/api/profile', { headers: { 'x-player-token': token() } })
      .then((r) => {
        if (!r.ok) throw new Error(`profile: ${r.status}`);
        return r.json() as Promise<Profile | null>;
      })
      .then((p) => setAccount(p?.username ? { username: p.username, hasPassword: p.hasPassword } : null))
      // Not knowing isn't "no account": someone who has one would be asked to sign up again
      // (and refused). Ask again, less often each time, until the server answers.
      .catch(() => setTimeout(() => ask(Math.min(wait * 2, 30_000)), wait));
  ask(2000);
}

/** This browser's time zone, for the server to count your days by; undefined if it won't say. */
function timeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** Goes up each time one of your objectives is done, so the lists showing them fetch again. */
let lastObjectives: ObjectivesView | null = null;
let objectivesStamp = 0;
const objectivesWatchers = new Set<() => void>();
function objectivesChanged() {
  objectivesStamp++;
  for (const f of objectivesWatchers) f();
}

/**
 * Today's daily objectives and how far you've got (GET /api/objectives): null until they're
 * known, then kept across page transitions while refreshing in the background. Retries with
 * backoff if a fetch fails, and refreshes when one is done or each minute for a new day.
 */
export function useObjectives(): ObjectivesView | null {
  const [view, setView] = useState<ObjectivesView | null>(lastObjectives);
  const [stamp, setStamp] = useState(objectivesStamp);
  useEffect(() => {
    const f = () => setStamp(objectivesStamp);
    objectivesWatchers.add(f);
    if (objectivesStamp !== stamp) f();
    const t = setInterval(() => setStamp((s) => s + 0.001), 60_000);
    return () => {
      objectivesWatchers.delete(f);
      clearInterval(t);
    };
  }, []);
  useEffect(() => {
    let gone = false;
    let retry: number | undefined;
    const zone = timeZone();
    const load = (wait: number) => {
      void fetch('/api/objectives', { headers: { 'x-player-token': token(), ...(zone ? { 'x-time-zone': zone } : {}) } })
        .then((r) => {
          if (!r.ok) throw new Error(`objectives: ${r.status}`);
          return r.json() as Promise<ObjectivesView>;
        })
        .then((v) => {
          if (gone) return;
          lastObjectives = v;
          setView(v);
        })
        .catch(() => {
          if (!gone) retry = window.setTimeout(() => load(Math.min(wait * 2, 30_000)), wait);
        });
    };
    load(2000);
    return () => {
      gone = true;
      clearTimeout(retry);
    };
  }, [stamp]);
  return view;
}

/** One of your objectives just done, for the table to say so for a moment. */
export interface ObjectiveNote {
  id: number;
  label: string;
  tier: Tier;
  reward: number;
}

/** This browser's account, kept up to date (see Account). */
export function useAccount(): Account {
  const [drawn, redraw] = useState(accountVersion);
  useEffect(() => {
    const f = () => redraw(accountVersion);
    accountWatchers.add(f);
    // Changed between drawing and watching.
    if (accountVersion !== drawn) f();
    askAccount();
    return () => void accountWatchers.delete(f);
  }, []);
  return account;
}

/** Calls an account endpoint (server/accounts.ts) with this browser's token; throws with a message to show. */
export async function accountCall<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/account/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-player-token': token(), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  const out = res ? ((await res.json().catch(() => null)) as (T & { error?: string }) | null) : null;
  if (!res?.ok || !out) throw new Error(out?.error ?? "Couldn't reach the casino. Try again.");
  return out;
}

/**
 * Logging in: this browser takes the account's token in place of its own, and forgets the table
 * it was last at. The caller reloads the page, which then plays as that account.
 */
export function adoptAccount(accountToken: string, name: string) {
  lastObjectives = null;
  store(TOKEN_KEY, accountToken);
  store(NAME_KEY, name);
  forget(TABLE_KEY);
  // An account you log in to has had its introductions, like the welcome.
  markWelcomed();
  markSecretsShown();
}

/**
 * Logging out: the browser forgets its token, name and table, so the next page asks for a
 * username again. Only for an account with a password, which can be logged back in to.
 */
export function logOut() {
  lastObjectives = null;
  // The introductions too, so a new account here gets the welcome and the secret tables.
  for (const key of [TOKEN_KEY, NAME_KEY, TABLE_KEY, WELCOMED_KEY, SECRETS_KEY]) forget(key);
  store(LOGGED_OUT_KEY, '1');
}
/** This browser's player token, for the leaderboard page to find your row. */
export const playerToken = () => token();
export const savedEmoji = () => store(EMOJI_KEY) || null;

/** A reaction floating up from someone's seat; dropped after a couple of seconds. */
export interface Reaction {
  id: number;
  playerId: string;
  emoji: string;
}
const REACTION_MS = 2200;
export const lastTable = () => store(TABLE_KEY);

export type Status = 'idle' | 'connecting' | 'open' | 'reconnecting';

// Keep the unread dot across full-page links, scoped to this tab and account. No message text is saved.
function storeReadReceipt(id: string, message: string) {
  try {
    sessionStorage.setItem(`holecard.chat.read.${id}`, message);
  } catch { /* Storage can be disabled. */ }
}

function readReceipt(id: string, messages: ChatMessage[]) {
  try {
    const saved = sessionStorage.getItem(`holecard.chat.read.${id}`);
    if (saved !== null) return saved;
  } catch { /* Start with the current history read. */ }
  const latest = messages.findLast((m) => m.publicId !== id)?.id ?? '';
  storeReadReceipt(id, latest);
  return latest;
}

/** A secret table you found, or one the house gave you (`kicker` says why), and what it paid. */
export interface Unlock {
  /** The card back's look (shared/looks.ts). */
  look: string;
  reward: number;
  kicker?: string;
}

export interface Connection {
  status: Status;
  table: TableView | null;
  playerId: string | null;
  /**
   * The server's last error. `atTable` marks one about something done while seated (a refused bet,
   * say): the table shows it for a moment, and the pages away from a table never do. The rest (a
   * table that's full or gone) are about getting a seat, and those pages show them.
   */
  error: { message: string; at: number; atTable: boolean } | null;
  /** Server time minus local time, for countdowns. */
  skew: number;
  /** Sit down at the table with `code`, or open a new table playing `game` (blackjack if left out). */
  join(name: string, code?: string, game?: GameKind, stakes?: string, look?: string | null): void;
  /** Follow global chat on pages where we aren't playing. */
  listen(): void;
  send(msg: ClientMessage): void;
  /** Get up from the table and go to `to` (the entrance if left out). */
  leave(to?: string): void;
  reactions: Reaction[];
  publicId: string | null;
  messages: ChatMessage[];
  unread: boolean;
  markChatRead(): void;
  /** Resolves with a reason to keep the draft, or null when accepted. */
  sendChat(text: string): Promise<string | null>;
  /** Change your icon: saved on this device, and shown at the table if you're seated. */
  setEmoji(emoji: string | null): void;
  /** Your buyback mini game while one is open. */
  buyback: BuybackView | null;
  /** A secret table you just found, its card back and what it added to your bankroll, until the pop-up is dismissed. */
  unlocked: Unlock | null;
  dismissUnlocked(): void;
  /** An objective just done, until it's shown and dismissed; the next waits its turn. */
  objectiveNote: ObjectiveNote | null;
  dismissObjectiveNote(): void;
}

export function useConnection(): Connection {
  const [status, setStatus] = useState<Status>('idle');
  const [table, setTable] = useState<TableView | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<Connection['error']>(null);
  const [skew, setSkew] = useState(0);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [publicId, setPublicId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastRead, setLastRead] = useState<string>();
  const latest = messages.findLast((m) => m.publicId !== publicId)?.id;
  const pendingChat = useRef<((error: string | null) => void) | null>(null);
  // In turn: a find and a gift can come on the same sit-down.
  const [unlocks, setUnlocks] = useState<Unlock[]>([]);
  const [notes, setNotes] = useState<ObjectiveNote[]>([]);
  const [buyback, setBuyback] = useState<BuybackView | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const wanted = useRef<'chat' | { name: string; code?: string; game?: GameKind; stakes?: string; look?: string | null } | null>(null);
  const retry = useRef(0);
  // Sitting at a table: from its welcome until you leave or lose it.
  const seated = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);

  const open = useCallback(() => {
    if (!wanted.current) return;
    clearTimeout(retryTimer.current);
    pendingChat.current?.('Connection changed. Check the chat before trying again.');
    pendingChat.current = null;
    ws.current?.close();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/ws`);
    ws.current = sock;
    // Reconnecting just for chat must never disable the lobby's table buttons.
    setStatus(wanted.current === 'chat' ? 'idle' : retry.current ? 'reconnecting' : 'connecting');

    sock.onopen = () => {
      const w = wanted.current;
      if (!w || ws.current !== sock) return sock.close();
      if (w === 'chat') {
        sock.send(JSON.stringify({ t: 'chat-join', token: token() } satisfies ClientMessage));
        return;
      }
      // The time zone sets how busy the table gets with NPCs: more at night, fewer in the morning.
      let tz: string | undefined;
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        /* the server falls back to UTC */
      }
      // A code joins that table, whatever it plays; without one, a new table plays the game asked for.
      sock.send(
        JSON.stringify({ t: 'join', name: w.name, code: w.code, game: w.code ? undefined : w.game, stakes: w.code ? undefined : w.stakes, look: w.code ? undefined : (w.look ?? undefined), token: token(), tz, emoji: savedEmoji() } satisfies ClientMessage),
      );
    };
    sock.onmessage = (ev) => {
      // After leaving (or reconnecting), the old socket can still deliver a last update before it
      // closes; it would put the table you left back.
      if (ws.current !== sock) return;
      const msg = JSON.parse(ev.data) as ServerMessage;
      switch (msg.t) {
        case 'chat-welcome':
        case 'welcome':
          // A reconnect after a deploy lands here first: is this page still the build being served?
          noteBuild(msg.build);
          setPublicId(msg.publicId);
          setMessages(msg.chat);
          setLastRead(readReceipt(msg.publicId, msg.chat));
          retry.current = 0;
          setStatus('open');
          if (msg.t === 'chat-welcome') break;
          seated.current = true;
          setPlayerId(msg.playerId);
          if (wanted.current && wanted.current !== 'chat') wanted.current.code = msg.code;
          store(TABLE_KEY, msg.code);
          const onStandalone = /^\/(leaderboard|profile|p\/[^/]+)\/?$/.test(location.pathname);
          if (!onStandalone && location.pathname !== `/t/${msg.code}`) history.replaceState(null, '', `/t/${msg.code}`);
          break;
        case 'state':
          setSkew(msg.state.now - Date.now());
          setTable(msg.state);
          break;
        case 'error':
          setError({ message: msg.message, at: Date.now(), atTable: seated.current && !msg.fatal });
          if (msg.fatal) {
            seated.current = false;
            // The table is gone (or never existed): stop sending you back to it.
            const target = wanted.current;
            if (target && target !== 'chat' && target.code === lastTable()) forget(TABLE_KEY);
            wanted.current = target === 'chat' ? null : 'chat';
            setStatus('idle');
            setTable(null);
            if (wanted.current) open();
            else sock.close();
          }
          break;
        case 'chat':
          setMessages((list) => [...list.slice(1 - CHAT_HISTORY), msg.message]);
          break;
        case 'chat-result':
          pendingChat.current?.(msg.error ?? null);
          pendingChat.current = null;
          break;
        case 'reaction': {
          const r: Reaction = { id: msg.id, playerId: msg.playerId, emoji: msg.emoji };
          setReactions((list) => [...list.slice(-11), r]);
          setTimeout(() => setReactions((list) => list.filter((x) => x !== r)), REACTION_MS);
          break;
        }
        case 'buyback':
          setBuyback(msg.view);
          break;
        case 'buybacks':
          setBuybackCount({ left: msg.left, day: msg.day });
          break;
        case 'unlocked':
          setUnlocks((u) => [...u, { look: msg.look, reward: msg.reward, kicker: msg.kicker }]);
          break;
        case 'objective':
          objectivesChanged();
          setNotes((n) => [...n, { id: Date.now() + Math.random(), label: msg.label, tier: msg.tier, reward: msg.reward }]);
          break;
        case 'left':
          break;
      }
    };
    sock.onclose = () => {
      if (ws.current !== sock) return;
      pendingChat.current?.('Connection lost. Check the chat before trying again.');
      pendingChat.current = null;
      ws.current = null;
      if (!wanted.current) return;
      setStatus(wanted.current === 'chat' ? 'idle' : 'reconnecting');
      const delay = Math.min(8000, 400 * 2 ** retry.current++);
      retryTimer.current = window.setTimeout(open, delay);
    };
  }, []);

  useEffect(
    () => () => {
      wanted.current = null;
      clearTimeout(retryTimer.current);
      ws.current?.close();
    },
    [],
  );

  // Come back quickly when a phone wakes up or the tab regains focus.
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState === 'visible' && wanted.current && !ws.current) {
        clearTimeout(retryTimer.current);
        retry.current = 0;
        open();
      }
    };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, [open]);

  const join = useCallback(
    (name: string, code?: string, game?: GameKind, stakes?: string, look?: string | null) => {
      store(NAME_KEY, name);
      wanted.current = { name, code: code || undefined, game, stakes, look };
      retry.current = 0;
      seated.current = false;
      setError(null);
      open();
    },
    [open],
  );

  const listen = useCallback(() => {
    wanted.current = 'chat';
    retry.current = 0;
    open();
  }, [open]);

  const send = useCallback((msg: ClientMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
  }, []);

  const sendChat = useCallback((text: string) => new Promise<string | null>((resolve) => {
    if (ws.current?.readyState !== WebSocket.OPEN) return resolve('Wait for chat to reconnect.');
    if (pendingChat.current) return resolve('Your last message is still sending.');
    pendingChat.current = resolve;
    send({ t: 'chat', text });
  }), [send]);

  /** Get up from the table, and go to `to`: the room of the game you were playing, usually. */
  const leave = useCallback((to = '/') => {
    send({ t: 'leave' });
    forget(TABLE_KEY); // you chose to go, so the lobby is where you return
    seated.current = false;
    // Whatever went wrong at the table stays there.
    setError(null);
    listen();
    setTable(null);
    setPlayerId(null);
    history.pushState(null, '', to);
  }, [send, listen]);

  const setEmoji = useCallback(
    (emoji: string | null) => {
      store(EMOJI_KEY, emoji ?? '');
      if (seated.current) send({ t: 'emoji', emoji });
    },
    [send],
  );

  const dismissUnlocked = useCallback(() => setUnlocks((u) => u.slice(1)), []);
  const dismissObjectiveNote = useCallback(() => setNotes((n) => n.slice(1)), []);

  return {
    status,
    table,
    playerId,
    error,
    skew,
    join,
    listen,
    send,
    leave,
    reactions,
    publicId,
    messages,
    unread: !!latest && latest !== lastRead,
    markChatRead: () => {
      setLastRead(latest);
      if (publicId && latest) storeReadReceipt(publicId, latest);
    },
    sendChat,
    setEmoji,
    unlocked: unlocks[0] ?? null,
    dismissUnlocked,
    buyback,
    objectiveNote: notes[0] ?? null,
    dismissObjectiveNote,
  };
}
