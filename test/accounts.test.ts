import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { NO_MATCH, accountApi, checkPassword, hashPassword } from '../server/accounts.ts';
import { isNpcName } from '../server/npc.ts';
import { Wallets } from '../server/wallets.ts';

const ANA = 'tok-account-ana-0001';
const BEN = 'tok-account-ben-0001';

/** Calls an account endpoint as `token` would, and waits for its answer. */
function api(wallets: Wallets, path: string, opts: { token?: string | null; body?: unknown; query?: string; method?: string; allow?: boolean } = {}) {
  return new Promise<{ status: number; body: any }>((resolve) => {
    const handled = accountApi(opts.method ?? (opts.body === undefined ? 'GET' : 'POST'), path, new URLSearchParams(opts.query ?? ''), {
      wallets,
      token: opts.token === undefined ? ANA : opts.token,
      ip: '10.0.0.1',
      allow: () => opts.allow ?? true,
      body: async () => opts.body ?? null,
      reply: (status, body) => resolve({ status, body }),
      profile: (t) => wallets.profile(t),
      renamed: () => {},
      changed: () => {},
    });
    assert.ok(handled);
  });
}

const signUp = (wallets: Wallets, name: string, password?: string, token = ANA) =>
  api(wallets, '/api/account/signup', { token, body: password === undefined ? { name } : { name, password } });

describe('signing up', () => {
  test('a username alone opens your wallet with the welcome money and holds the name', async () => {
    const wallets = new Wallets(() => false);
    const r = await signUp(wallets, '  Ana  ');
    assert.equal(r.status, 200);
    assert.equal(r.body.username, 'Ana');
    assert.equal(r.body.name, 'Ana');
    assert.equal(r.body.hasPassword, false);
    assert.equal(r.body.bankroll, 500);
    assert.equal(wallets.holderOf('ANA'), ANA);
  });

  test("someone else's username is refused, whatever its case or spacing", async () => {
    const wallets = new Wallets(() => false);
    await signUp(wallets, 'Big Al');
    for (const name of ['big al', 'BIG  AL', ' Big Al ']) {
      const r = await signUp(wallets, name, undefined, BEN);
      assert.equal(r.status, 400, name);
      assert.match(r.body.error, /taken/);
    }
    assert.equal(wallets.has(BEN), false, 'no wallet opened for a refused name');
  });

  test("NPC names, offensive names and no name at all are refused", async () => {
    const wallets = new Wallets(() => false);
    assert.match((await signUp(wallets, 'gus')).body.error, /house players/);
    assert.match((await signUp(wallets, 'Gus 3')).body.error, /house players/);
    assert.match((await signUp(wallets, 'hitler')).body.error, /isn't allowed/);
    assert.match((await signUp(wallets, '   ')).body.error, /Enter a username/);
    assert.equal(isNpcName('Gustavo'), false);
    assert.equal(isNpcName('Lou 12'), false, 'npcName only adds one digit');
  });

  test('a browser with an account already is refused a second', async () => {
    const wallets = new Wallets(() => false);
    await signUp(wallets, 'Ana');
    const r = await signUp(wallets, 'Anna');
    assert.equal(r.status, 409);
    assert.equal(wallets.holderOf('Anna'), null);
  });

  test('a short password is refused, and nothing is taken', async () => {
    const wallets = new Wallets(() => false);
    const r = await signUp(wallets, 'Ana', 'short');
    assert.equal(r.status, 400);
    assert.match(r.body.error, /at least 8/);
    assert.equal(wallets.holderOf('Ana'), null);
  });

  test('too many sign-ups from one address wait', async () => {
    const wallets = new Wallets(() => false);
    const r = await api(wallets, '/api/account/signup', { body: { name: 'Ana' }, allow: false });
    assert.equal(r.status, 429);
    assert.equal(wallets.holderOf('Ana'), null);
  });

  test('checking a name as you type', async () => {
    const wallets = new Wallets(() => false);
    await signUp(wallets, 'Ana');
    assert.deepEqual((await api(wallets, '/api/account/check', { token: BEN, query: 'name=ana' })).body, { ok: false, error: 'That username is taken. Pick another.' });
    assert.deepEqual((await api(wallets, '/api/account/check', { token: ANA, query: 'name=ANA' })).body, { ok: true }, 'your own is fine');
    assert.deepEqual((await api(wallets, '/api/account/check', { token: BEN, query: 'name=Bea' })).body.ok, false);
    assert.deepEqual((await api(wallets, '/api/account/check', { token: BEN, query: 'name=Ben' })).body, { ok: true });
  });
});

describe('passwords and logging in', () => {
  test('stored as a salted hash, never the password', async () => {
    const a = await hashPassword('correct horse');
    const b = await hashPassword('correct horse');
    assert.notEqual(a.hash, b.hash, 'each with its own salt');
    assert.ok(!JSON.stringify(a).includes('correct'));
    assert.equal(await checkPassword('correct horse', a), true);
    assert.equal(await checkPassword('correct hors', a), false);
    assert.equal(await checkPassword('anything', undefined), false);
  });

  test("logging in hands over the account's token; a wrong password or name gets the same answer", async () => {
    const wallets = new Wallets(() => false);
    await signUp(wallets, 'Ana', 'correct horse');
    const ok = await api(wallets, '/api/account/login', { token: BEN, body: { name: 'ANA', password: 'correct horse' } });
    assert.deepEqual(ok, { status: 200, body: { token: ANA, name: 'Ana' } });
    const wrong = await api(wallets, '/api/account/login', { token: BEN, body: { name: 'Ana', password: 'wrong horse' } });
    const nobody = await api(wallets, '/api/account/login', { token: BEN, body: { name: 'Nobody', password: 'correct horse' } });
    assert.deepEqual(wrong, { status: 401, body: { error: NO_MATCH } });
    assert.deepEqual(nobody, wrong);
  });

  test("an account without a password can't be logged in to", async () => {
    const wallets = new Wallets(() => false);
    await signUp(wallets, 'Ana');
    const r = await api(wallets, '/api/account/login', { token: BEN, body: { name: 'Ana', password: 'anything at all' } });
    assert.deepEqual(r, { status: 401, body: { error: NO_MATCH } });
  });

  test('too many login tries wait', async () => {
    const wallets = new Wallets(() => false);
    await signUp(wallets, 'Ana', 'correct horse');
    const r = await api(wallets, '/api/account/login', { token: BEN, body: { name: 'Ana', password: 'correct horse' }, allow: false });
    assert.equal(r.status, 429);
  });

  test('a password added later, then changed only with the current one', async () => {
    const wallets = new Wallets(() => false);
    assert.equal((await api(wallets, '/api/account/password', { body: { password: 'first password' } })).status, 400, 'a username comes first');
    await signUp(wallets, 'Ana');
    const set = await api(wallets, '/api/account/password', { body: { password: 'first password' } });
    assert.equal(set.status, 200);
    assert.equal(set.body.hasPassword, true);
    const refused = await api(wallets, '/api/account/password', { body: { current: 'not it at all', password: 'second password' } });
    assert.equal(refused.status, 401);
    const changed = await api(wallets, '/api/account/password', { body: { current: 'first password', password: 'second password' } });
    assert.equal(changed.status, 200);
    const login = (password: string) => api(wallets, '/api/account/login', { token: BEN, body: { name: 'Ana', password } });
    assert.equal((await login('first password')).status, 401);
    assert.equal((await login('second password')).status, 200);
  });
});

describe('the username index', () => {
  test('changing your username frees the old one', () => {
    const wallets = new Wallets(() => false);
    wallets.setUsername(ANA, 'Ana');
    wallets.setUsername(ANA, 'Annie');
    assert.equal(wallets.holderOf('Ana'), null);
    assert.equal(wallets.holderOf('annie'), ANA);
    assert.equal(wallets.get(ANA).name, 'Annie', 'the tables and leaderboard show it');
  });

  test('a wallet forgotten after 90 days unused frees its name', () => {
    const wallets = new Wallets(() => false);
    wallets.setUsername(ANA, 'Ana');
    wallets.get(ANA).lastSeen = Date.now() - 91 * 24 * 60 * 60 * 1000;
    wallets.prune();
    assert.equal(wallets.holderOf('Ana'), null);
  });

  test('restored from a save, names are held again; a duplicate loses its name', () => {
    const saved = new Wallets(() => false);
    saved.setUsername(ANA, 'Ana');
    const twin = { ...saved.get(ANA), token: BEN };
    const wallets = new Wallets(() => false);
    for (const w of saved.snapshot(() => 0)) wallets.put(w);
    wallets.put(twin);
    assert.equal(wallets.holderOf('ana'), ANA);
    assert.equal(wallets.get(BEN).username, undefined);
  });

  test('when the server is full, an account with a password is never the one dropped', () => {
    const wallets = new Wallets(() => false);
    wallets.setUsername(ANA, 'Ana').password = { salt: '00', hash: '00' };
    wallets.get(ANA).lastSeen = 0;
    wallets.setUsername(BEN, 'Ben').lastSeen = 1;
    for (let i = wallets.size; i < 10_000; i++) wallets.get(`tok-filler-${String(i).padStart(8, '0')}`);
    wallets.get('tok-one-too-many-01');
    assert.equal(wallets.has(ANA), true);
    assert.equal(wallets.has(BEN), false, 'the oldest without a password goes');
    assert.equal(wallets.holderOf('Ben'), null, 'and its name with it');
  });
});
