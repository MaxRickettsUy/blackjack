import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import {
  BETS,
  type Bets,
  LANDINGS,
  type Landing,
  RESULTS,
  type ShoveltossView,
  addChip,
  betTotal,
  betsProblem,
  landingOf,
  payout,
} from '../shared/shoveltoss.ts';
import { type ShovelKind, shovelNpcBets, shovelNpcOf } from '../server/shoveltoss/npc.ts';
import { ShoveltossRoom, type ShoveltossSnapshot, TIMING } from '../server/shoveltoss/room.ts';
import { Wallets } from '../server/wallets.ts';

/**
 * Shoveltoss (docs/shoveltoss-plan.md): the landings and what each bet pays, worked out from the
 * 100 results; a toss from bets to paying out, the landing kept hidden until it's down; money,
 * stats, NPCs and saves.
 */

const START = new Date('2026-12-08T15:00:00Z').getTime();

/** The first result that lands `l`, to toss it on purpose. */
const resultFor = (l: Landing) => [...Array(RESULTS).keys()].find((n) => landingOf(n) === l)!;

describe('the toss and the bets', () => {
  test('200 results: 90 out, 102 in, 7 sticks and 1 perfect stick', () => {
    assert.equal(LANDINGS.reduce((n, l) => n + l.results, 0), RESULTS);
    const count = (l: Landing) => [...Array(RESULTS).keys()].filter((n) => landingOf(n) === l).length;
    assert.deepEqual([count('out'), count('in'), count('stick'), count('perfect')], [90, 102, 7, 1]);
    assert.throws(() => landingOf(RESULTS));
  });

  test("every edge in the plan's table comes out of the 200 results", () => {
    // Back for each $1 over every result, as the plan's table has it (6.2).
    const expected: Record<string, number> = { in: 0.99, out: 0.99, stick: 0.96, perfect: 0.96 };
    for (const b of BETS) {
      const stake = b.min * 4 * b.step;
      let back = 0;
      for (let n = 0; n < RESULTS; n++) back += payout({ [b.id]: stake }, landingOf(n)).back;
      assert.ok(Math.abs(back / RESULTS / stake - expected[b.id]) < 1e-9, `${b.id}: ${back / RESULTS / stake}`);
    }
  });

  test('a stick counts as in, and a perfect stick pays In, Stick and Perfect stick at once', () => {
    const all: Bets = { in: 25, out: 25, stick: 25, perfect: 25 };
    const wins = (l: Landing) => payout(all, l).wins.map((w) => w.bet);
    assert.deepEqual(wins('out'), ['out']);
    assert.deepEqual(wins('in'), ['in']);
    assert.deepEqual(wins('stick'), ['in', 'stick']);
    assert.deepEqual(wins('perfect'), ['in', 'stick', 'perfect']);
    // $25 In wins $20, $25 Stick wins $575, $25 Perfect stick wins $4,775: $45 + $600 + $4,800 back.
    assert.equal(payout({ in: 25, stick: 25, perfect: 25 }, 'perfect').back, 45 + 600 + 4_800);
    assert.equal(payout({ out: 25 }, 'out').back, 55, '$25 on Out wins $30');
  });

  test('every payout is whole dollars, whatever you bet within the rules', () => {
    for (const b of BETS) {
      for (let stake = b.min; stake <= b.max; stake += b.step) {
        for (const l of b.landings) assert.ok(Number.isInteger(payout({ [b.id]: stake }, l).back), `${b.id} $${stake}`);
      }
    }
  });

  test('bets are checked: real bets, in their steps, within their limits, the toss and the bankroll', () => {
    assert.equal(betsProblem({ in: 25, stick: 26 }, 100), null);
    assert.equal(betsProblem({}, 0), null);
    assert.match(betsProblem({ middle: 5 }, 100)!, /isn't a bet/);
    assert.match(betsProblem({ in: 27 }, 100)!, /\$5s/);
    assert.match(betsProblem({ in: 20 }, 100)!, /at least \$25/);
    assert.match(betsProblem({ perfect: 1 }, 100)!, /at least \$25/);
    assert.match(betsProblem({ out: 0 }, 100)!, /whole dollars/);
    assert.match(betsProblem({ stick: 25.5 }, 100)!, /whole dollars/);
    assert.match(betsProblem({ in: 1_005 }, 5_000)!, /at most \$1,000/);
    assert.match(betsProblem({ perfect: 101 }, 5_000)!, /at most \$100/);
    assert.match(betsProblem({ in: 50 }, 40)!, /bankroll/);
    assert.match(betsProblem([], 100)!, /make sense/);
  });

  test('a chip on a bet goes up to its least and its step, and stops at its most', () => {
    assert.deepEqual(addChip({}, 'in', 1), { in: 25 });
    assert.deepEqual(addChip({}, 'stick', 5), { stick: 25 });
    assert.deepEqual(addChip({ in: 25 }, 'in', 1), { in: 30 });
    assert.deepEqual(addChip({ in: 25 }, 'in', 25), { in: 50 });
    assert.deepEqual(addChip({ stick: 30 }, 'stick', 1), { stick: 31 });
    assert.deepEqual(addChip({ perfect: 99 }, 'perfect', 5), { perfect: 100 });
    const full = { perfect: 100 };
    assert.equal(addChip(full, 'perfect', 1), full, 'nothing more fits');
  });
});

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    mock.timers.tick(50);
    await new Promise((r) => setImmediate(r));
  }
}

function setup({ npcs = false, landing = 'in' as Landing } = {}) {
  // With Math.random at 0.99, no NPC ever sits down; at 0.01, they fill the table.
  if (!npcs) mock.method(Math, 'random', () => 0.99);
  const rooms = new Map<string, ShoveltossRoom>();
  const wallets = new Wallets((t) => [...rooms.values()].some((r) => r.players.get(t)?.seat != null));
  const views: ShoveltossView[] = [];
  const next = { landing };
  const room = new ShoveltossRoom('DIGS', (r) => views.push(r.view()), wallets, { npcs }, () => resultFor(next.landing));
  rooms.set('DIGS', room);
  const sit = (token: string, name = token) => {
    room.join(token, name, 'UTC');
    room.connect(token);
    return room.players.get(token)!;
  };
  return { room, wallets, views, sit, next };
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('a toss', () => {
  test('alone, pressing Toss sends it up; the stake leaves the bankroll and comes back with winnings', async () => {
    const { room, views, sit } = setup({ landing: 'stick' });
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { in: 40, stick: 25 });
    assert.equal(room.phase, 'betting');
    assert.equal(ana.wallet.bankroll, 1_000, 'chips on the layout are still in the bankroll');
    room.setReady('ana', true);
    assert.equal(room.phase, 'tossing');
    assert.equal(ana.wallet.bankroll, 935);
    assert.equal(room.stakedFor('ana'), 65);
    assert.ok(views.every((v) => v.landing === null), 'nobody is told how it lands while it is in the air');

    await pass(TIMING.toss);
    assert.equal(room.phase, 'landed');
    const v = room.view();
    assert.equal(v.landing, 'stick');
    assert.deepEqual(v.recent, ['stick']);
    // $40 In wins $32, $25 Stick wins $575.
    assert.equal(ana.wallet.bankroll, 935 + 72 + 600);
    assert.equal(v.players[0].lastNet, 32 + 575);
    assert.deepEqual(v.players[0].wins.map((w) => w.bet), ['in', 'stick']);
    assert.equal(room.stakedFor('ana'), 0);
    assert.deepEqual(ana.wallet.games?.shoveltoss, { tosses: 1, won: 1, sticks: 1, biggestWin: 607, net: 607 });

    await pass(TIMING.landed);
    assert.equal(room.phase, 'betting');
    assert.deepEqual(room.view().players[0].bets, {}, 'the layout starts empty');
    assert.deepEqual(room.view().players[0].lastBets, { in: 40, stick: 25 }, 'ready for Repeat');
  });

  test('out loses In and Stick bets; a losing toss counts in the stats', async () => {
    const { room, sit } = setup({ landing: 'out' });
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { in: 25, stick: 25 });
    room.setReady('ana', true);
    await pass(TIMING.toss);
    assert.equal(ana.wallet.bankroll, 950);
    assert.deepEqual(ana.wallet.games?.shoveltoss, { tosses: 1, won: 0, sticks: 0, biggestWin: 0, net: -50 });
  });

  test('a clock starts as betting opens; it goes up when everyone is in, or when it runs out, with every chip down', async () => {
    const { room, sit } = setup();
    sit('ana', 'Ana');
    sit('bo', 'Bo');
    assert.ok(room.view().deadline, 'the clock runs from the start, as at craps');
    room.setBets('ana', { in: 25 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'betting', 'waiting for Bo');
    room.setBets('bo', { out: 25 });
    room.setReady('bo', true);
    assert.equal(room.phase, 'tossing', 'both in: no waiting out the clock');
    await pass(TIMING.toss + TIMING.landed);

    // Bo puts chips down but never presses Toss: they ride when the clock runs out.
    assert.equal(room.phase, 'betting');
    assert.ok(room.view().deadline);
    room.setBets('ana', { in: 25 });
    room.setBets('bo', { out: 50 });
    room.setReady('ana', true);
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'tossing');
    assert.equal(room.stakedFor('bo'), 50);
    await pass(TIMING.toss + TIMING.landed);

    room.setBets('ana', { in: 25 });
    room.setReady('ana', true);
    room.tossNow('ana');
    assert.equal(room.phase, 'tossing');
  });

  test('a clock that runs out with nothing down waits, and starts again with the first chips', async () => {
    const { room, sit } = setup();
    sit('ana', 'Ana');
    assert.ok(room.view().deadline);
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'betting');
    assert.equal(room.view().deadline, null, 'no clock while nobody bets');
    room.setBets('ana', { in: 25 });
    assert.ok(room.view().deadline, 'chips down: the clock starts again');
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'tossing', 'up it goes without pressing Toss');
  });

  test('no bets while the shovel is in the air, and none you can’t cover', async () => {
    const { room, sit } = setup();
    sit('ana', 'Ana');
    assert.throws(() => room.setBets('ana', { in: 1_005 }), /at most/);
    assert.throws(() => room.setBets('ana', { in: 28 }), /\$5s/);
    assert.throws(() => room.setBets('ana', { stick: 10 }), /at least/);
    assert.throws(() => room.setReady('ana', true), /chips/);
    room.setBets('ana', { in: 25 });
    room.setReady('ana', true);
    assert.throws(() => room.setBets('ana', { in: 50 }), /in the air/);
  });

  test('leaving mid-toss: the bets ride and are paid, and the seat frees after', async () => {
    const { room, sit } = setup({ landing: 'in' });
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { in: 50 });
    room.setReady('ana', true);
    room.leave('ana');
    await pass(TIMING.toss);
    assert.equal(ana.wallet.bankroll, 1_040);
    await pass(TIMING.landed);
    assert.equal(ana.seat, null);
  });

  test('the table saves who sat where and the recent landings, not the bets', async () => {
    const { room, wallets, sit } = setup({ landing: 'perfect' });
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { perfect: 25 });
    room.setReady('ana', true);
    await pass(TIMING.toss);
    const snap = JSON.parse(JSON.stringify(room.snapshot())) as ShoveltossSnapshot;
    assert.equal(snap.game, 'shoveltoss');
    assert.deepEqual(snap.recent, ['perfect']);
    const back = ShoveltossRoom.restore({ ...snap, recent: [...snap.recent, 'sideways' as Landing] }, () => {}, wallets);
    assert.deepEqual(back.view().recent, ['perfect'], 'nothing it doesn’t know');
    assert.equal(back.players.get('ana')!.seat, ana.seat);
    assert.equal(back.toss, 1);
  });
});

describe('house players', () => {
  test('every kind always bets within the rules, and within what it has', () => {
    const kinds: ShovelKind[] = ['steady', 'underdog', 'sticker', 'dreamer', 'hunch'];
    for (const kind of kinds) {
      for (const unit of [25, 50, 100, 200]) {
        for (const bankroll of [3, 24, 60, 130, 10_000]) {
          for (const last of [null, 'out', 'in', 'stick', 'perfect']) {
            for (let i = 0; i < 20; i++) {
              const bets = shovelNpcBets(shovelNpcOf(kind, unit), bankroll, last);
              assert.equal(betsProblem(bets, bankroll), null, `${kind} $${unit} with $${bankroll}: ${JSON.stringify(bets)}`);
            }
          }
        }
      }
    }
  });

  test('they bet as betting opens, but the shovel only goes up for a person', async () => {
    // At 0.1, NPCs fill the open seats (busyness is 0.35 at this hour) and none sits a toss out.
    mock.method(Math, 'random', () => 0.1);
    const { room, sit } = setup({ npcs: true });
    sit('ana', 'Ana');
    const npcs = [...room.players.values()].filter((p) => p.npc);
    assert.ok(npcs.length > 0, 'NPCs sat down');
    assert.ok(npcs.every((p) => p.ready && betTotal(p.bets) > 0 && betsProblem(p.bets, p.wallet.bankroll) === null));
    await pass(TIMING.betCountdown * 2);
    assert.equal(room.phase, 'betting');
    room.setBets('ana', { in: 25 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'tossing');
    assert.ok(npcs.every((p) => p.inRound));
  });

  test('over many tosses with NPCs coming and going, no chip is created or lost', async () => {
    const { room, sit, next } = setup({ npcs: true });
    const ana = sit('ana', 'Ana');
    let expected = ana.wallet.bankroll;
    const order: Landing[] = ['in', 'out', 'stick', 'perfect', 'in', 'out'];
    for (const landing of order) {
      next.landing = landing;
      room.setBets('ana', { in: 25, stick: 25 });
      room.setReady('ana', true);
      room.tossNow('ana');
      await pass(TIMING.toss);
      expected += payout({ in: 25, stick: 25 }, landing).back - 50;
      assert.equal(ana.wallet.bankroll, expected, landing);
      await pass(TIMING.landed);
    }
  });
});
