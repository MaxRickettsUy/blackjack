import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import {
  type BaccaratView,
  type Bead,
  type Bets,
  BETS,
  addChip,
  bankerDraws,
  beadColumns,
  betTotal,
  betsProblem,
  dealRound,
  judge,
  payout,
  playerDraws,
  pointOf,
  settle,
  totalOf,
} from '../shared/baccarat.ts';
import type { Card, Rank } from '../shared/types.ts';
import { type BaccaratKind, baccaratNpcBets, baccaratNpcOf } from '../server/baccarat/npc.ts';
import { BaccaratRoom, type BaccaratShoe, type BaccaratSnapshot, TIMING } from '../server/baccarat/room.ts';
import { Wallets } from '../server/wallets.ts';

/** House money that came in along the way (a daily objective done mid-test): not won, and not lost. */
const given = (w: { stats: { granted?: number } }) => w.stats.granted ?? 0;

/**
 * Baccarat (docs/baccarat-plan.md): the drawing rules case by case, the house edges from a walk
 * of every deal of an eight-deck shoe, the bets; a round from bets to paying out with no card shown
 * before it turns; money over thousands of rounds; NPCs and saves.
 */

const START = new Date('2026-12-08T15:00:00Z').getTime();

const cards = (...ranks: Rank[]) => ranks.map((rank, i) => ({ id: `c${i}`, rank, suit: 'S' as const }));

describe('the rules', () => {
  test('cards count aces 1, two to nine at face value, tens and faces nothing; a total is the last digit', () => {
    assert.deepEqual((['A', '2', '9', '10', 'J', 'Q', 'K'] as Rank[]).map(pointOf), [1, 2, 9, 0, 0, 0, 0]);
    assert.equal(totalOf(cards('7', '8')), 5);
    assert.equal(totalOf(cards('K', '9')), 9);
    assert.equal(totalOf(cards('5', '5', 'K')), 0);
  });

  test("Player draws on 0 to 5 and stands on 6 and 7", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(playerDraws), [true, true, true, true, true, true, false, false]);
  });

  test("Banker draws by the plan's table, case by case", () => {
    // Banker's total down the side, Player's third card (0 to 9) across: does Banker draw?
    const table: Record<number, string> = {
      0: 'YYYYYYYYYY',
      1: 'YYYYYYYYYY',
      2: 'YYYYYYYYYY',
      3: 'YYYYYYYYNY',
      4: 'NNYYYYYYNN',
      5: 'NNNNYYYYNN',
      6: 'NNNNNNYYNN',
      7: 'NNNNNNNNNN',
    };
    for (let b = 0; b <= 7; b++) {
      for (let third = 0; third <= 9; third++) assert.equal(bankerDraws(b, third), table[b][third] === 'Y', `Banker ${b}, Player's third ${third}`);
    }
    // Player stood: Banker draws on 0 to 5, as Player would.
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((b) => bankerDraws(b, null)), [true, true, true, true, true, true, false, false]);
  });

  test('a natural on either side ends the round on two cards each', () => {
    const queue = cards('9', '2', 'K', '3', '5', '5');
    const { player, banker } = dealRound(() => queue.shift()!);
    assert.deepEqual([player.length, banker.length], [2, 2]);
    assert.equal(judge(player, banker).natural, true);
  });

  test('the deal goes Player, Banker, Player, Banker, then any third cards in turn', () => {
    // Player 2 + 3 draws a 7 (2); Banker K + 6 draws on a Player 7: a 2 makes 8.
    const queue = cards('2', 'K', '3', '6', '7', '2');
    const { player, banker } = dealRound(() => queue.shift()!);
    assert.deepEqual(player.map((c) => c.rank), ['2', '3', '7']);
    assert.deepEqual(banker.map((c) => c.rank), ['K', '6', '2']);
    const o = judge(player, banker);
    assert.deepEqual([o.winner, o.playerTotal, o.bankerTotal, o.bankerSeven], ['banker', 2, 8, false]);
  });

  test('the house edges in the plan come out of a walk of every deal of an eight-deck shoe', () => {
    // Cards by points: 0 is the tens and faces, 16 a deck; 1 to 9 are four a deck.
    const counts = [128, 32, 32, 32, 32, 32, 32, 32, 32, 32];
    let left = 416;
    const r = { player: 0, banker: 0, tie: 0, seven: 0 };
    const take = (fn: (v: number, w: number) => void) => {
      for (let v = 0; v < 10; v++) {
        if (!counts[v]) continue;
        const w = counts[v] / left;
        counts[v]--;
        left--;
        fn(v, w);
        counts[v]++;
        left++;
      }
    };
    const end = (p: number, b: number, w: number, bankerThree: boolean) => {
      if (p > b) r.player += w;
      else if (b > p) {
        r.banker += w;
        if (bankerThree && b === 7) r.seven += w;
      } else r.tie += w;
    };
    take((p1, w1) =>
      take((b1, w2) =>
        take((p2, w3) =>
          take((b2, w4) => {
            const w = w1 * w2 * w3 * w4;
            const p = (p1 + p2) % 10;
            const b = (b1 + b2) % 10;
            if (p >= 8 || b >= 8) return end(p, b, w, false);
            const banker = (pt: number, third: number | null, ww: number) =>
              bankerDraws(b, third) ? take((b3, w6) => end(pt, (b + b3) % 10, ww * w6, true)) : end(pt, b, ww, false);
            if (playerDraws(p)) take((p3, w5) => banker((p + p3) % 10, p3, w * w5));
            else banker(p, null, w);
          }),
        ),
      ),
    );
    const near = (x: number, pct: number, what: string) => assert.ok(Math.abs(x * 100 - pct) < 0.005, `${what}: ${(x * 100).toFixed(4)}%`);
    near(r.player, 44.62, 'Player wins');
    near(r.banker, 45.86, 'Banker wins');
    near(r.tie, 9.52, 'ties');
    near(r.banker - r.seven - r.player, -1.02, 'Banker, a three-card 7 pushing');
    near(r.player - r.banker, -1.24, 'Player');
    near(8 * r.tie - (1 - r.tie), -14.36, 'Tie at 8 to 1');
    // A pair: the second card the first's rank, 31 of the 415 left of 32 a rank.
    const pair = (13 * 32 * 31) / (416 * 415);
    near(11 * pair - (1 - pair), -10.36, 'a Pair at 11 to 1');
  });
});

describe('the bets', () => {
  const outcome = (player: Rank[], banker: Rank[]) => judge(cards(...player), cards(...banker));

  test('Player and Banker pay even money and push on a tie; a three-card Banker 7 pushes Banker', () => {
    assert.deepEqual(settle('player', 20, outcome(['9', 'K'], ['7', 'K'])), { result: 'won', back: 40 });
    assert.deepEqual(settle('banker', 20, outcome(['9', 'K'], ['7', 'K'])), { result: 'lost', back: 0 });
    assert.deepEqual(settle('banker', 20, outcome(['6', 'K'], ['7', 'K'])), { result: 'won', back: 40 });
    assert.deepEqual(settle('banker', 20, outcome(['5', 'K', 'K'], ['2', 'K', '5'])), { result: 'push', back: 20 }, 'three-card 7');
    assert.deepEqual(settle('player', 20, outcome(['7', 'K'], ['7', 'K'])), { result: 'push', back: 20 });
    assert.deepEqual(settle('banker', 20, outcome(['7', 'K'], ['7', 'K'])), { result: 'push', back: 20 });
  });

  test('Tie pays 8 to 1, each Pair 11 to 1 on its hand’s first two cards, whatever the result', () => {
    const tie = outcome(['7', '7'], ['K', '4']);
    assert.deepEqual(settle('tie', 10, tie), { result: 'won', back: 90 });
    assert.deepEqual(settle('ppair', 10, tie), { result: 'won', back: 120 });
    assert.deepEqual(settle('bpair', 10, tie), { result: 'lost', back: 0 });
    // A king and a queen are not a pair.
    assert.deepEqual(settle('bpair', 10, outcome(['2', '3', '4'], ['K', 'Q', '9'])), { result: 'lost', back: 0 });
    const p = payout({ player: 25, tie: 10, ppair: 5 }, tie);
    assert.equal(p.back, 25 + 90 + 60);
    assert.deepEqual(
      p.wins.map((w) => [w.bet, w.push]),
      [
        ['player', true],
        ['tie', false],
        ['ppair', false],
      ],
    );
  });

  test('bets are checked: real bets, whole dollars, within their limits, the round and the bankroll', () => {
    assert.equal(betsProblem({ player: 5, tie: 5 }, 100), null);
    assert.equal(betsProblem({}, 0), null);
    assert.match(betsProblem({ dragon: 5 }, 100)!, /isn't a bet/);
    assert.match(betsProblem({ banker: 4 }, 100)!, /at least \$5/);
    assert.match(betsProblem({ banker: 12.5 }, 100)!, /whole dollars/);
    assert.match(betsProblem({ tie: 505 }, 5_000)!, /at most \$500/);
    assert.match(betsProblem({ player: 5_000, banker: 5 }, 10_000)!, /one round/);
    assert.match(betsProblem({ player: 50 }, 40)!, /bankroll/);
    assert.match(betsProblem([], 100)!, /make sense/);
  });

  test('a chip on a bet makes it at least the least and stops at its most', () => {
    assert.deepEqual(addChip({}, 'player', 1), { player: 5 });
    assert.deepEqual(addChip({ player: 5 }, 'player', 25), { player: 30 });
    assert.deepEqual(addChip({ tie: 450 }, 'tie', 100), { tie: 500 });
    const full = { tie: 500 };
    assert.equal(addChip(full, 'tie', 5), full, 'nothing more fits');
  });

  test('every limit pays whole dollars', () => {
    for (const b of BETS) assert.ok(Number.isInteger(b.min * b.win) && Number.isInteger(b.max * b.win));
  });

  test('the bead road fills columns of six, top to bottom', () => {
    const bead: Bead = { winner: 'banker', playerPair: false, bankerPair: false, natural: false };
    assert.deepEqual(beadColumns(Array(13).fill(bead)).map((c) => c.length), [6, 6, 1]);
    assert.deepEqual(beadColumns([]), []);
  });
});

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    mock.timers.tick(50);
    await new Promise((r) => setImmediate(r));
  }
}

/** Time passes until the round is decided. */
async function untilResult(room: BaccaratRoom) {
  for (let t = 0; t < 20_000 && room.phase !== 'result'; t += 50) await pass(50);
  assert.equal(room.phase, 'result');
}

/** A shoe that deals the ranks a test queues up, in order, and tens once they run out. */
function stackedShoe(queue: Rank[], state: { pastCut: boolean }): BaccaratShoe {
  let n = 0;
  return {
    total: 416,
    get remaining() {
      return 416 - n;
    },
    get pastCut() {
      return state.pastCut;
    },
    draw(): Card {
      return { id: `s${n++}`, rank: queue.shift() ?? '10', suit: (['S', 'H', 'D', 'C'] as const)[n % 4] };
    },
  };
}

function setup({ npcs = false, real = false } = {}) {
  // With Math.random at 0.99, no NPC ever sits down; at 0.01, they fill the table.
  if (!npcs) mock.method(Math, 'random', () => 0.99);
  const rooms = new Map<string, BaccaratRoom>();
  const wallets = new Wallets((t) => [...rooms.values()].some((r) => r.players.get(t)?.seat != null), 1000);
  const views: BaccaratView[] = [];
  const queue: Rank[] = [];
  const shoe = { pastCut: false };
  const room = new BaccaratRoom('PUNT', (r) => views.push(r.view()), wallets, { npcs }, real ? undefined : () => stackedShoe(queue, shoe));
  rooms.set('PUNT', room);
  const sit = (token: string, name = token) => {
    room.join(token, name, 'UTC');
    room.connect(token);
    return room.players.get(token)!;
  };
  return { room, wallets, views, sit, queue, shoe };
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('a round', () => {
  test('alone, pressing Deal deals; the stake leaves the bankroll and comes back with winnings', async () => {
    const { room, sit, queue } = setup();
    const ana = sit('ana', 'Ana');
    // Player 2 3 7 (2) against Banker K 6 2 (8): Banker wins.
    queue.push('2', 'K', '3', '6', '7', '2');
    room.setBets('ana', { banker: 40, tie: 10 });
    assert.equal(ana.wallet.bankroll, 1_000, 'chips on the layout are still in the bankroll');
    room.setReady('ana', true);
    assert.equal(room.phase, 'dealing');
    assert.equal(ana.wallet.bankroll, 950);
    assert.equal(room.stakedFor('ana'), 50);

    await untilResult(room);
    const v = room.view();
    assert.equal(v.outcome?.winner, 'banker');
    assert.deepEqual(
      v.hands.banker.map((c) => ('rank' in c ? c.rank : '?')),
      ['K', '6', '2'],
    );
    assert.equal(ana.wallet.bankroll, 950 + 80);
    assert.equal(v.players[0].lastNet, 30);
    assert.deepEqual(v.road, [{ winner: 'banker', playerPair: false, bankerPair: false, natural: false }]);
    assert.equal(room.stakedFor('ana'), 0);
    assert.deepEqual(ana.wallet.games?.baccarat, { rounds: 1, won: 1, naturals: 0, biggestWin: 30, net: 30 });

    await pass(TIMING.result);
    assert.equal(room.phase, 'betting');
    assert.deepEqual(room.view().hands, { player: [], banker: [] }, 'the felt is cleared');
    assert.deepEqual(room.view().players[0].lastBets, { banker: 40, tie: 10 }, 'ready for Repeat');
  });

  test('no card, total or result shows before its turn, in any view sent', async () => {
    const { room, views, sit, queue } = setup();
    sit('ana', 'Ana');
    queue.push('2', 'K', '3', '6', '7', '2');
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    await untilResult(room);
    await pass(TIMING.result);
    // Turn order: Player's two, Banker's two, Player's third, Banker's third.
    const order = ['s0', 's2', 's1', 's3', 's4', 's5'];
    let seen = 0;
    for (const v of views) {
      const all = [...v.hands.player, ...v.hands.banker];
      const up = all.filter((c) => !('hidden' in c)).map((c) => c.id);
      for (const c of all) if ('hidden' in c) assert.deepEqual(Object.keys(c).sort(), ['hidden', 'id'], 'a face-down card is only its id');
      // Cards turn in order, and never turn back while the round is on.
      assert.deepEqual(new Set(up), new Set(order.slice(0, up.length)), `turned: ${up.join(' ')}`);
      if (v.phase !== 'betting') assert.ok(up.length >= seen);
      seen = v.phase === 'betting' ? 0 : up.length;
      if (v.phase !== 'result') assert.equal(v.outcome, null, 'no result before every card is up');
    }
    assert.ok(views.some((v) => v.phase === 'revealing' && v.hands.player.length === 3 && 'hidden' in v.hands.player[2]), 'the third card comes out face down first');
  });

  test('a natural ends it after four cards, and Banker’s three-card 7 pushes Banker bets', async () => {
    const { room, sit, queue } = setup();
    const ana = sit('ana', 'Ana');
    queue.push('9', '2', 'K', '3');
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    await untilResult(room);
    assert.equal(room.view().hands.player.length + room.view().hands.banker.length, 4);
    assert.equal(room.view().outcome?.natural, true);
    assert.equal(ana.wallet.games?.baccarat?.naturals, 1);
    await pass(TIMING.result);

    // Player K 5 K (5), Banker 2 K 5 (7) on three cards.
    queue.push('K', '2', '5', 'K', 'K', '5');
    const before = ana.wallet.bankroll;
    room.setBets('ana', { banker: 50 });
    room.setReady('ana', true);
    await untilResult(room);
    assert.equal(room.view().outcome?.bankerSeven, true);
    assert.equal(ana.wallet.bankroll, before, 'pushed');
    assert.deepEqual(room.view().players[0].wins, [{ bet: 'banker', back: 50, push: true }]);
  });

  test('no chip is made or lost over a thousand rounds of random bets, off a real shoe', async () => {
    const { room, sit } = setup({ real: true });
    const ana = sit('ana', 'Ana');
    // Bets drawn from a fixed sequence, not Math.random (pinned so no NPC sits down).
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 1_000; i++) {
      if (ana.wallet.bankroll < 100) ana.wallet.bankroll += 1_000;
      const bets: Bets = {};
      for (const b of BETS) if (next(3) === 0) bets[b.id] = b.min + next(20);
      if (betTotal(bets) === 0) bets.banker = 10;
      const before = ana.wallet.bankroll - given(ana.wallet);
      room.setBets('ana', bets);
      room.setReady('ana', true);
      await untilResult(room);
      const v = room.view();
      const hands = { player: v.hands.player as Card[], banker: v.hands.banker as Card[] };
      assert.ok([...hands.player, ...hands.banker].every((c) => 'rank' in c), 'every card is up at the result');
      assert.deepEqual(v.outcome, judge(hands.player, hands.banker));
      assert.equal(ana.wallet.bankroll - given(ana.wallet), before - betTotal(bets) + payout(bets, v.outcome!).back);
      await pass(TIMING.result);
    }
    assert.equal(ana.wallet.games?.baccarat?.rounds, 1_000);
  });

  test('a clock starts as betting opens; the cards come when everyone is in, or when it runs out', async () => {
    const { room, sit } = setup();
    sit('ana', 'Ana');
    sit('bo', 'Bo');
    assert.ok(room.view().deadline, 'the clock runs from the start');
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'betting', 'waiting for Bo');
    room.setBets('bo', { banker: 25 });
    room.setReady('bo', true);
    assert.equal(room.phase, 'dealing', 'both in: no waiting out the clock');
    await untilResult(room);
    await pass(TIMING.result);

    // Bo puts chips down but never presses Deal: they play when the clock runs out.
    room.setBets('ana', { player: 25 });
    room.setBets('bo', { banker: 50 });
    room.setReady('ana', true);
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'dealing');
    assert.equal(room.stakedFor('bo'), 50);
    await untilResult(room);
    await pass(TIMING.result);

    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    room.dealNow('ana');
    assert.equal(room.phase, 'dealing');
  });

  test('a clock that runs out with nothing down waits, and starts again with the first chips', async () => {
    const { room, sit } = setup();
    sit('ana', 'Ana');
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'betting');
    assert.equal(room.view().deadline, null, 'no clock while nobody bets');
    room.setBets('ana', { player: 25 });
    assert.ok(room.view().deadline, 'chips down: the clock starts again');
    await pass(TIMING.betCountdown);
    assert.equal(room.phase, 'dealing', 'dealt without pressing Deal');
  });

  test('no bets once the cards are out, and none you can’t cover', async () => {
    const { room, sit } = setup();
    sit('ana', 'Ana');
    assert.throws(() => room.setBets('ana', { player: 5_005 }), /at most/);
    assert.throws(() => room.setReady('ana', true), /chips/);
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    assert.throws(() => room.setBets('ana', { player: 50 }), /cards are out/);
  });

  test('leaving mid-round: the bets ride and are paid, and the seat frees after', async () => {
    const { room, sit, queue } = setup();
    const ana = sit('ana', 'Ana');
    queue.push('9', 'K', 'K', 'K');
    room.setBets('ana', { player: 50 });
    room.setReady('ana', true);
    room.leave('ana');
    await untilResult(room);
    assert.equal(ana.wallet.bankroll, 1_050);
    await pass(TIMING.result);
    assert.equal(ana.seat, null);
  });

  test('past the cut card, a fresh shoe and a fresh scoreboard', async () => {
    const { room, sit, shoe } = setup();
    sit('ana', 'Ana');
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    await untilResult(room);
    assert.equal(room.view().road.length, 1);
    shoe.pastCut = true;
    await pass(TIMING.result);
    assert.deepEqual(room.view().road, []);
  });

  test('the table saves who sat where and the round count, not the bets', async () => {
    const { room, wallets, sit } = setup();
    const ana = sit('ana', 'Ana');
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    const snap = JSON.parse(JSON.stringify(room.snapshot())) as BaccaratSnapshot;
    assert.equal(snap.game, 'baccarat');
    const back = BaccaratRoom.restore(snap, () => {}, wallets);
    assert.equal(back.players.get('ana')!.seat, ana.seat);
    assert.equal(back.round, 1);
    assert.equal(back.phase, 'betting');
  });
});

describe('house players', () => {
  const KINDS: BaccaratKind[] = ['banker', 'player', 'streak', 'chopper', 'tie', 'pairs'];
  const bead = (winner: Bead['winner']): Bead => ({ winner, playerPair: false, bankerPair: false, natural: false });

  test('every kind always bets within the rules, and within what it has, over thousands of rounds', () => {
    const winners: Bead['winner'][] = ['player', 'banker', 'tie'];
    for (const kind of KINDS) {
      for (const unit of [5, 10, 25, 50, 100]) {
        const npc = baccaratNpcOf(kind, unit);
        const road: Bead[] = [];
        for (let i = 0; i < 500; i++) {
          const bankroll = [3, 12, 60, 130, 10_000][i % 5];
          const bets = baccaratNpcBets(npc, bankroll, road);
          assert.equal(betsProblem(bets, bankroll), null, `${kind} $${unit} with $${bankroll}: ${JSON.stringify(bets)}`);
          road.push(bead(winners[Math.floor(Math.random() * 3)]));
        }
      }
    }
  });

  test('the streak chaser follows the last winner and presses while it runs; the chopper bets against it', () => {
    mock.method(Math, 'random', () => 0.5);
    const streak = baccaratNpcOf('streak', 10);
    assert.deepEqual(baccaratNpcBets(streak, 1_000, [bead('player')]), { player: 10 });
    assert.deepEqual(baccaratNpcBets(streak, 1_000, [bead('player'), bead('player')]), { player: 20 });
    assert.deepEqual(baccaratNpcBets(streak, 1_000, [bead('player'), bead('player'), bead('tie'), bead('player')]), { player: 40 });
    assert.deepEqual(baccaratNpcBets(streak, 1_000, [bead('player'), bead('banker')]), { banker: 10 }, 'the streak broke');
    const chopper = baccaratNpcOf('chopper', 25);
    assert.deepEqual(baccaratNpcBets(chopper, 1_000, [bead('banker')]), { player: 25 });
    assert.deepEqual(baccaratNpcBets(chopper, 1_000, [bead('player'), bead('tie')]), { banker: 25 }, 'a tie leaves the last side standing');
  });

  test('the tie hunter backs a Tie once there hasn’t been one for a while', () => {
    mock.method(Math, 'random', () => 0.5);
    const npc = baccaratNpcOf('tie', 10);
    assert.deepEqual(baccaratNpcBets(npc, 1_000, [bead('tie'), bead('banker')]), { banker: 10 });
    assert.deepEqual(baccaratNpcBets(npc, 1_000, [bead('tie'), ...Array(12).fill(bead('banker'))]), { banker: 10, tie: 5 });
  });

  test('they bet as betting opens, but the cards only come out for a person', async () => {
    // At 0.1, NPCs fill the open seats and none sits a round out.
    mock.method(Math, 'random', () => 0.1);
    const { room, sit } = setup({ npcs: true });
    sit('ana', 'Ana');
    const npcs = [...room.players.values()].filter((p) => p.npc);
    assert.ok(npcs.length > 0, 'NPCs sat down');
    assert.ok(npcs.every((p) => p.ready && betTotal(p.bets) > 0 && betsProblem(p.bets, p.wallet.bankroll) === null));
    await pass(TIMING.betCountdown * 2);
    assert.equal(room.phase, 'betting');
    room.setBets('ana', { player: 25 });
    room.setReady('ana', true);
    assert.equal(room.phase, 'dealing');
    assert.ok(npcs.every((p) => p.inRound));
  });
});
