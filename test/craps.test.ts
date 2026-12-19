import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import {
  BETS,
  type Bets,
  type CrapsView,
  type Dice,
  EDGES,
  POINTS,
  type Point,
  betTotal,
  betsProblem,
  contractBets,
  edgeOf,
  judge,
  maxOdds,
  nextPoint,
  oddsStep,
  paysLabel,
  stickmanCall,
} from '../shared/craps.ts';
import { type CrapsKind, crapsNpcBets, crapsNpcOf } from '../server/craps/npc.ts';
import { CrapsRoom, type CrapsSnapshot, TIMING } from '../server/craps/room.ts';
import { reconcileChips } from '../server/games.ts';
import { Wallets, holdings } from '../server/wallets.ts';

/**
 * Craps (docs/craps-plan.md, part 5): the bets and what they pay, every house edge worked out from
 * the 36 ways two dice fall, what a bet can do once it's down, and the table: the shooter, the
 * throw, the dice kept hidden until they land, money on the felt, leaving, clocks and saves.
 */

const ALL_DICE: Dice[] = [];
for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) ALL_DICE.push([a, b]);

/**
 * The exact house edge of the bet `id` in `start`, with the point at `point`: follows it throw by
 * throw (and wherever it travels) through every way the dice can fall, until it's decided, and
 * returns what it loses on average as a share of its stake. A push counts as a decided bet that
 * returns nothing, as the usual edges do, even Don't Pass's bar 12, which leaves the bet where it is.
 */
function exactEdge(start: Bets, point: Point | null, id: string): number {
  type State = { p: number; point: Point | null; bets: Bets; id: string };
  let states = new Map<string, State>([['start', { p: 1, point, bets: start, id }]]);
  let ev = 0;
  for (let i = 0; i < 5000 && states.size; i++) {
    const next = new Map<string, State>();
    for (const s of states.values()) {
      for (const dice of ALL_DICE) {
        const p = s.p / 36;
        const r = judge(s.bets, s.point, dice);
        const mine = r.outcomes.find((o) => o.bet === s.id);
        if (mine?.outcome === 'win') ev += p * mine.paid!;
        else if (mine?.outcome === 'lose') ev -= p * mine.amount;
        if (mine && mine.outcome !== 'travel') continue;
        const to = mine?.outcome === 'travel' ? mine.to! : s.id;
        const state = { point: nextPoint(s.point, dice[0] + dice[1]), bets: r.left, id: to };
        const key = JSON.stringify(state);
        const had = next.get(key);
        if (had) had.p += p;
        else next.set(key, { p, ...state });
      }
    }
    states = next;
    if ([...states.values()].reduce((sum, s) => sum + s.p, 0) < 1e-15) break;
  }
  return -ev / start[id];
}

describe('the bets', () => {
  test('every bet on the felt, by id', () => {
    const ids = [...BETS.keys()];
    for (const id of ['pass', 'dont', 'come', 'dontcome', 'odds-pass', 'odds-dont', 'field', 'any7', 'anycraps', 'aces', 'acedeuce', 'yo', 'twelve', 'horn', 'ce'])
      assert.ok(BETS.has(id), id);
    for (const n of POINTS) for (const id of [`come${n}`, `dontcome${n}`, `odds-come${n}`, `odds-dontcome${n}`, `place${n}`]) assert.ok(BETS.has(id), id);
    for (const n of [4, 6, 8, 10]) assert.ok(BETS.has(`hard${n}`));
    assert.ok(!BETS.has('hard5') && !BETS.has('place7') && !BETS.has('come7'));
    assert.equal(ids.length, 6 + 6 * 5 + 1 + 4 + 8);
  });

  test("every edge in the plan's table comes out of the 36 ways the dice fall", () => {
    const cases: [string, Bets, Point | null, string, number][] = [
      ['Pass', { pass: 30 }, null, 'pass', 1.41],
      ["Don't Pass", { dont: 30 }, null, 'dont', 1.36],
      ['Come', { come: 30 }, 4, 'come', 1.41],
      ["Don't Come", { dontcome: 30 }, 9, 'dontcome', 1.36],
      ['Place 6', { place6: 30 }, 4, 'place6', 1.52],
      ['Place 8', { place8: 30 }, 10, 'place8', 1.52],
      ['Place 5', { place5: 30 }, 4, 'place5', 4.0],
      ['Place 9', { place9: 30 }, 6, 'place9', 4.0],
      ['Place 4', { place4: 30 }, 8, 'place4', 6.67],
      ['Place 10', { place10: 30 }, 5, 'place10', 6.67],
      ['Field', { field: 30 }, null, 'field', 2.78],
      ['Hard 6', { hard6: 30 }, 4, 'hard6', 9.09],
      ['Hard 8', { hard8: 30 }, 5, 'hard8', 9.09],
      ['Hard 4', { hard4: 30 }, 6, 'hard4', 11.11],
      ['Hard 10', { hard10: 30 }, 9, 'hard10', 11.11],
      ['Any 7', { any7: 30 }, 5, 'any7', 16.67],
      ['Any craps', { anycraps: 30 }, null, 'anycraps', 11.11],
      ['Aces', { aces: 30 }, null, 'aces', 13.89],
      ['Twelve', { twelve: 30 }, 6, 'twelve', 13.89],
      ['Ace-deuce', { acedeuce: 30 }, null, 'acedeuce', 11.11],
      ['Yo', { yo: 30 }, 8, 'yo', 11.11],
      ['Horn', { horn: 32 }, null, 'horn', 12.5],
      ['C and E', { ce: 30 }, 5, 'ce', 11.11],
    ];
    for (const [name, bets, point, id, percent] of cases) {
      const edge = exactEdge(bets, point, id);
      assert.ok(Math.abs(edge - EDGES[id]) < 1e-9, `${name}: ${edge} against ${EDGES[id]}`);
      assert.equal(Number((edge * 100).toFixed(2)), percent, name);
      assert.ok(Math.abs(edgeOf(id) - edge) < 1e-9, name);
    }
  });

  test('odds have no edge, taken or laid, behind the line or a Come bet, on every number', () => {
    for (const n of POINTS) {
      const take = 30 * 10; // a multiple of every step
      assert.ok(Math.abs(exactEdge({ pass: 10, 'odds-pass': take }, n, 'odds-pass')) < 1e-12, `odds on ${n}`);
      assert.ok(Math.abs(exactEdge({ dont: 10, 'odds-dont': take }, n, 'odds-dont')) < 1e-12, `laid on ${n}`);
      // Come odds are off on a come-out, which only hands them back: still no edge.
      assert.ok(Math.abs(exactEdge({ [`come${n}`]: 10, [`odds-come${n}`]: take }, null, `odds-come${n}`)) < 1e-12, `come odds on ${n}`);
      assert.ok(Math.abs(exactEdge({ [`dontcome${n}`]: 10, [`odds-dontcome${n}`]: take }, 4, `odds-dontcome${n}`)) < 1e-12, `don't come odds on ${n}`);
      assert.equal(edgeOf(`odds-come${n}`), 0);
    }
  });

  test('with full 3-4-5x odds, Pass comes to 0.37% of everything bet', () => {
    // The odds you can expect to have out per $1 on the line: 3x on 4 and 10, 4x on 5 and 9, 5x on 6 and 8.
    const ways: Record<Point, number> = { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 };
    const odds = POINTS.reduce((sum, n) => sum + (ways[n] / 36) * maxOdds({ pass: 1 }, 'odds-pass', n), 0);
    assert.equal(Number(((EDGES.pass / (1 + odds)) * 100).toFixed(2)), 0.37);
  });
});

describe('a throw', () => {
  const t = (bets: Bets, point: Point | null, dice: Dice) => judge(bets, point, dice);

  test('the line on a come-out: 7 and 11 win, craps loses, bar 12 stands, anything else is the point', () => {
    let r = t({ pass: 10, dont: 10 }, null, [3, 4]);
    assert.deepEqual([r.net, r.back, r.left], [0, 10, { pass: 10 }], 'Pass wins and stays up; Don\'t Pass loses');
    r = t({ pass: 10, dont: 10 }, null, [1, 2]);
    assert.deepEqual([r.net, r.back, r.left], [0, 10, { dont: 10 }]);
    r = t({ pass: 10, dont: 10 }, null, [6, 6]);
    assert.deepEqual([r.net, r.back, r.left], [-10, 0, { dont: 10 }], '12: Pass loses, Don\'t Pass stands');
    assert.equal(r.outcomes.find((o) => o.bet === 'dont')!.outcome, 'stand');
    r = t({ pass: 10, dont: 10 }, null, [2, 4]);
    assert.deepEqual([r.net, r.back, r.left, r.outcomes], [0, 0, { pass: 10, dont: 10 }, []]);
    assert.equal(nextPoint(null, 6), 6);
    assert.equal(nextPoint(null, 7), null);
    assert.equal(nextPoint(null, 12), null);
  });

  test('with a point: the point wins for Pass, 7 for Don\'t Pass, and odds pay true odds', () => {
    let r = t({ pass: 10, 'odds-pass': 50, dont: 10, 'odds-dont': 60 }, 6, [4, 2]);
    // Pass +10 and stays; odds +60 (6 to 5) and come back; Don't Pass and its lay lose.
    assert.deepEqual([r.net, r.back, r.left], [10 + 60 - 10 - 60, 10 + 50 + 60, { pass: 10 }]);
    r = t({ pass: 10, 'odds-pass': 50, dont: 10, 'odds-dont': 60 }, 6, [5, 2]);
    // Seven: Don't Pass +10 and stays up; the lay wins 50 (5 to 6) and comes back; Pass and its odds lose.
    assert.deepEqual([r.net, r.back, r.left], [10 + 50 - 10 - 50, 10 + 60 + 50, { dont: 10 }]);
    r = t({ pass: 10, 'odds-pass': 20 }, 4, [5, 4]);
    assert.deepEqual([r.net, r.left], [0, { pass: 10, 'odds-pass': 20 }]);
    assert.equal(t({ pass: 10, 'odds-pass': 30 }, 4, [2, 2]).net, 10 + 60);
    assert.equal(t({ pass: 10, 'odds-pass': 40 }, 9, [5, 4]).net, 10 + 60);
    assert.equal(t({ dont: 10, 'odds-dont': 60 }, 4, [3, 4]).net, 10 + 30);
    assert.equal(t({ dont: 10, 'odds-dont': 60 }, 5, [3, 4]).net, 10 + 40);
    assert.equal(nextPoint(6, 6), null);
    assert.equal(nextPoint(6, 7), null);
    assert.equal(nextPoint(6, 8), 6);
  });

  test('Come and Don\'t Come travel to their number, then play like the line', () => {
    let r = t({ come: 10, dontcome: 10 }, 4, [3, 5]);
    assert.deepEqual(r.left, { come8: 10, dontcome8: 10 });
    assert.deepEqual(r.outcomes.map((o) => [o.bet, o.outcome, o.to]), [['come', 'travel', 'come8'], ['dontcome', 'travel', 'dontcome8']]);
    r = t({ come: 10 }, 4, [5, 6]);
    assert.deepEqual([r.net, r.back, r.left], [10, 20, {}], 'a Come bet winning on its first throw comes back');
    // A new Come bet travelling to the number an old one wins on.
    r = t({ come: 10, come8: 25, 'odds-come8': 50 }, 4, [4, 4]);
    assert.deepEqual([r.net, r.back, r.left], [25 + 60, 25 + 50 + 85, { come8: 10 }]);
    r = t({ dontcome8: 10, 'odds-dontcome8': 12 }, 4, [3, 4]);
    assert.deepEqual([r.net, r.back, r.left], [10 + 10, 10 + 12 + 20, {}]);
    r = t({ dontcome: 10 }, 4, [6, 6]);
    assert.deepEqual([r.net, r.left], [0, { dontcome: 10 }], 'bar 12');
  });

  test("odds on a Come bet are off on a come-out: they come back whatever happens", () => {
    let r = t({ come6: 10, 'odds-come6': 25 }, null, [3, 4]);
    assert.deepEqual([r.net, r.back, r.left], [-10, 25, {}]);
    r = t({ come6: 10, 'odds-come6': 25 }, null, [3, 3]);
    assert.deepEqual([r.net, r.back, r.left], [10, 20 + 25, {}]);
    // Laid odds on Don't Come work on a come-out.
    r = t({ dontcome6: 10, 'odds-dontcome6': 12 }, null, [3, 4]);
    assert.equal(r.net, 10 + 10);
  });

  test('Place bets and Hardways are off on a come-out, and stay up when they win', () => {
    let r = t({ place6: 12, place5: 10, hard8: 5 }, null, [3, 4]);
    assert.deepEqual([r.net, r.left], [0, { place6: 12, place5: 10, hard8: 5 }]);
    r = t({ place6: 12, place5: 10, place4: 10, hard6: 5 }, 9, [3, 3]);
    // Place 6 pays 14 (7 to 6), the hard 6 pays 45 (9 to 1); both stay up.
    assert.deepEqual([r.net, r.back, r.left], [14 + 45, 14 + 45, { place6: 12, place5: 10, place4: 10, hard6: 5 }]);
    assert.equal(t({ place4: 10 }, 9, [1, 3]).net, 18);
    assert.equal(t({ place5: 10 }, 9, [1, 4]).net, 14);
    r = t({ hard6: 5, hard8: 5 }, 9, [2, 4]);
    assert.deepEqual([r.net, r.left], [-5, { hard8: 5 }], 'an easy 6 takes the hard 6');
    r = t({ place6: 12, place8: 12, hard4: 5 }, 9, [6, 1]);
    assert.deepEqual([r.net, r.left], [-29, {}], 'seven out');
    assert.equal(t({ hard4: 5 }, 9, [2, 2]).net, 35);
  });

  test('the Field and the one-roll bets', () => {
    assert.equal(t({ field: 10 }, null, [1, 1]).net, 20);
    assert.equal(t({ field: 10 }, null, [6, 6]).net, 30);
    assert.equal(t({ field: 10 }, null, [4, 5]).net, 10);
    assert.equal(t({ field: 10 }, null, [3, 4]).net, -10);
    assert.deepEqual(t({ field: 10 }, null, [4, 5]).left, { field: 10 }, 'a winner stays up');
    assert.deepEqual(t({ field: 10 }, null, [3, 5]).left, {}, 'a loser is swept');
    assert.equal(t({ any7: 5 }, 4, [3, 4]).net, 20);
    assert.equal(t({ anycraps: 5 }, 4, [1, 2]).net, 35);
    assert.equal(t({ aces: 1, twelve: 1 }, 4, [1, 1]).net, 29);
    assert.equal(t({ yo: 2, acedeuce: 2 }, 4, [5, 6]).net, 28);
    assert.equal(t({ any7: 5, yo: 5 }, 4, [2, 2]).net, -10);
  });

  test('the Horn: a quarter on each of 2, 3, 11 and 12, the other three quarters lose', () => {
    // $4: a 2 pays 30 to 1 on its $1 and the other $3 lose, so +$27; a 3 pays 15 to 1 on its $1, so +$12.
    assert.equal(t({ horn: 4 }, null, [1, 1]).net, 27);
    assert.equal(t({ horn: 4 }, null, [6, 6]).net, 27);
    assert.equal(t({ horn: 4 }, null, [1, 2]).net, 12);
    assert.equal(t({ horn: 4 }, null, [5, 6]).net, 12);
    assert.equal(t({ horn: 4 }, null, [3, 4]).net, -4);
    assert.deepEqual(t({ horn: 8 }, null, [5, 6]).left, { horn: 8 }, 'a winner stays up');
  });

  test('C and E: half on any craps, half on 11', () => {
    // $2: craps pays 7 to 1 on its $1 and the 11 half loses, so +$6; an 11 pays 15 to 1 on its $1, so +$14.
    for (const d of [[1, 1], [1, 2], [6, 6]] as Dice[]) assert.equal(t({ ce: 2 }, null, d).net, 6);
    assert.equal(t({ ce: 2 }, null, [5, 6]).net, 14);
    assert.equal(t({ ce: 2 }, null, [3, 4]).net, -2);
  });

  test('every payout is whole dollars, for any bets that pass the checks', () => {
    for (let i = 0; i < 3000; i++) {
      const point = Math.random() < 0.3 ? null : POINTS[Math.floor(Math.random() * 6)];
      const bets = randomLegalBets(point, 50_000);
      for (const dice of ALL_DICE) {
        const r = judge(bets, point, dice);
        assert.ok(Number.isInteger(r.back) && Number.isInteger(r.net), `${JSON.stringify(bets)} on ${dice}`);
        // Nothing appears: what comes back and what stays is what went down plus what was won.
        assert.equal(r.back + betTotal(r.left), betTotal(bets) + r.net);
      }
    }
  });

  test("the stickman's calls", () => {
    assert.equal(stickmanCall(null, [3, 3]), 'Six, the hard way. The point is six.');
    assert.equal(stickmanCall(null, [5, 6]), 'Yo, eleven, a winner on the come-out.');
    assert.equal(stickmanCall(null, [1, 1]), 'Craps, aces. The line loses.');
    assert.equal(stickmanCall(6, [3, 4]), 'Seven out. The line loses.');
    assert.equal(stickmanCall(8, [5, 3]), 'Eight, easy. Winner, the point is made!');
    assert.equal(stickmanCall(8, [4, 5]), 'Nine.');
  });
});

/** Some bets that are allowed together with the point where it is, as a player might make them. */
function randomLegalBets(point: Point | null, funds: number): Bets {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
  const bets: Bets = {};
  const n = () => pick(POINTS);
  const units = (step: number, most = 20) => step * (1 + Math.floor(Math.random() * most));
  if (point === null) {
    if (Math.random() < 0.7) bets[Math.random() < 0.8 ? 'pass' : 'dont'] = units(5);
  } else {
    if (Math.random() < 0.6) bets.pass = units(5);
    if (Math.random() < 0.3) bets.dont = units(5);
    if (Math.random() < 0.4) bets.come = units(5);
    if (Math.random() < 0.2) bets.dontcome = units(5);
  }
  for (let i = 0; i < 2; i++) if (Math.random() < 0.5) bets[`come${n()}`] = units(5);
  if (Math.random() < 0.3) bets[`dontcome${n()}`] = units(5);
  for (const id of Object.keys(bets)) {
    const odds = id === 'pass' ? 'odds-pass' : id === 'dont' ? 'odds-dont' : id.startsWith('come') && id !== 'come' ? `odds-${id}` : id.startsWith('dontcome') && id !== 'dontcome' ? `odds-${id}` : null;
    if (!odds || Math.random() < 0.3) continue;
    const most = maxOdds(bets, odds, point);
    if (!most) continue;
    const step = oddsStep(odds, point);
    bets[odds] = Math.random() < 0.5 ? most : step * (1 + Math.floor(Math.random() * (most / step)));
  }
  for (const p of POINTS) if (Math.random() < 0.3) bets[`place${p}`] = units(BETS.get(`place${p}`)!.step);
  if (Math.random() < 0.3) bets.field = units(5);
  for (const h of [4, 6, 8, 10]) if (Math.random() < 0.15) bets[`hard${h}`] = units(1, 10);
  for (const id of ['any7', 'anycraps', 'aces', 'acedeuce', 'yo', 'twelve', 'horn', 'ce']) if (Math.random() < 0.1) bets[id] = units(BETS.get(id)!.step, 10);
  if (betTotal(bets) > funds) return {};
  return bets;
}

describe('steps, limits and what a bet can do once it is down', () => {
  test('Place 6 and 8 go in $6s, Place 4, 5, 9 and 10 in $5s', () => {
    assert.equal(betsProblem({}, { place6: 12, place5: 10 }, 4, 100), null);
    assert.match(betsProblem({}, { place6: 10 }, 4, 100)!, /\$6s/);
    assert.match(betsProblem({}, { place4: 6 }, 4, 100)!, /\$5s/);
    assert.match(betsProblem({}, { place8: 3 }, 4, 100)!, /at least \$6/);
    assert.equal(BETS.get('place6')!.max, 996);
  });

  test('odds: 3-4-5x taken and 6x laid, in steps that pay whole dollars', () => {
    assert.deepEqual(POINTS.map((n) => maxOdds({ pass: 10 }, 'odds-pass', n)), [30, 40, 50, 50, 40, 30]);
    assert.deepEqual(POINTS.map((n) => maxOdds({ dont: 10 }, 'odds-dont', n)), [60, 60, 60, 60, 60, 60]);
    assert.deepEqual(POINTS.map((n) => oddsStep('odds-pass', n)), [1, 2, 5, 5, 2, 1]);
    assert.deepEqual(POINTS.map((n) => oddsStep('odds-dont', n)), [2, 3, 6, 6, 3, 2]);
    assert.equal(maxOdds({ come9: 15 }, 'odds-come9', null), 60);
    assert.equal(maxOdds({}, 'odds-pass', 6), 0);
    assert.equal(betsProblem({ pass: 10 }, { pass: 10, 'odds-pass': 50 }, 6, 100), null);
    assert.match(betsProblem({ pass: 10 }, { pass: 10, 'odds-pass': 55 }, 6, 100)!, /most odds there are \$50/);
    assert.match(betsProblem({ pass: 10 }, { pass: 10, 'odds-pass': 7 }, 5, 100)!, /\$2s/);
    assert.match(betsProblem({}, { 'odds-come5': 10 }, 4, 100)!, /Come on 5 before its odds/);
    assert.match(betsProblem({}, { pass: 10, 'odds-pass': 10 }, null, 100)!, /once there is a point/);
  });

  test('full odds always fall on the steps, whatever the line bet', () => {
    for (let flat = 5; flat <= 1000; flat++) {
      for (const n of POINTS) {
        assert.equal(maxOdds({ pass: flat }, 'odds-pass', n) % oddsStep('odds-pass', n), 0, `${flat} on ${n}`);
        assert.equal(maxOdds({ dont: flat }, 'odds-dont', n) % oddsStep('odds-dont', n), 0, `${flat} laid on ${n}`);
      }
    }
  });

  test('limits: $5 to $1,000 on the main bets, $1 to $100 on the props, whole dollars', () => {
    assert.match(betsProblem({}, { pass: 4 }, null, 10_000)!, /at least \$5/);
    assert.match(betsProblem({}, { pass: 1_001 }, null, 10_000)!, /at most \$1,000/);
    assert.match(betsProblem({}, { yo: 101 }, null, 10_000)!, /at most \$100/);
    assert.equal(betsProblem({}, { yo: 1, hard4: 1 }, null, 10_000), null);
    assert.match(betsProblem({}, { horn: 6 }, null, 10_000)!, /\$4s/);
    assert.match(betsProblem({}, { ce: 3 }, null, 10_000)!, /\$2s/);
    assert.equal(betsProblem({}, { horn: 100, ce: 100 }, null, 10_000), null);
    assert.equal(paysLabel('horn'), '27 to 4 on 2 or 12, 3 to 1 on 3 or 11');
    assert.equal(paysLabel('ce'), '3 to 1 on 2, 3 or 12, 7 to 1 on 11');
    assert.equal(paysLabel('yo'), '15 to 1');
    assert.match(betsProblem({}, { pass: 5.5 }, null, 100)!, /whole dollars/);
    assert.match(betsProblem({}, { pass: '5' }, null, 100)!, /whole dollars/);
    assert.match(betsProblem({}, { nope: 5 }, null, 100)!, /isn't a bet/);
    assert.match(betsProblem({}, [5], null, 100)!, /make sense/);
    assert.match(betsProblem({ field: 50 }, { field: 50, pass: 60 }, null, 50)!, /bankroll/);
    assert.equal(betsProblem({ field: 50 }, { field: 50, pass: 50 }, null, 50), null, 'only what is added needs covering');
  });

  test('what can change once there is a point', () => {
    assert.match(betsProblem({ pass: 10 }, { pass: 0 }, 6, 100)!, /stays until the point/);
    assert.match(betsProblem({ pass: 10 }, { pass: 20 }, 6, 100)!, /stays until the point/);
    assert.match(betsProblem({}, { pass: 10 }, 6, 100)!, /stays until the point/);
    assert.equal(betsProblem({ pass: 10 }, { pass: 0 }, null, 100), null, 'before the come-out it can come down');
    assert.equal(betsProblem({ dont: 10 }, { dont: 5 }, 6, 100), null);
    assert.match(betsProblem({ dont: 10 }, { dont: 15 }, 6, 100)!, /only take it down/);
    assert.match(betsProblem({ dont: 10, 'odds-dont': 60 }, { dont: 5, 'odds-dont': 60 }, 6, 100)!, /most odds there are \$30/);
    assert.match(betsProblem({}, { come: 10 }, null, 100)!, /once there's a point/);
    assert.match(betsProblem({ come6: 10 }, { come6: 0 }, 4, 100)!, /stays until it wins or loses/);
    assert.equal(betsProblem({ dontcome6: 10 }, { dontcome6: 0 }, 4, 100), null);
    assert.equal(betsProblem({ place6: 12, field: 5 }, {}, 4, 100), null);
    assert.deepEqual(contractBets({ pass: 10, 'odds-pass': 20, come6: 10, dontcome8: 10, place6: 12 }, 4), { pass: 10, come6: 10 });
    assert.deepEqual(contractBets({ pass: 10, come6: 10 }, null), { come6: 10 });
  });
});

// ─── The table ───────────────────────────────────────────────────────────

const START = new Date('2026-12-12T15:00:00Z').getTime();

async function pass(ms: number, step = 50) {
  for (let t = 0; t < ms; t += step) {
    mock.timers.tick(step);
    await new Promise((r) => setImmediate(r));
  }
}

function setup({ npcs = false } = {}) {
  const rooms = new Map<string, CrapsRoom>();
  const wallets = new Wallets((t) => [...rooms.values()].some((r) => r.players.get(t)?.seat != null), 1000);
  const views: CrapsView[] = [];
  const room = new CrapsRoom('DICE', (r) => views.push(r.view()), wallets, { npcs });
  rooms.set('DICE', room);
  // Dice the test chooses, or fair ones once it runs out.
  const dice: Dice[] = [];
  room.rollDice = () => dice.shift() ?? [randomInt(1, 7), randomInt(1, 7)];
  const sit = (token: string, name = token) => {
    room.join(token, name, 'UTC');
    room.connect(token);
    return room.players.get(token)!;
  };
  /** The shooter's token. */
  const shooter = () => {
    const id = room.view().shooter;
    return [...room.players.values()].find((p) => p.id === id)?.token ?? null;
  };
  /** The shooter throws `d` once the Roll button wakes, and the felt settles. */
  const throwDice = async (d: Dice) => {
    dice.push(d);
    await pass(TIMING.rollWakes);
    room.roll(shooter()!);
    await pass(TIMING.throw + TIMING.result);
  };
  return { room, wallets, views, sit, shooter, throwDice, dice };
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('a craps table', () => {
  test('a hand: the come-out sets the point, bets come and go, and the point is made', async () => {
    const { room, sit, throwDice, shooter } = setup();
    const ana = sit('t-ana', 'Ana');
    assert.equal(shooter(), 't-ana', 'the first person seated has the dice');
    assert.throws(() => room.roll('t-ana'), /Give everyone a moment/);
    await pass(TIMING.rollWakes);
    assert.throws(() => room.roll('t-ana'), /Bet the Pass Line/);

    room.setBets('t-ana', { pass: 10 });
    assert.equal(ana.wallet.bankroll, 990, 'a bet leaves the bankroll as it goes down');
    assert.equal(ana.wallet.onTables, 10);
    assert.equal(holdings(ana.wallet), 1000);
    await throwDice([3, 3]);
    assert.equal(room.point, 6);
    assert.equal(room.view().call, 'Six, the hard way. The point is six.');

    room.setBets('t-ana', { 'odds-pass': 50, place8: 12, field: 5 });
    assert.throws(() => room.setBets('t-ana', { pass: 0 }), /stays until the point/);
    await throwDice([4, 4]);
    // Place 8 pays 14 and stays up; the Field loses.
    assert.equal(ana.wallet.bankroll, 990 - 50 - 12 - 5 + 14);
    assert.deepEqual(ana.bets, { pass: 10, 'odds-pass': 50, place8: 12 });

    room.setBets('t-ana', { place8: 0 });
    await throwDice([2, 4]);
    // The point: Pass +10 (stays up), odds +60 and back.
    assert.equal(room.point, null);
    assert.deepEqual(ana.bets, { pass: 10 });
    assert.equal(ana.wallet.bankroll, 990 - 5 + 14 + 10 + 60);
    assert.equal(holdings(ana.wallet), 1000 - 5 + 14 + 10 + 60);
    assert.equal(ana.wallet.games!.craps!.net, -5 + 14 + 10 + 60);
    assert.equal(ana.wallet.games!.craps!.pointsMade, 1);
    assert.equal(shooter(), 't-ana', 'making the point keeps the dice');
    assert.equal(room.view().handThrows, 3);
  });

  test('a seven-out sweeps the line and passes the dice round the table', async () => {
    const { room, sit, throwDice, shooter } = setup();
    const ana = sit('t-ana', 'Ana');
    const bo = sit('t-bo', 'Bo');
    const cy = sit('t-cy', 'Cy');
    const first = shooter()!;
    room.setBets(first, { pass: 10 });
    room.setBets('t-bo', { dont: 10 });
    await throwDice([4, 5]);
    room.setBets('t-cy', { place6: 6, hard10: 2 });
    await throwDice([2, 5]);
    assert.equal(room.point, null);
    const order = room.view().players.map((p) => p.seat);
    const seatOf = (t: string) => room.players.get(t)!.seat!;
    const next = room.view().players.find((p) => p.seat === order.find((s) => s > seatOf(first)) ?? order[0])!;
    assert.equal(room.view().shooter, next.id, 'the dice go to the next seat round');
    assert.equal(holdings(bo.wallet), 1010, "Don't Pass won");
    assert.deepEqual(bo.bets, { dont: 10 }, 'and stays up');
    assert.equal(holdings(cy.wallet), 992);
    const s = room.players.get(first)!.wallet.games!.craps!;
    assert.deepEqual([s.hands, s.won, s.longestHand], [1, 0, 2]);
    assert.equal(bo.wallet.games!.craps!.won, 1);
    assert.deepEqual(room.view().longest, { name: room.players.get(first)!.name, throws: 2 });
  });

  test('a Come bet travels to its number and takes odds there', async () => {
    const { room, sit, throwDice } = setup();
    const ana = sit('t-ana', 'Ana');
    room.setBets('t-ana', { pass: 10 });
    await throwDice([2, 2]);
    room.setBets('t-ana', { come: 10 });
    await throwDice([4, 5]);
    assert.deepEqual(ana.bets, { pass: 10, come9: 10 });
    assert.throws(() => room.setBets('t-ana', { come9: 0 }), /stays until it wins or loses/);
    room.setBets('t-ana', { 'odds-come9': 40 });
    await throwDice([6, 3]);
    assert.deepEqual(ana.bets, { pass: 10 });
    assert.equal(holdings(ana.wallet), 1000 + 10 + 60);
  });

  test("the dice stay hidden until they land, from every view", async () => {
    const { room, views, sit } = setup();
    sit('t-ana', 'Ana');
    room.setBets('t-ana', { pass: 10 });
    room.rollDice = () => [5, 6];
    await pass(TIMING.rollWakes);
    const during = views.length;
    room.roll('t-ana');
    await pass(TIMING.throw - 100);
    const tumbling = views.slice(during);
    assert.ok(tumbling.length > 0);
    assert.equal(room.view().phase, 'throwing');
    for (const v of [...tumbling, room.view()]) {
      assert.equal(v.dice, null);
      assert.equal(v.call, null);
      assert.ok(v.players.every((p) => p.outcomes.length === 0 && p.lastNet === null));
      assert.ok(!JSON.stringify(v.recent).includes('[5,6]'));
    }
    await pass(200);
    assert.deepEqual(room.view().dice, [5, 6]);
    assert.equal(room.view().players[0].lastNet, 10);
  });

  test('no bets while the dice are out', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.setBets('t-ana', { pass: 10 });
    await pass(TIMING.rollWakes);
    room.roll('t-ana');
    assert.throws(() => room.setBets('t-ana', { field: 5 }), /no more bets/);
    assert.throws(() => room.clearBets('t-ana'), /no more bets/);
    assert.throws(() => room.roll('t-ana'), /already out/);
  });

  test('Ready only counts while betting is open, so it never carries into the next round', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.setBets('t-ana', { pass: 10 });
    await pass(TIMING.rollWakes);
    room.roll('t-ana');
    assert.throws(() => room.setReady('t-ana', true), /Wait for betting/);
    await pass(TIMING.throw);
    assert.equal(room.phase, 'result');
    assert.throws(() => room.setReady('t-ana', true), /Wait for betting/);
    await pass(TIMING.result);
    assert.equal(room.phase, 'betting');
    assert.equal(room.players.get('t-ana')!.ready, false);
    room.setReady('t-ana', true);
    assert.equal(room.players.get('t-ana')!.ready, true);
  });

  test("only the shooter throws, and only with a line bet on a come-out", async () => {
    const { room, sit, shooter } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const other = shooter() === 't-ana' ? 't-bo' : 't-ana';
    room.setBets(other, { pass: 10 });
    await pass(TIMING.rollWakes);
    assert.throws(() => room.roll(other), /don't have the dice/);
  });

  test('a slow shooter: the stickman throws for them, and twice running the dice pass', async () => {
    const { room, sit, shooter, dice } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const first = shooter()!;
    room.setBets(first, { pass: 10 });
    dice.push([2, 2], [3, 3]);
    await pass(TIMING.rollWakes + TIMING.shooterClock + TIMING.throw + TIMING.result);
    assert.equal(room.point, 4, 'the stickman threw for them');
    assert.equal(shooter(), first);
    await pass(TIMING.rollWakes + TIMING.shooterClock + TIMING.throw + TIMING.result);
    assert.equal(room.point, 4, 'a second throw for them');
    assert.notEqual(shooter(), first, 'then the dice pass');
    assert.equal(room.players.get(first)!.bets.pass, 10, 'their bet rides with the next shooter');
  });

  test('no line bet on a come-out: the dice pass, and nobody holds them until someone bets', async () => {
    const { room, sit, shooter } = setup();
    sit('t-ana', 'Ana');
    await pass(TIMING.rollWakes + TIMING.shooterClock);
    assert.equal(shooter(), null, "Ana's alone, so nobody has the dice");
    assert.equal(room.view().deadline, null);
    room.setBets('t-ana', { field: 5 });
    assert.equal(shooter(), null);
    room.setBets('t-ana', { pass: 5 });
    assert.equal(shooter(), 't-ana', 'a line bet picks them up');
  });

  test('switching Shoot off passes the dice, and the next shooter carries on with the point', async () => {
    const { room, sit, throwDice, shooter } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const first = shooter()!;
    const second = first === 't-ana' ? 't-bo' : 't-ana';
    room.setBets(first, { pass: 10 });
    await throwDice([4, 1]);
    room.setShoots(first, false);
    assert.equal(shooter(), second);
    assert.equal(room.point, 5, 'the point stays');
    await throwDice([2, 3]);
    assert.equal(holdings(room.players.get(first)!.wallet), 1010, "the first shooter's Pass bet wins on the new shooter's throw");
  });

  test('leaving with a bet on a number: what can come down does, the rest rides and pays', async () => {
    const { room, sit, throwDice, shooter } = setup();
    const ana = sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    assert.equal(shooter(), 't-ana');
    room.setBets('t-ana', { pass: 10 });
    await throwDice([5, 5]);
    room.setBets('t-ana', { place6: 12, 'odds-pass': 30 });
    const bank = ana.wallet.bankroll;
    room.leave('t-ana');
    assert.equal(ana.leaving, true);
    assert.notEqual(ana.seat, null, 'her seat is held while her Pass bet rides');
    assert.equal(ana.wallet.bankroll, bank + 42, 'the Place bet and odds came back');
    assert.deepEqual(ana.bets, { pass: 10 });
    assert.equal(shooter(), 't-bo', 'and the dice passed, with the point still on');
    assert.equal(room.point, 10);
    assert.throws(() => room.setBets('t-ana', { field: 5 }), /left/);
    await throwDice([6, 4]);
    assert.equal(ana.seat, null, 'decided: her seat frees');
    assert.equal(ana.wallet.onTables, undefined);
    assert.equal(ana.wallet.bankroll, 1010, 'her Pass bet won, and came back with its winnings');
  });

  test('leaving with nothing that has to stay hands everything back', async () => {
    const { room, sit } = setup();
    const ana = sit('t-ana', 'Ana');
    room.setBets('t-ana', { pass: 10, field: 5, yo: 1 });
    room.leave('t-ana');
    assert.equal(ana.seat, null);
    assert.equal(ana.wallet.bankroll, 1000);
    assert.equal(ana.wallet.onTables, undefined);
  });

  test('the clock stops while nobody is here, and a come-out shooter who is away loses the dice', async () => {
    const { room, sit, shooter } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const first = shooter()!;
    room.disconnect(first);
    assert.notEqual(shooter(), first);
    room.disconnect(shooter()!);
    assert.equal(room.view().deadline, null, 'nobody watching: no throws');
  });

  test("a table's felt comes back after a restart, and closing a table hands it back too", async () => {
    const { room, wallets, sit, throwDice } = setup();
    const ana = sit('t-ana', 'Ana');
    room.setBets('t-ana', { pass: 10 });
    await throwDice([3, 1]);
    room.setBets('t-ana', { 'odds-pass': 30, place6: 18, hard8: 5 });
    const before = holdings(ana.wallet);
    assert.equal(ana.wallet.onTables, 63);
    const saved = JSON.parse(JSON.stringify(room.snapshot())) as CrapsSnapshot;
    assert.ok(!('bets' in saved.players[0]), 'bets are not saved');
    // The server comes back: the wallet still says $63 is on a table, and the table holds nothing.
    const back = CrapsRoom.restore(saved, () => {}, wallets);
    assert.equal(back.point, null, 'a new come-out');
    assert.equal(back.chipsHeld('t-ana'), 0);
    reconcileChips(wallets, [back]);
    assert.equal(ana.wallet.bankroll, before);
    assert.equal(ana.wallet.onTables, undefined);
    assert.deepEqual(back.view().recent, room.view().recent);

    // Closing a table for good.
    const other = setup();
    const bo = other.sit('t-bo', 'Bo');
    other.room.setBets('t-bo', { pass: 10, field: 20 });
    other.room.destroy();
    assert.equal(bo.wallet.bankroll, 1000);
    assert.equal(bo.wallet.onTables, undefined);
  });

  test('after a restart, the dice go to the seat after the last shooter', () => {
    const { wallets } = setup();
    const saved: CrapsSnapshot = {
      game: 'craps',
      code: 'DICE',
      public: true,
      throws: 40,
      recent: [{ dice: [3, 4], point: 6 }, { dice: [9, 1] as unknown as Dice, point: null }],
      longest: { name: 'Ana', throws: 12 },
      lastShooterSeat: 2,
      players: [
        { token: 't-ana', id: 'a', name: 'Ana', seat: 2, shoots: true },
        { token: 't-bo', id: 'b', name: 'Bo', seat: 3, shoots: true },
        { token: 't-cy', id: 'c', name: 'Cy', seat: 4, shoots: false },
      ],
    };
    const room = CrapsRoom.restore(saved, () => {}, wallets);
    assert.equal(room.view().recent.length, 1, 'impossible dice are dropped');
    assert.deepEqual(room.view().longest, { name: 'Ana', throws: 12 });
    room.connect('t-cy');
    assert.equal(room.view().shooter, null, "Cy doesn't shoot");
    room.connect('t-ana');
    room.connect('t-bo');
    assert.ok(['a', 'b'].includes(room.view().shooter!));
  });

  test('no chip is created or lost over thousands of throws, with bets coming and going', async () => {
    const { room, sit, shooter, dice } = setup();
    const people = ['t-ana', 't-bo', 't-cy'].map((t) => sit(t, t.slice(2)));
    for (const p of people) p.wallet.bankroll = 1_000_000;
    const start = new Map(people.map((p) => [p.token, holdings(p.wallet)]));
    for (let i = 0; i < 1500; i++) {
      for (const p of people) {
        // Some bets on top of what's down, some taken off, some refused.
        // Come bets on a number get there by travelling, not by being placed.
        const wish = Object.entries(randomLegalBets(room.point, p.wallet.bankroll)).filter(([id]) => !/^(dont)?come\d/.test(id));
        try {
          room.setBets(p.token, Object.fromEntries(wish.filter(() => Math.random() < 0.4)));
        } catch {
          // Not allowed with what's already down: fine.
        }
        if (Math.random() < 0.05) room.clearBets(p.token);
        if (Math.random() < 0.1) {
          const id = Object.keys(p.bets)[0];
          if (id) {
            try {
              room.setBets(p.token, { [id]: 0 });
            } catch {
              // A contract: fine.
            }
          }
        }
      }
      const who = shooter()!;
      if (room.point === null && !room.players.get(who)!.bets.pass && !room.players.get(who)!.bets.dont) room.setBets(who, { pass: 5 });
      dice.push([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
      mock.timers.tick(TIMING.rollWakes);
      room.roll(who);
      mock.timers.tick(TIMING.throw);
      mock.timers.tick(TIMING.result);
      for (const p of people) {
        const s = p.wallet.games?.craps;
        assert.equal(holdings(p.wallet), start.get(p.token)! + (s?.net ?? 0), `${p.name} after throw ${i}`);
        assert.equal(p.wallet.onTables ?? 0, room.chipsHeld(p.token));
        assert.ok(p.wallet.bankroll >= 0);
        assert.ok(Object.values(p.bets).every((v) => Number.isInteger(v) && v > 0));
      }
    }
    assert.ok(room.throws >= 1500);
    await pass(0);
  });
});

// ─── NPCs ────────────────────────────────────────────────────────────────

/**
 * One NPC alone at a table of fair dice for `throws` throws, with every change it asks for put
 * through a person's checks: what it bet on, how many changes were refused, and the most it had
 * on any one bet.
 */
function playAlone(kind: CrapsKind, shooting: boolean, throws = 3000) {
  const npc = crapsNpcOf(kind);
  let bets: Bets = {};
  let point: Point | null = null;
  let outcomes: ReturnType<typeof judge>['outcomes'] = [];
  const placed = new Set<string>();
  const most: Record<string, number> = {};
  let refused = 0;
  for (let i = 0; i < throws; i++) {
    for (const [id, amount] of Object.entries(crapsNpcBets(npc, bets, point, outcomes, shooting))) {
      const next = { ...bets, [id]: amount };
      if (betsProblem(bets, next, point, 1_000_000)) {
        refused++;
        continue;
      }
      bets = Object.fromEntries(Object.entries(next).filter(([, v]) => v > 0));
      placed.add(id);
    }
    for (const [id, v] of Object.entries(bets)) most[id] = Math.max(most[id] ?? 0, v);
    const dice: Dice = [randomInt(1, 7), randomInt(1, 7)];
    const r = judge(bets, point, dice);
    bets = r.left;
    for (const id of Object.keys(bets)) placed.add(id);
    outcomes = r.outcomes;
    point = nextPoint(point, dice[0] + dice[1]);
  }
  return { placed: [...placed].sort(), refused, most, npc };
}

describe('NPCs', () => {
  const comeNumbers = (ids: string[]) => ids.filter((id) => /^come\d+$/.test(id));

  test('every personality bets only what a person could, over thousands of throws', () => {
    for (const kind of ['right', 'dark', 'come', 'sixeight', 'ironcross', 'hardway'] as CrapsKind[]) {
      for (const shooting of [false, true]) assert.equal(playAlone(kind, shooting).refused, 0, `${kind}${shooting ? ', shooting' : ''}`);
    }
  });

  test('the right bettor: Pass with full odds', () => {
    const { placed } = playAlone('right', false);
    assert.deepEqual(placed, ['odds-pass', 'pass']);
  });

  test("the dark side: Don't Pass, laying full odds", () => {
    const { placed, most } = playAlone('dark', false);
    assert.deepEqual(placed, ['dont', 'odds-dont']);
    assert.equal(most['odds-dont'], 60, 'six times the $10 line bet');
  });

  test('the come builder: Pass and Come bets with odds, up to three numbers', () => {
    const { placed } = playAlone('come', false);
    assert.ok(['pass', 'odds-pass', 'come'].every((id) => placed.includes(id)));
    assert.ok(comeNumbers(placed).length >= 4, 'Come bets reach most numbers over a session');
    assert.ok(comeNumbers(placed).every((id) => placed.includes(`odds-${id}`)), 'with odds on each');
    assert.ok(placed.every((id) => /^(pass|odds-pass|come|come\d+|odds-come\d+)$/.test(id)), placed.join());
  });

  test('six and eight: only Place 6 and 8, pressed after hits; the line only to shoot', () => {
    const watching = playAlone('sixeight', false);
    assert.deepEqual(watching.placed, ['place6', 'place8']);
    assert.ok(watching.most.place6 > 12 && watching.most.place6 <= 48, `pressed to ${watching.most.place6}`);
    assert.ok(watching.most.place6 % 6 === 0);
    assert.deepEqual(playAlone('sixeight', true).placed, ['pass', 'place6', 'place8']);
  });

  test('the iron cross: Place 5, 6 and 8, and the Field', () => {
    const { placed, most } = playAlone('ironcross', false);
    assert.deepEqual(placed, ['field', 'place5', 'place6', 'place8']);
    assert.deepEqual([most.place5, most.place6, most.field], [10, 12, 10]);
  });

  test('the hardway dreamer: Pass, small odds, the Hardways, and a Yo when shooting', () => {
    const watching = playAlone('hardway', false);
    assert.deepEqual(watching.placed, ['hard10', 'hard4', 'hard6', 'hard8', 'odds-pass', 'pass']);
    assert.ok(watching.most['odds-pass'] <= 10, 'about one times');
    assert.ok(playAlone('hardway', true).placed.includes('yo'));
  });

  test('an NPC shooter throws 15 to 20 seconds after betting opens, or at once when everyone is ready', async () => {
    const { room, shooter } = setup({ npcs: true });
    // At 0.1, NPCs take the open seats and wait 12.5 s past Roll waking.
    mock.method(Math, 'random', () => 0.1);
    room.join('t-ana', 'Ana', 'UTC');
    const npcs = [...room.players.values()].filter((p) => p.npc);
    assert.ok(npcs.length > 0, 'NPCs sat down');
    assert.ok(room.players.get(shooter()!)!.npc, 'an NPC has the dice while Ana is still connecting');
    assert.equal(room.view().deadline, null, "and doesn't throw with nobody watching");
    room.connect('t-ana');
    assert.ok(room.players.get(shooter()!)!.bets.pass || room.players.get(shooter()!)!.bets.dont, 'the shooter bet the line');
    await pass(TIMING.rollWakes + 12_450);
    assert.equal(room.phase, 'betting');
    await pass(100);
    assert.equal(room.phase, 'throwing', 'they threw');
    await pass(TIMING.throw + TIMING.result);
    if (room.players.get(shooter()!)?.npc) {
      room.setReady('t-ana', true);
      await pass(50);
      assert.equal(room.phase, 'throwing', 'Ana was ready, so they threw at once');
    }
  });

  test('NPCs come and go between hands, shoot their turn, and never leave while shooting', async () => {
    const { room, sit, shooter } = setup({ npcs: true });
    const people = [sit('t-ana', 'Ana'), sit('t-bo', 'Bo')];
    for (const p of people) p.wallet.bankroll = 1_000_000;
    const start = new Map(people.map((p) => [p.token, holdings(p.wallet)]));
    const npcsSeen = new Set<string>();
    let npcThrows = 0;
    for (let i = 0; i < 1200; i++) {
      for (const p of people) {
        const wish = Object.entries(randomLegalBets(room.point, p.wallet.bankroll)).filter(([id]) => !/^(dont)?come\d/.test(id));
        try {
          room.setBets(p.token, Object.fromEntries(wish.filter(() => Math.random() < 0.2)));
        } catch {
          // Not allowed with what's down: fine.
        }
      }
      for (const p of room.players.values()) if (p.npc) npcsSeen.add(p.token);
      let who = shooter();
      if (!who) {
        room.setBets('t-ana', room.point === null ? { pass: 5 } : {});
        who = shooter() ?? 't-ana';
      }
      const holder = room.players.get(who)!;
      assert.ok(holder.seat !== null, 'the shooter is seated');
      if (holder.npc) {
        npcThrows++;
        for (const p of people) room.setReady(p.token, true);
        mock.timers.tick(1);
      } else {
        if (room.point === null && !holder.bets.pass && !holder.bets.dont) room.setBets(who, { pass: 5 });
        mock.timers.tick(TIMING.rollWakes);
        room.roll(who);
      }
      assert.equal(room.phase, 'throwing', `throw ${i}`);
      assert.ok(room.players.has(shooter()!), 'the shooter stays while the dice are out');
      mock.timers.tick(TIMING.throw);
      mock.timers.tick(TIMING.result);
      for (const p of people) {
        assert.equal(holdings(p.wallet), start.get(p.token)! + (p.wallet.games?.craps?.net ?? 0), `${p.name} after throw ${i}`);
        assert.equal(p.wallet.onTables ?? 0, room.chipsHeld(p.token));
      }
      for (const p of room.players.values()) {
        if (!p.npc) continue;
        assert.ok(p.wallet.bankroll >= 0, `${p.name}'s bankroll`);
        assert.ok(Object.values(p.bets).every((v) => Number.isInteger(v) && v > 0));
      }
    }
    assert.equal(room.npcRefused, 0, 'no NPC bet was refused');
    assert.ok(npcThrows > 50, `NPCs shot ${npcThrows} times`);
    const seatedNow = [...room.players.values()].filter((p) => p.npc).length;
    assert.ok(npcsSeen.size > seatedNow, 'NPCs came and went');
  });

  test('the last person leaving takes every NPC with them, bets and all', () => {
    mock.method(Math, 'random', () => 0.1);
    const { room, sit } = setup({ npcs: true });
    sit('t-ana', 'Ana');
    assert.ok([...room.players.values()].some((p) => p.npc));
    room.leave('t-ana');
    assert.ok(![...room.players.values()].some((p) => p.npc));
    assert.equal(room.view().shooter, null);
  });
});
