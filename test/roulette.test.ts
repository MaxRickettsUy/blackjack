import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { type Bets, LIMITS, POCKETS, SPOTS, WHEEL, betTotal, betsProblem, colourOf, payout } from '../shared/roulette.ts';
import type { RouletteView } from '../shared/roulette.ts';
import { type RouletteKind, rouletteNpcBets, rouletteNpcOf } from '../server/roulette/npc.ts';
import { RouletteRoom, type RouletteSnapshot, TIMING } from '../server/roulette/room.ts';
import { Wallets } from '../server/wallets.ts';

/** House money that came in along the way (a daily objective done mid-test): not won, and not lost. */
const given = (w: { stats: { granted?: number } }) => w.stats.granted ?? 0;

/**
 * Roulette (docs/casino-plan.md, part 4): the layout's spots and payouts, a spin from bets to
 * paying out, the result kept hidden until the ball lands, money, NPCs and saves.
 */

describe('the wheel and the layout', () => {
  test('the wheel has every pocket once, alternating red and black after zero', () => {
    assert.equal(WHEEL.length, POCKETS);
    assert.deepEqual([...WHEEL].sort((a, b) => a - b), [...Array(POCKETS).keys()]);
    assert.equal(colourOf(0), 'green');
    for (let i = 1; i < WHEEL.length; i++) {
      assert.notEqual(colourOf(WHEEL[i]), 'green');
      if (i > 1) assert.notEqual(colourOf(WHEEL[i]), colourOf(WHEEL[i - 1]), `${WHEEL[i - 1]} then ${WHEEL[i]}`);
    }
    assert.equal([...Array(37).keys()].filter((n) => colourOf(n) === 'red').length, 18);
  });

  test('157 spots, as many of each kind as the plan lists', () => {
    assert.equal(SPOTS.size, 157);
    const count = (kind: string) => [...SPOTS.values()].filter((s) => s.kind === kind).length;
    assert.deepEqual(
      { straight: count('straight'), split: count('split'), street: count('street'), trio: count('trio'), corner: count('corner') },
      { straight: 37, split: 60, street: 12, trio: 2, corner: 22 },
    );
    assert.deepEqual(
      { first: count('first-four'), line: count('line'), dozen: count('dozen'), column: count('column'), even: count('even-money') },
      { first: 1, line: 11, dozen: 3, column: 3, even: 6 },
    );
  });

  test('each spot pays what the plan says, for the numbers it covers', () => {
    const pays: Record<string, number> = { straight: 35, split: 17, street: 11, trio: 11, corner: 8, 'first-four': 8, line: 5, dozen: 2, column: 2, 'even-money': 1 };
    for (const s of SPOTS.values()) {
      assert.equal(s.pays, pays[s.kind], s.id);
      assert.equal(new Set(s.numbers).size, s.numbers.length, s.id);
      assert.ok(s.numbers.every((n) => Number.isInteger(n) && n >= 0 && n < POCKETS), s.id);
    }
    const nums = (id: string) => [...SPOTS.get(id)!.numbers].sort((a, b) => a - b);
    assert.deepEqual(nums('c13-17'), [13, 14, 16, 17]);
    assert.deepEqual(nums('s14-17'), [14, 17]);
    assert.deepEqual(nums('st34'), [34, 35, 36]);
    assert.deepEqual(nums('l31'), [31, 32, 33, 34, 35, 36]);
    assert.deepEqual(nums('f'), [0, 1, 2, 3]);
    assert.deepEqual(nums('col2'), [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35]);
    assert.deepEqual(nums('d3'), [25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36]);
    // No split or corner jumps from one end of a row to the next row's start.
    assert.ok(!SPOTS.has('s3-4') && !SPOTS.has('c3-7'));
  });

  test('every spot returns 36/37 of its stake over the 37 pockets: the zero is the only edge', () => {
    for (const s of SPOTS.values()) {
      let back = 0;
      for (let n = 0; n < POCKETS; n++) back += payout({ [s.id]: 10 }, n).back;
      assert.equal(back, 360, s.id);
    }
  });

  test('payout adds up every winning spot, stake included, and nothing for the rest', () => {
    const bets: Bets = { n17: 5, red: 20, black: 10, 'c13-17': 10, d2: 30 };
    const { back, wins } = payout(bets, 17);
    // 17 is black: the straight (5×36), black (10×2), the corner (10×9) and the second dozen (30×3).
    assert.equal(back, 180 + 20 + 90 + 90);
    assert.deepEqual(wins.map((w) => w.spot).sort(), ['black', 'c13-17', 'd2', 'n17']);
    assert.equal(payout({ red: 50, odd: 50, low: 50 }, 0).back, 0, 'even money loses on zero');
  });

  test('bets are checked: real spots, whole dollars, within the limit and the bankroll', () => {
    assert.equal(betsProblem({ n0: 1, red: 5 }, 100), null);
    assert.equal(betsProblem({}, 0), null);
    assert.match(betsProblem({ n37: 1 }, 100)!, /layout/);
    assert.match(betsProblem({ 's3-4': 1 }, 100)!, /layout/);
    assert.match(betsProblem({ red: 0 }, 100)!, /whole dollars/);
    assert.match(betsProblem({ red: 2.5 }, 100)!, /whole dollars/);
    assert.match(betsProblem({ red: '5' }, 100)!, /whole dollars/);
    assert.match(betsProblem({ red: 60, black: 50 }, 100)!, /bankroll/);
    assert.match(betsProblem({ red: 3_000, black: 2_001 }, 10_000)!, /most/);
    assert.match(betsProblem([1], 100)!, /make sense/);
    assert.match(betsProblem(null, 100)!, /make sense/);
  });
});

// ─── The table ───────────────────────────────────────────────────────────

const START = new Date('2026-12-08T15:00:00Z').getTime();

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    mock.timers.tick(50);
    await new Promise((r) => setImmediate(r));
  }
}

function setup({ npcs = false } = {}) {
  // With Math.random at 0.99, no NPC ever sits down; at 0.01, they fill the table.
  if (!npcs) mock.method(Math, 'random', () => 0.99);
  const rooms = new Map<string, RouletteRoom>();
  const wallets = new Wallets((t) => [...rooms.values()].some((r) => r.players.get(t)?.seat != null), 1000);
  const views: RouletteView[] = [];
  const room = new RouletteRoom('ROUL', (r) => views.push(r.view()), wallets, { npcs });
  rooms.set('ROUL', room);
  const sit = (token: string, name = token) => {
    room.join(token, name, 'UTC');
    room.connect(token);
    return room.players.get(token)!;
  };
  return { room, wallets, views, sit };
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('a spin', () => {
  test('alone, pressing Spin starts the wheel; the stake leaves the bankroll and comes back with winnings', async () => {
    const { room, views, sit } = setup();
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { n7: 10, red: 40, d1: 25 });
    assert.equal(room.phase, 'betting');
    assert.equal(ana.wallet.bankroll, 1_000, 'chips on the layout are still in the bankroll');
    room.setReady('ana', true);
    assert.equal(room.phase, 'spinning');
    assert.equal(ana.wallet.bankroll, 925);
    assert.equal(room.stakedFor('ana'), 75);
    assert.deepEqual(room.view().players[0].bets, { n7: 10, red: 40, d1: 25 });

    await pass(TIMING.spin);
    assert.equal(room.phase, 'landed');
    const n = room.view().result!;
    assert.ok(n >= 0 && n < POCKETS);
    const back = payout({ n7: 10, red: 40, d1: 25 }, n).back;
    assert.equal(ana.wallet.bankroll, 925 + back);
    assert.equal(room.view().players[0].lastNet, back - 75);
    assert.equal(room.stakedFor('ana'), 0);
    assert.equal(room.view().recent[0], n);
    const s = ana.wallet.games!.roulette!;
    assert.deepEqual(s, { spins: 1, won: back > 75 ? 1 : 0, biggestWin: Math.max(0, back - 75), net: back - 75 });
    assert.ok(views.length > 0);
  });

  test("the number isn't in any view until the ball lands", async () => {
    const { room, views, sit } = setup();
    sit('ana');
    for (let i = 0; i < 25; i++) {
      room.setBets('ana', { red: 1 });
      room.setReady('ana', true);
      await pass(TIMING.spin + TIMING.landed);
    }
    const spinning = views.filter((v) => v.phase !== 'landed');
    assert.ok(spinning.some((v) => v.phase === 'spinning'));
    for (const v of spinning) assert.equal(v.result, null, `a ${v.phase} view gave the number away`);
    // Nor anywhere else in the view: the only place a number from the wheel appears is `recent`.
    for (const v of views.filter((x) => x.phase === 'spinning')) {
      const prev = views[views.indexOf(v) - 1];
      if (prev?.phase === 'spinning') assert.deepEqual(v.recent, prev.recent);
    }
  });

  test('with two people, the countdown runs from the first Spin; chips of anyone not ready stay down, uncharged', async () => {
    const { room, sit } = setup();
    const ana = sit('ana');
    const ben = sit('ben');
    room.setBets('ana', { black: 50 });
    room.setBets('ben', { n0: 5 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'betting');
    assert.ok(room.view().deadline);
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'spinning');
    assert.equal(ana.wallet.bankroll, 950);
    assert.equal(ben.wallet.bankroll, 1_000);
    assert.equal(room.stakedFor('ben'), 0);
    assert.throws(() => room.setBets('ben', { n0: 10 }), /No more bets/);
    await pass(TIMING.spin + TIMING.landed);
    assert.equal(room.phase, 'betting');
    assert.deepEqual(ben.bets, { n0: 5 }, "Ben's chips wait for the next spin");
  });

  test('once everyone connected is ready the wheel goes at once; Spin now skips the countdown', async () => {
    const { room, sit } = setup();
    sit('ana');
    sit('ben');
    room.setBets('ana', { red: 10 });
    room.setBets('ben', { black: 10 });
    room.setReady('ana', true);
    room.setReady('ben', true);
    assert.equal(room.phase, 'spinning');
    await pass(TIMING.spin + TIMING.landed);
    // Same bets is off unless someone turns it on: the layout starts empty and nobody is ready.
    assert.equal(room.phase, 'betting');
    assert.ok(room.view().players.every((p) => !p.ready && Object.keys(p.bets).length === 0));
    room.setBets('ana', { red: 10 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'betting');
    assert.throws(() => room.spinNow('ben'), /press Spin/);
    room.spinNow('ana');
    assert.equal(room.phase, 'spinning');
  });

  test("Same bets starts off; switched on, it puts last spin's chips back down, if they can still be covered", async () => {
    const { room, sit } = setup();
    const ana = sit('ana');
    room.setBets('ana', { n17: 1 });
    room.setReady('ana', true);
    await pass(TIMING.spin);
    assert.equal(room.view().players[0].sameBets, false, 'off unless you turn it on');
    assert.deepEqual(room.view().players[0].lastBets, { n17: 1 });
    assert.throws(() => room.setBets('ana', { n17: 1 }), /No more bets/);
    await pass(TIMING.landed);
    assert.equal(room.phase, 'betting');
    assert.deepEqual(ana.bets, {}, 'bets come off the layout after a spin');
    assert.throws(() => room.setSameBets('ana', true), /while the ball lands/);

    // Next spin, turned on: the same chips go down, ready, and alone the wheel goes at once.
    room.setBets('ana', { red: 20, n7: 5 });
    room.setReady('ana', true);
    await pass(TIMING.spin);
    room.setSameBets('ana', true);
    assert.equal(room.view().players[0].sameBets, true);
    await pass(TIMING.landed);
    assert.equal(room.phase, 'spinning');
    assert.deepEqual(room.view().players[0].bets, { red: 20, n7: 5 });

    // Bets the bankroll can't cover can't be repeated.
    await pass(TIMING.spin);
    ana.wallet.bankroll = 10;
    assert.throws(() => room.setSameBets('ana', true), /can't cover/);
  });

  test("bets can't be more than the bankroll or the spin's limit", () => {
    const { room, sit } = setup();
    const ana = sit('ana');
    assert.throws(() => room.setBets('ana', { red: 1_001 }), /bankroll/);
    ana.wallet.bankroll = 20_000;
    assert.throws(() => room.setBets('ana', { red: LIMITS.maxSpin, black: 1 }), /most/);
    assert.throws(() => room.setReady('ana', true), /chips on the layout/);
    room.setBets('ana', { red: LIMITS.maxSpin });
  });

  test('bets the bankroll no longer covers when the wheel starts come off, uncharged', async () => {
    const { room, sit } = setup();
    const ana = sit('ana');
    const ben = sit('ben');
    room.setBets('ana', { red: 10 });
    room.setBets('ben', { red: 800 });
    room.setReady('ben', true);
    ben.wallet.bankroll = 100; // spent at another table meanwhile
    room.setReady('ana', true);
    assert.equal(room.phase, 'spinning');
    assert.equal(ben.wallet.bankroll, 100);
    assert.equal(room.stakedFor('ben'), 0);
    assert.equal(ana.wallet.bankroll, 990);
  });

  test('leaving mid-spin: the bets ride, are paid when the ball lands, and the seat frees after', async () => {
    const { room, sit } = setup();
    const ana = sit('ana');
    sit('ben');
    room.setBets('ana', { even: 100 });
    room.setReady('ana', true);
    room.spinNow('ana');
    room.leave('ana');
    assert.equal(ana.seat !== null, true, 'still seated while the wheel spins');
    await pass(TIMING.spin);
    const n = room.view().result!;
    assert.equal(ana.wallet.bankroll, 900 + payout({ even: 100 }, n).back);
    await pass(TIMING.landed);
    assert.equal(ana.seat, null);
  });

  test('a restart mid-spin refunds the bets; the table comes back with its seats and recent numbers', async () => {
    const { room, wallets, sit } = setup();
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { red: 10 });
    room.setReady('ana', true);
    // Same bets, twice: a second spin, then a third, going now.
    await pass(TIMING.spin);
    room.setSameBets('ana', true);
    await pass(TIMING.landed + TIMING.spin);
    room.setSameBets('ana', true);
    await pass(TIMING.landed);
    assert.equal(room.phase, 'spinning');
    const saved = wallets.snapshot((t) => room.stakedFor(t)).find((w) => w.token === 'ana')!;
    assert.equal(saved.bankroll, ana.wallet.bankroll + 10);

    const snap: RouletteSnapshot = JSON.parse(JSON.stringify(room.snapshot()));
    assert.equal(snap.recent.length, 2);
    const back = RouletteRoom.restore(snap, () => {}, wallets);
    assert.equal(back.phase, 'betting');
    assert.equal(back.spin, 3);
    assert.deepEqual(back.view().recent, snap.recent);
    assert.equal(back.players.get('ana')!.seat, ana.seat);
    assert.equal(back.players.get('ana')!.name, 'Ana');
  });

  test('a person alone with NPCs: NPCs have chips down, but the wheel waits for the person', async () => {
    // At 0.1, NPCs fill the open seats (busyness is 0.35 at this hour) and none sits a spin out.
    mock.method(Math, 'random', () => 0.1);
    const { room, sit } = setup({ npcs: true });
    sit('ana');
    const npcs = [...room.players.values()].filter((p) => p.npc);
    assert.ok(npcs.length > 0, 'NPCs sat down');
    assert.ok(npcs.every((p) => p.ready && betTotal(p.bets) > 0 && betsProblem(p.bets, p.wallet.bankroll) === null));
    await pass(TIMING.betCountdown * 2);
    assert.equal(room.phase, 'betting');
    room.setBets('ana', { odd: 5 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'spinning');
    assert.ok(npcs.every((p) => p.inRound));
  });

  test('over many spins with NPCs coming and going, no chip is created or lost', async () => {
    const { room, sit } = setup({ npcs: true });
    const people = [sit('ana'), sit('ben')];
    const expected = people.map((p) => p.wallet.bankroll);
    const start = expected.reduce((a, b) => a + b, 0);
    let topUps = 0;
    const ids = [...SPOTS.keys()];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) {
      assert.equal(room.phase, 'betting', `spin ${i}`);
      for (const [k, p] of people.entries()) {
        p.sameBets = false;
        const bets: Bets = {};
        for (let j = Math.floor(rnd() * 5) + 1; j > 0; j--) bets[ids[Math.floor(rnd() * ids.length)]] = Math.floor(rnd() * 20) + 1;
        if (p.wallet.bankroll < betTotal(bets)) {
          p.wallet.bankroll += 1_000;
          expected[k] += 1_000;
          topUps += 1_000;
        }
        room.setBets(p.token, bets);
      }
      for (const p of people) room.setReady(p.token, true);
      assert.equal(room.phase, 'spinning');
      await pass(TIMING.spin);
      const n = room.view().result!;
      for (const [k, p] of people.entries()) {
        expected[k] += payout(p.riding, n).back - betTotal(p.riding);
        assert.equal(p.wallet.bankroll - given(p.wallet), expected[k]);
        p.sameBets = false;
      }
      await pass(TIMING.landed);
      for (const p of room.players.values()) if (p.npc) assert.ok(p.wallet.bankroll >= 0);
    }
    const net = people.reduce((s, p) => s + p.wallet.games!.roulette!.net, 0);
    const spins = people.reduce((s, p) => s + p.wallet.games!.roulette!.spins, 0);
    assert.equal(spins, 600);
    // The stats' net is exactly what the bankrolls gained, less what was put in along the way.
    assert.equal(net, people.reduce((s, p) => s + p.wallet.bankroll - given(p.wallet), 0) - start - topUps);
  });
});

describe('NPCs', () => {
  const kinds: RouletteKind[] = ['colours', 'martingale', 'lucky', 'spreader', 'dozens'];

  test('every kind bets within the limits and its bankroll', () => {
    for (const kind of kinds) {
      for (const bankroll of [3, 40, 500, 50_000]) {
        const npc = rouletteNpcOf(kind, 25);
        for (let i = 0; i < 300; i++) {
          const bets = rouletteNpcBets(npc, bankroll, i % 3 === 0 ? -25 : i % 3 === 1 ? 25 : null);
          assert.equal(betsProblem(bets, bankroll), null, `${kind} with $${bankroll}: ${JSON.stringify(bets)}`);
        }
      }
    }
  });

  test('the martingale player doubles after each loss and goes back to one chip after a win', () => {
    mock.method(Math, 'random', () => 0.5);
    const npc = rouletteNpcOf('martingale', 10);
    assert.deepEqual(rouletteNpcBets(npc, 10_000, null), { red: 10 });
    assert.deepEqual(rouletteNpcBets(npc, 10_000, -10), { red: 20 });
    assert.deepEqual(rouletteNpcBets(npc, 10_000, -20), { red: 40 });
    assert.deepEqual(rouletteNpcBets(npc, 10_000, 40), { red: 10 });
    // A run the bankroll can't follow starts over.
    for (let i = 0; i < 5; i++) rouletteNpcBets(npc, 300, -1);
    assert.ok(betTotal(rouletteNpcBets(npc, 300, -1)) <= 300);
  });

  test('the personalities differ in how much of the wheel they cover', () => {
    const covered = (kind: RouletteKind) => {
      const npc = rouletteNpcOf(kind, 5);
      let total = 0;
      for (let i = 0; i < 400; i++) {
        const nums = new Set<number>();
        for (const id of Object.keys(rouletteNpcBets(npc, 10_000, null))) for (const n of SPOTS.get(id)!.numbers) nums.add(n);
        total += nums.size;
      }
      return total / 400;
    };
    const c = Object.fromEntries(kinds.map((k) => [k, covered(k)]));
    assert.ok(c.lucky < 6, `lucky numbers cover a few: ${c.lucky}`);
    assert.ok(c.colours > 14 && c.colours < 19, `colours cover half the wheel: ${c.colours}`);
    assert.ok(c.dozens > 20, `two dozens or columns cover two thirds: ${c.dozens}`);
    assert.ok(c.spreader > c.lucky && c.spreader > 15, `the spreader spreads: ${c.spreader}`);
  });
});
