import type { TableCommon } from './types.ts';

/**
 * Craps (docs/craps-plan.md, part 5): every bet on the table, what each pays and in what steps, what
 * a bet can and can't do once it's down, and how one throw of the dice settles them. Shared so the
 * browser explains a throw with exactly the rules the server pays by.
 */

/** The numbers a point (or a Come bet, Place bet or Hardway) can be on. */
export const POINTS = [4, 5, 6, 8, 9, 10] as const;
export type Point = (typeof POINTS)[number];
export const isPoint = (n: unknown): n is Point => POINTS.includes(n as Point);

export type Dice = readonly [number, number];

/** A payout as a fraction, winnings to stake: [7, 6] pays $7 for every $6. */
type Pays = readonly [number, number];

/** Taking odds behind Pass or Come: the true odds of the number before a 7. */
const TAKE: Record<Point, Pays> = { 4: [2, 1], 5: [3, 2], 6: [6, 5], 8: [6, 5], 9: [3, 2], 10: [2, 1] };
/** Laying odds behind Don't Pass or Don't Come: a 7 before the number, at true odds. */
const LAY: Record<Point, Pays> = { 4: [1, 2], 5: [2, 3], 6: [5, 6], 8: [5, 6], 9: [2, 3], 10: [1, 2] };
const PLACE: Record<Point, Pays> = { 4: [9, 5], 5: [7, 5], 6: [7, 6], 8: [7, 6], 9: [7, 5], 10: [9, 5] };
const HARD = { 4: [7, 1], 6: [9, 1], 8: [9, 1], 10: [7, 1] } as const satisfies Record<number, Pays>;
export const HARDWAYS = [4, 6, 8, 10] as const;

/** 3-4-5x: odds taken are at most this many times the bet they sit behind. */
const ODDS_TIMES: Record<Point, number> = { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 };
/** Laid odds are at most six times the bet, so a win pays at most what full odds taken would. */
const LAY_TIMES = 6;

/**
 * The one-roll bets in the proposition box, by id: what each pays on the totals it wins on, and
 * the steps it goes in. The Horn is one bet split four ways across 2, 3, 11 and 12: the quarter on
 * the number thrown is paid (30 to 1 on 2 or 12, 15 to 1 on 3 or 11) and the other three lose, so on
 * the whole bet a 2 or 12 nets 27 to 4 and a 3 or 11 nets 3 to 1; it goes in $4s. C and E is split
 * half on any craps and half on 11: craps nets 3 to 1 on the whole bet, 11 nets 7 to 1; it goes in $2s.
 */
const PROPS: Record<string, { label: string; wins: Partial<Record<number, Pays>>; step: number }> = {
  any7: { label: 'Any 7', wins: { 7: [4, 1] }, step: 1 },
  anycraps: { label: 'Any craps', wins: { 2: [7, 1], 3: [7, 1], 12: [7, 1] }, step: 1 },
  aces: { label: 'Aces', wins: { 2: [30, 1] }, step: 1 },
  acedeuce: { label: 'Ace-deuce', wins: { 3: [15, 1] }, step: 1 },
  yo: { label: 'Yo', wins: { 11: [15, 1] }, step: 1 },
  twelve: { label: 'Twelve', wins: { 12: [30, 1] }, step: 1 },
  horn: { label: 'Horn', wins: { 2: [27, 4], 3: [3, 1], 11: [3, 1], 12: [27, 4] }, step: 4 },
  ce: { label: 'C and E', wins: { 2: [3, 1], 3: [3, 1], 11: [7, 1], 12: [3, 1] }, step: 2 },
};
export const PROP_IDS = Object.keys(PROPS);

export const LIMITS = {
  /** Pass, Don't Pass, Come, Don't Come, Place and the Field. */
  main: { min: 5, max: 1_000 },
  /** Hardways and the one-roll bets. */
  prop: { min: 1, max: 100 },
} as const;

export type BetKind =
  | 'pass'
  | 'dont'
  /** A Come or Don't Come bet waiting for its first throw. */
  | 'come'
  | 'dontcome'
  /** A Come or Don't Come bet that has moved onto its number. */
  | 'come-on'
  | 'dontcome-on'
  /** Odds taken behind Pass or a Come bet. */
  | 'odds'
  /** Odds laid behind Don't Pass or a Don't Come bet. */
  | 'lay'
  | 'place'
  | 'field'
  | 'hard'
  | 'prop';

/** Somewhere a chip can go. */
export interface BetSpot {
  id: string;
  kind: BetKind;
  /** The number it's on: a Come bet's, a Place bet's, a Hardway's. Odds behind Pass take the point's. */
  number: Point | null;
  /** The bet that odds sit behind ("pass", "come6"). */
  behind: string | null;
  label: string;
  /** Bets go in whole multiples of this, so every win pays whole dollars (5.1). */
  step: number;
  /** The least and most it can hold; odds' most depends on the bet behind them (maxOdds). */
  min: number;
  max: number;
  /** A winning bet stays down for the next throw, and only its winnings come back. */
  staysUp: boolean;
}

/**
 * Every spot on the table, by id: `pass`, `dont`, `come`, `dontcome`, `come6` and `dontcome6` (a
 * Come or Don't Come bet on its number), `odds-pass`, `odds-dont`, `odds-come6`, `odds-dontcome6`,
 * `place6`, `field`, `hard6`, and the props (`any7`, `yo` and the rest).
 */
export const BETS: ReadonlyMap<string, BetSpot> = (() => {
  const m = new Map<string, BetSpot>();
  const { main, prop } = LIMITS;
  const add = (b: Omit<BetSpot, 'min' | 'max' | 'step' | 'number' | 'behind' | 'staysUp'> & Partial<BetSpot>) =>
    m.set(b.id, { number: null, behind: null, step: 1, staysUp: false, min: main.min, max: main.max, ...b });

  add({ id: 'pass', kind: 'pass', label: 'Pass Line', staysUp: true });
  add({ id: 'dont', kind: 'dont', label: "Don't Pass", staysUp: true });
  add({ id: 'come', kind: 'come', label: 'Come' });
  add({ id: 'dontcome', kind: 'dontcome', label: "Don't Come" });
  // Odds behind Pass and Don't Pass go in the point's steps, checked against the point when placed.
  add({ id: 'odds-pass', kind: 'odds', behind: 'pass', label: 'Odds on the Pass Line', min: 1 });
  add({ id: 'odds-dont', kind: 'lay', behind: 'dont', label: "Odds laid on Don't Pass", min: 1 });
  for (const n of POINTS) {
    add({ id: `come${n}`, kind: 'come-on', number: n, label: `Come on ${n}` });
    add({ id: `dontcome${n}`, kind: 'dontcome-on', number: n, label: `Don't Come on ${n}` });
    add({ id: `odds-come${n}`, kind: 'odds', number: n, behind: `come${n}`, label: `Odds on Come ${n}`, step: TAKE[n][1], min: TAKE[n][1] });
    add({ id: `odds-dontcome${n}`, kind: 'lay', number: n, behind: `dontcome${n}`, label: `Odds laid on Don't Come ${n}`, step: LAY[n][1], min: LAY[n][1] });
    const step = PLACE[n][1];
    add({ id: `place${n}`, kind: 'place', number: n, label: `Place ${n}`, step, min: step, max: Math.floor(main.max / step) * step, staysUp: true });
  }
  add({ id: 'field', kind: 'field', label: 'Field', staysUp: true });
  for (const n of HARDWAYS) add({ id: `hard${n}`, kind: 'hard', number: n, label: `Hard ${n}`, min: prop.min, max: prop.max, staysUp: true });
  for (const id of PROP_IDS) {
    const step = PROPS[id].step;
    add({ id, kind: 'prop', label: PROPS[id].label, step, min: Math.max(prop.min, step), max: Math.floor(prop.max / step) * step, staysUp: true });
  }
  return m;
})();

export const isBetId = (id: unknown): id is string => typeof id === 'string' && BETS.has(id);

/** Chips on the table: dollars by bet id. */
export type Bets = Record<string, number>;

export const betTotal = (bets: Bets) => Object.values(bets).reduce((sum, v) => sum + v, 0);

/** What a bet pays, to one, as it reads on the felt: "7 to 6". Odds and the Field depend on the number. */
export function paysLabel(id: string, point: Point | null = null): string {
  const b = BETS.get(id)!;
  const n = b.number ?? point;
  const frac = ([w, s]: Pays) => `${w} to ${s}`;
  switch (b.kind) {
    case 'odds':
      return n ? frac(TAKE[n]) : 'True odds';
    case 'lay':
      return n ? frac(LAY[n]) : 'True odds';
    case 'place':
      return frac(PLACE[b.number!]);
    case 'hard':
      return frac(HARD[b.number as keyof typeof HARD]);
    case 'field':
      return '1 to 1, 2 pays double, 12 triple';
    case 'prop': {
      // One payout ("15 to 1"), or each one with the totals it's paid on.
      const groups = new Map<string, number[]>();
      for (const [total, w] of Object.entries(PROPS[id].wins)) {
        const key = frac(w!);
        groups.set(key, [...(groups.get(key) ?? []), Number(total)]);
      }
      if (groups.size === 1) return [...groups.keys()][0];
      const list = (ns: number[]) => (ns.length === 1 ? String(ns[0]) : `${ns.slice(0, -1).join(', ')} or ${ns[ns.length - 1]}`);
      return [...groups].map(([pays, ns]) => `${pays} on ${list(ns)}`).join(', ');
    }
    default:
      return '1 to 1';
  }
}

/** The house edge of each bet, as a share of what's bet, worked out exactly in test/craps.test.ts. */
export const EDGES: Record<string, number> = {
  pass: 7 / 495,
  dont: 3 / 220,
  come: 7 / 495,
  dontcome: 3 / 220,
  odds: 0,
  lay: 0,
  place6: 1 / 66,
  place8: 1 / 66,
  place5: 1 / 25,
  place9: 1 / 25,
  place4: 1 / 15,
  place10: 1 / 15,
  field: 1 / 36,
  hard6: 1 / 11,
  hard8: 1 / 11,
  hard4: 1 / 9,
  hard10: 1 / 9,
  any7: 1 / 6,
  anycraps: 1 / 9,
  aces: 5 / 36,
  twelve: 5 / 36,
  acedeuce: 1 / 9,
  yo: 1 / 9,
  horn: 1 / 8,
  ce: 1 / 9,
};

/** A bet's house edge, by its id: Come bets on a number count as Come, odds as odds. */
export function edgeOf(id: string): number {
  const b = BETS.get(id)!;
  if (b.kind === 'odds' || b.kind === 'lay') return 0;
  if (b.kind === 'come-on') return EDGES.come;
  if (b.kind === 'dontcome-on') return EDGES.dontcome;
  return EDGES[id];
}

/** The number odds work on: their Come bet's, or the point behind the line. */
const oddsNumber = (b: BetSpot, point: Point | null): Point | null => b.number ?? point;

/** The steps odds go in on their number: whatever pays whole dollars. */
export function oddsStep(id: string, point: Point | null): number {
  const b = BETS.get(id)!;
  const n = oddsNumber(b, point);
  if (!n) return b.step;
  return (b.kind === 'odds' ? TAKE : LAY)[n][1];
}

/** The most odds `id` can hold, behind the bet in `bets`: 3-4-5x taken, 6x laid. 0 if there's nothing to back. */
export function maxOdds(bets: Bets, id: string, point: Point | null): number {
  const b = BETS.get(id);
  if (!b || (b.kind !== 'odds' && b.kind !== 'lay')) return 0;
  const n = oddsNumber(b, point);
  const flat = bets[b.behind!] ?? 0;
  if (!n || flat <= 0) return 0;
  return flat * (b.kind === 'odds' ? ODDS_TIMES[n] : LAY_TIMES);
}

/**
 * What tapping a chip of `chip` dollars onto `id` makes it: the next amount that suits its steps
 * and limits (a $5 chip on Place 6 makes it $6, odds stop at their most), or null if it can't grow.
 * The dock uses this, so a tap never asks for a bet the table would refuse for its size.
 */
export function addChip(bets: Bets, id: string, chip: number, point: Point | null): number | null {
  const b = BETS.get(id);
  if (!b) return null;
  const now = bets[id] ?? 0;
  if (b.kind === 'odds' || b.kind === 'lay') {
    const most = maxOdds(bets, id, point);
    if (!most) return null;
    const step = oddsStep(id, point);
    const next = Math.min(most, Math.max(now + step, Math.round((now + chip) / step) * step));
    return next > now ? next : null;
  }
  let next = Math.max(b.min, Math.round((now + chip) / b.step) * b.step);
  if (next <= now) next = now + b.step;
  next = Math.min(next, b.max);
  return next > now ? next : null;
}

/** Full odds behind every bet of yours that can take them and hasn't got them all: Max odds. */
export function maxOddsChanges(bets: Bets, point: Point | null): Bets {
  const out: Bets = {};
  for (const [id, b] of BETS) {
    if (b.kind !== 'odds' && b.kind !== 'lay') continue;
    const most = maxOdds(bets, id, point);
    if (most > (bets[id] ?? 0)) out[id] = most;
  }
  return out;
}

/** Each bet's house edge as a percentage for the felt: "1.52%". */
export const edgeLabel = (id: string) => `${(edgeOf(id) * 100).toFixed(2).replace(/\.?0+$/, '')}%`;

// ─── What a bet can do once it's down ───────────────────────────────────────

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/** Why `id` can't change from `was` to `now` with the point where it is, or null if it can. */
function changeProblem(id: string, was: number, now: number, point: Point | null): string | null {
  const b = BETS.get(id)!;
  switch (b.kind) {
    case 'pass':
      return point ? 'A Pass Line bet stays until the point is decided.' : null;
    case 'dont':
      return point && now > was ? "Don't Pass goes down before the come-out. Once there's a point, you can only take it down." : null;
    case 'come':
    case 'dontcome':
      return point ? null : `${b.label} bets go down once there's a point. On a come-out, bet the ${b.kind === 'come' ? 'Pass Line' : "Don't Pass"}.`;
    case 'come-on':
      return 'A Come bet on its number stays until it wins or loses.';
    case 'dontcome-on':
      return now > was ? "You can't add to a Don't Come bet on its number, only take it down." : null;
    case 'odds':
    case 'lay':
      return b.behind === 'pass' || b.behind === 'dont' ? (point ? null : 'Odds go behind the line once there is a point.') : null;
    default:
      return null;
  }
}

/** Why `amount` can't sit on `id` (as far as its own limits go), or null if it can. */
function amountProblem(id: string, amount: number, bets: Bets, point: Point | null): string | null {
  const b = BETS.get(id)!;
  if (b.kind === 'odds' || b.kind === 'lay') {
    const most = maxOdds(bets, id, point);
    if (most === 0) return `Put a bet on ${BETS.get(b.behind!)!.label} before its odds.`;
    const step = oddsStep(id, point);
    if (amount % step) return `Odds on ${oddsNumber(b, point)} go in ${money(step)}s, so they pay whole dollars.`;
    if (amount > most) return `The most odds there are ${money(most)}.`;
    return null;
  }
  if (amount < b.min) return `${b.label} is at least ${money(b.min)}.`;
  if (amount > b.max) return `${b.label} is at most ${money(b.max)}.`;
  if (amount % b.step) return `${b.label} goes in ${money(b.step)}s, so it pays whole dollars.`;
  return null;
}

/**
 * Why a player's bets can't go from `was` to `next`, or null if they can: every spot real, every
 * amount whole dollars within its limits and steps, every change one the bet allows with the point
 * where it is (a Pass Line bet with a point can't come down), every odds bet within 3-4-5x (or 6x
 * laid) of what it backs, and what's added covered by `funds`.
 */
export function betsProblem(was: Bets, next: unknown, point: Point | null, funds: number): string | null {
  if (!next || typeof next !== 'object' || Array.isArray(next)) return "Those bets don't make sense.";
  const now = next as Record<string, unknown>;
  for (const [id, amount] of Object.entries(now)) {
    if (!isBetId(id)) return "That isn't a bet on this table.";
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0) return 'Bets are whole dollars.';
  }
  const bets = now as Bets;
  for (const id of new Set([...Object.keys(was), ...Object.keys(bets)])) {
    const before = was[id] ?? 0;
    const after = bets[id] ?? 0;
    if (before === after) continue;
    const problem = changeProblem(id, before, after, point);
    if (problem) return problem;
  }
  for (const [id, amount] of Object.entries(bets)) {
    if (amount === 0) continue;
    const kind = BETS.get(id)!.kind;
    // Odds are checked even when they haven't changed, so cutting a bet can't leave its odds over the limit.
    if (amount === (was[id] ?? 0) && kind !== 'odds' && kind !== 'lay') continue;
    const problem = amountProblem(id, amount, bets, point);
    if (problem) return problem;
  }
  if (betTotal(bets) - betTotal(was) > funds) return "You don't have that much in your bankroll.";
  return null;
}

/** Bets without the zeros. */
export const tidy = (bets: Bets): Bets => Object.fromEntries(Object.entries(bets).filter(([, v]) => v > 0));

/** Whether `id` can come off the table now, with the point where it is. */
export function canTakeDown(id: string, point: Point | null): boolean {
  return changeProblem(id, 1, 0, point) === null;
}

/** The bets that can't come down: a Pass Line bet with a point, and Come bets on their numbers. */
export function contractBets(bets: Bets, point: Point | null): Bets {
  return Object.fromEntries(Object.entries(bets).filter(([id, v]) => v > 0 && !canTakeDown(id, point)));
}

// ─── A throw ────────────────────────────────────────────────────────────────

/**
 * What a throw did to one bet. Win: paid `paid` in winnings. Lose: swept. Push: handed back. Stand:
 * a Don't bet's bar 12, left where it is. Travel: a Come or Don't Come bet moved onto its number.
 */
export interface Outcome {
  bet: string;
  outcome: 'win' | 'lose' | 'push' | 'stand' | 'travel';
  /** The stake it involved. */
  amount: number;
  /** Winnings, on a win. */
  paid?: number;
  /** Where a travelling bet went. */
  to?: string;
}

export interface Judged {
  /** What's left on the table after the throw. */
  left: Bets;
  /** What goes back to the bankroll: winnings, and stakes that come off with them. */
  back: number;
  /** Winnings less stakes lost. */
  net: number;
  /** Every bet the throw did something to. Bets it left alone aren't listed. */
  outcomes: Outcome[];
}

const pay = (stake: number, [w, s]: Pays) => (stake * w) / s;
const CRAPS = [2, 3, 12];

/** Settles every bet in `bets` against one throw, with `point` (null on a come-out) as it was before it. */
export function judge(bets: Bets, point: Point | null, dice: Dice): Judged {
  const t = dice[0] + dice[1];
  const hard = dice[0] === dice[1];
  const comeOut = point === null;
  const left: Bets = {};
  const outcomes: Outcome[] = [];
  let back = 0;
  let net = 0;

  const win = (id: string, stake: number, winnings: number) => {
    net += winnings;
    if (BETS.get(id)!.staysUp) {
      left[id] = stake;
      back += winnings;
    } else back += stake + winnings;
    outcomes.push({ bet: id, outcome: 'win', amount: stake, paid: winnings });
  };
  const lose = (id: string, stake: number) => {
    net -= stake;
    outcomes.push({ bet: id, outcome: 'lose', amount: stake });
  };
  const push = (id: string, stake: number) => {
    back += stake;
    outcomes.push({ bet: id, outcome: 'push', amount: stake });
  };
  const keep = (id: string, stake: number) => {
    left[id] = stake;
  };
  /** A line-style bet on `n`: wins on `n`, loses on 7 (or the reverse, for the don't side). */
  const onNumber = (id: string, stake: number, n: number, winOnNumber: boolean, winnings: number) => {
    if (t === n) (winOnNumber ? win(id, stake, winnings) : lose(id, stake));
    else if (t === 7) (winOnNumber ? lose(id, stake) : win(id, stake, winnings));
    else keep(id, stake);
  };

  for (const [id, stake] of Object.entries(bets)) {
    if (stake <= 0) continue;
    const b = BETS.get(id);
    if (!b) continue;
    switch (b.kind) {
      case 'pass':
      case 'come':
        if (b.kind === 'pass' ? comeOut : true) {
          // A come-out for the line, or a Come bet's first throw.
          if (t === 7 || t === 11) win(id, stake, stake);
          else if (CRAPS.includes(t)) lose(id, stake);
          else if (b.kind === 'pass') keep(id, stake);
          else {
            left[`come${t}`] = stake;
            outcomes.push({ bet: id, outcome: 'travel', amount: stake, to: `come${t}` });
          }
        } else onNumber(id, stake, point!, true, stake);
        break;
      case 'dont':
      case 'dontcome':
        if (b.kind === 'dont' ? comeOut : true) {
          if (t === 2 || t === 3) win(id, stake, stake);
          else if (t === 12) {
            keep(id, stake);
            outcomes.push({ bet: id, outcome: 'stand', amount: stake });
          } else if (t === 7 || t === 11) lose(id, stake);
          else if (b.kind === 'dont') keep(id, stake);
          else {
            left[`dontcome${t}`] = stake;
            outcomes.push({ bet: id, outcome: 'travel', amount: stake, to: `dontcome${t}` });
          }
        } else onNumber(id, stake, point!, false, stake);
        break;
      case 'come-on':
        onNumber(id, stake, b.number!, true, stake);
        break;
      case 'dontcome-on':
        onNumber(id, stake, b.number!, false, stake);
        break;
      case 'odds':
      case 'lay': {
        const n = oddsNumber(b, point);
        // Odds behind the line with no point can't exist; anything odd comes back.
        if (!n) push(id, stake);
        // Odds on a Come bet are off on a come-out: whatever the throw decides, they come back.
        else if (b.kind === 'odds' && b.behind !== 'pass' && comeOut && (t === n || t === 7)) push(id, stake);
        else onNumber(id, stake, n, b.kind === 'odds', pay(stake, (b.kind === 'odds' ? TAKE : LAY)[n]));
        break;
      }
      case 'place':
        // Off on a come-out.
        if (comeOut) keep(id, stake);
        else onNumber(id, stake, b.number!, true, pay(stake, PLACE[b.number!]));
        break;
      case 'hard': {
        const n = b.number!;
        if (comeOut) keep(id, stake);
        else if (t === n && hard) win(id, stake, pay(stake, HARD[n as keyof typeof HARD]));
        else if (t === n || t === 7) lose(id, stake);
        else keep(id, stake);
        break;
      }
      case 'field':
        if ([3, 4, 9, 10, 11].includes(t)) win(id, stake, stake);
        else if (t === 2) win(id, stake, stake * 2);
        else if (t === 12) win(id, stake, stake * 3);
        else lose(id, stake);
        break;
      case 'prop': {
        const pays = PROPS[id].wins[t];
        if (pays) win(id, stake, pay(stake, pays));
        else lose(id, stake);
        break;
      }
    }
  }
  return { left, back, net, outcomes };
}

/** The point after a throw of `total`: set on a come-out, cleared when it's made or the shooter sevens out. */
export function nextPoint(point: Point | null, total: number): Point | null {
  if (point === null) return isPoint(total) ? total : null;
  return total === point || total === 7 ? null : point;
}

const SAY: Record<number, string> = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Eleven', 12: 'Twelve' };

/** The stickman's call for a throw: "Six, the hard way. The point is six." */
export function stickmanCall(point: Point | null, dice: Dice): string {
  const t = dice[0] + dice[1];
  const name = SAY[t];
  const way = isPoint(t) && HARDWAYS.includes(t as (typeof HARDWAYS)[number]) ? (dice[0] === dice[1] ? ', the hard way' : ', easy') : '';
  if (point === null) {
    if (t === 7 || t === 11) return `${t === 11 ? 'Yo, eleven' : 'Seven'}, a winner on the come-out.`;
    if (t === 2) return 'Craps, aces. The line loses.';
    if (t === 3) return 'Craps, three. The line loses.';
    if (t === 12) return "Craps, twelve. Don't Pass stands.";
    return `${name}${way}. The point is ${name.toLowerCase()}.`;
  }
  if (t === 7) return 'Seven out. The line loses.';
  if (t === point) return `${name}${way}. Winner, the point is made!`;
  if (t === 11) return 'Yo, eleven.';
  if (t === 2) return 'Aces.';
  if (t === 3) return 'Ace-deuce.';
  return `${name}${way}.`;
}

// ─── What the browser is shown ─────────────────────────────────────────────

/**
 * Betting: the shooter has the dice and chips go down. Throwing: dice out, no more bets, and how
 * they'll land is kept from everyone. Result: the dice have landed and the felt is settled.
 */
export type CrapsPhase = 'betting' | 'throwing' | 'result';

/** One throw, for the strip of recent throws. */
export interface Throw {
  dice: Dice;
  /** The point it was thrown against (null on a come-out). */
  point: Point | null;
}

export interface CrapsPlayerView {
  id: string;
  name: string;
  emoji: string | null;
  npc: boolean;
  /** Their seat, which also picks their chip colour. */
  seat: number;
  connected: boolean;
  /** Their bankroll, apart from what's on the table. */
  bank: number;
  /** Their chips on the table, by bet. */
  bets: Bets;
  /** Taking their turn with the dice when it comes. */
  shoots: boolean;
  /** Done betting for this throw (people only; it hurries an NPC shooter). */
  ready: boolean;
  /** What the last throw did to their bets (until the next one). */
  outcomes: Outcome[];
  /** Their result on the last throw. */
  lastNet: number | null;
  /** Their result so far this shooter's hand. */
  handNet: number;
}

export interface CrapsView extends TableCommon {
  game: 'craps';
  phase: CrapsPhase;
  /** The point, or null on a come-out. */
  point: Point | null;
  /** The player id holding the dice, or null if nobody can shoot. */
  shooter: string | null;
  /** When the shooter may throw (ms since the epoch): a short pause so everyone can bet. */
  rollFrom: number | null;
  /** The last throw's dice: only once they've landed, never while they're tumbling. */
  dice: Dice | null;
  /** The stickman's call for the last throw. */
  call: string | null;
  /** Throws in the current shooter's hand. */
  handThrows: number;
  /** Every throw at this table. */
  throws: number;
  /** Recent throws, newest first. */
  recent: Throw[];
  /** The longest hand thrown at this table. */
  longest: { name: string; throws: number } | null;
  players: CrapsPlayerView[];
  seats: number;
  limits: typeof LIMITS;
}

/** A move at a craps table, as the client sends it. */
export type CrapsMove =
  /** Some of your bets, each set to the amount given (0 takes it down); the rest stay as they are. */
  | { kind: 'bets'; bets: Bets }
  /** Take down everything that can come down. */
  | { kind: 'clear' }
  /** The shooter throws. */
  | { kind: 'roll' }
  /** Done betting for this throw, or not: an NPC shooter throws once every person here is. */
  | { kind: 'ready'; ready: boolean }
  /** Take your turn with the dice when it comes, or let them pass you by. */
  | { kind: 'shoot'; on: boolean };
