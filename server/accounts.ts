import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { isIcon } from '../shared/emoji.ts';
import { OFFENSIVE_NAME, isOffensiveName } from './names.ts';
import { isNpcName } from './npc.ts';
import type { Wallet, Wallets } from './wallets.ts';

/**
 * Accounts (docs/accounts-plan.md): a username for everyone, theirs alone, and an optional
 * password to log in with on other devices. The account is the wallet: its token stays the key,
 * so the public ID, money and record never change. Logging in hands a browser the account's token.
 *
 * Passwords are kept only as salted scrypt hashes. No email, so a forgotten password can't be reset.
 */

/** A name as the tables show it: spaces tidied, at most 18 characters. Empty if there's nothing left. */
export const cleanName = (raw: unknown) => String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 18);

export const MIN_PASSWORD = 8;
/** Long enough for any passphrase, short enough that hashing one can't be made slow. */
const MAX_PASSWORD = 200;
const KEY_LENGTH = 32;

/** Why `token` can't have this username (already cleaned), or null if it can. Its own is fine. */
export function usernameProblem(wallets: Wallets, name: string, token: string): string | null {
  if (!name) return 'Enter a username.';
  if (isOffensiveName(name)) return OFFENSIVE_NAME;
  if (isNpcName(name)) return "That's one of the house players' names. Pick another.";
  const holder = wallets.holderOf(name);
  if (holder !== null && holder !== token) return 'That username is taken. Pick another.';
  return null;
}

/** Why a password won't do, or null if it will. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for your password.`;
  if (password.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters for your password.`;
  return null;
}

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password, salt, KEY_LENGTH, (e, key) => (e ? reject(e) : resolve(key))));

/** A password's salted scrypt hash, to keep in the wallet. */
export async function hashPassword(password: string): Promise<NonNullable<Wallet['password']>> {
  const salt = randomBytes(16);
  return { salt: salt.toString('hex'), hash: (await derive(password, salt)).toString('hex') };
}

/** Hashed against when there's no password to check, so a miss takes as long as a wrong guess. */
const NO_PASSWORD = { salt: '00'.repeat(16), hash: '00'.repeat(KEY_LENGTH) };

/** Whether a password matches the one stored. False, after the same work, when none is stored. */
export async function checkPassword(password: unknown, stored: Wallet['password']): Promise<boolean> {
  if (typeof password !== 'string' || password.length > MAX_PASSWORD) return false;
  const { salt, hash } = stored ?? NO_PASSWORD;
  const key = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(key, Buffer.from(hash, 'hex')) && stored !== undefined;
}

/** Said for a wrong username and a wrong password alike, so a login doesn't confirm which names exist. */
export const NO_MATCH = "That username and password don't match.";

/** What the account endpoints need from the server. */
export interface AccountContext {
  wallets: Wallets;
  /** The browser's own token, from its header, if it sent a usable one. */
  token: string | null;
  /** The visitor's address, for the limits. */
  ip: string;
  /**
   * False once a kind of request has been made too often by this key: an address (`ip`), or for
   * logins also a username (`name:…`) or an account (`token:…`). Checking a username as it's typed
   * has its own, looser limit, so a few people signing up together don't use up the logins.
   */
  allow(kind: 'check' | 'signup' | 'login', key: string): boolean;
  /** The request's JSON body, or null. */
  body(): Promise<unknown>;
  reply(status: number, body: unknown): void;
  /** Their profile, as GET /api/profile gives it. */
  profile(token: string): unknown;
  /** A wallet's name changed: show it at any table they're at. */
  renamed(token: string, name: string): void;
  /** Something worth saving changed. */
  changed(): void;
}

const TOO_MANY = 'Too many tries. Wait a minute and try again.';

/**
 * The account endpoints, all under /api/account; false for any other path.
 * - GET /api/account/check?name=Max: { ok, error? }, whether you could have that username.
 * - POST /api/account/signup, { name, password?, emoji? }: a username (and icon) for this browser's token, opening
 *   its wallet if it's new (the welcome's money). Refused if it already has one. Answers the profile.
 * - POST /api/account/login, { name, password }: { token, name }, the account's token, for the
 *   browser to keep in place of its own.
 * - POST /api/account/password, { current?, password }: sets a password, or changes it, with the
 *   current one. Needs a username first.
 */
export function accountApi(method: string, path: string, query: URLSearchParams, ctx: AccountContext): boolean {
  if (!path.startsWith('/api/account/')) return false;
  const { wallets, token, reply } = ctx;
  /** Answers straight away: the request is handled. */
  const answer = (status: number, body: unknown) => {
    reply(status, body);
    return true;
  };
  const failed = (e: unknown) => {
    console.error('Account request failed:', e);
    reply(500, { error: 'Something went wrong. Try again.' });
  };

  if (method === 'GET' && path === '/api/account/check') {
    if (!ctx.allow('check', ctx.ip)) return answer(429, { error: TOO_MANY });
    const problem = usernameProblem(wallets, cleanName(query.get('name')), token ?? '');
    return answer(200, problem ? { ok: false, error: problem } : { ok: true });
  }
  if (method !== 'POST') return answer(404, { error: 'Not found' });

  if (path === '/api/account/signup') {
    if (!token) return answer(400, { error: 'Reload the page and try again.' });
    void ctx
      .body()
      .then(async (body) => {
        const b = (body ?? {}) as { name?: unknown; password?: unknown; emoji?: unknown };
        const name = cleanName(b.name);
        const problem = usernameProblem(wallets, name, token);
        if (problem) return reply(400, { error: problem });
        const emoji = b.emoji === undefined || b.emoji === null || b.emoji === '' ? null : b.emoji;
        if (emoji !== null && !isIcon(emoji)) return reply(400, { error: "That icon isn't one of the choices." });
        const password = b.password === undefined || b.password === null || b.password === '' ? null : b.password;
        if (password !== null) {
          const bad = passwordProblem(password);
          if (bad) return reply(400, { error: bad });
        }
        const had = wallets.has(token) ? wallets.get(token).username : undefined;
        if (had) return reply(409, { error: `This browser already has an account: ${had}.` });
        if (!ctx.allow('signup', ctx.ip)) return reply(429, { error: TOO_MANY });
        const hashed = password === null ? null : await hashPassword(password as string);
        // Checked again: the name could have gone while the password was hashing.
        const late = usernameProblem(wallets, name, token);
        if (late) return reply(400, { error: late });
        const w = wallets.setUsername(token, name);
        if (hashed) w.password = hashed;
        if (emoji !== null) w.emoji = emoji as string;
        w.lastSeen = Date.now();
        ctx.renamed(token, name);
        ctx.changed();
        reply(200, ctx.profile(token));
      })
      .catch(failed);
    return true;
  }

  if (path === '/api/account/login') {
    void ctx
      .body()
      .then(async (body) => {
        const b = (body ?? {}) as { name?: unknown; password?: unknown };
        const name = cleanName(b.name);
        if (!name || typeof b.password !== 'string' || !b.password) return reply(400, { error: 'Enter your username and password.' });
        if (!ctx.allow('login', ctx.ip) || !ctx.allow('login', `name:${name.toLowerCase()}`)) return reply(429, { error: TOO_MANY });
        const holder = wallets.holderOf(name);
        const w = holder ? wallets.get(holder) : undefined;
        if (!(await checkPassword(b.password, w?.password)) || !w) return reply(401, { error: NO_MATCH });
        w.lastSeen = Date.now();
        ctx.changed();
        reply(200, { token: w.token, name: w.username });
      })
      .catch(failed);
    return true;
  }

  if (path === '/api/account/password') {
    if (!token || !wallets.has(token) || !wallets.get(token).username) return answer(400, { error: 'Pick a username first.' });
    void ctx
      .body()
      .then(async (body) => {
        const b = (body ?? {}) as { current?: unknown; password?: unknown };
        const bad = passwordProblem(b.password);
        if (bad) return reply(400, { error: bad });
        const w = wallets.get(token);
        if (w.password) {
          if (!ctx.allow('login', ctx.ip) || !ctx.allow('login', `token:${token}`)) return reply(429, { error: TOO_MANY });
          if (!(await checkPassword(b.current, w.password))) return reply(401, { error: "That isn't your current password." });
        }
        w.password = await hashPassword(b.password as string);
        ctx.changed();
        reply(200, ctx.profile(token));
      })
      .catch(failed);
    return true;
  }

  return answer(404, { error: 'Not found' });
}
