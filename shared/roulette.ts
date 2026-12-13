import type { TableCommon } from './types.ts';

/**
 * Roulette (docs/casino-plan.md, part 4): a single-zero wheel, the 157 places a chip can go on the
 * layout, and what each pays. Shared so the browser draws exactly the spots the server accepts.
 */

/** Pockets on a European wheel: 0 to 36. */
export const POCKETS = 37;

/** The pockets in order round the wheel, clockwise from zero. */
export const WHEEL: readonly number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35,
  3, 26,
];

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type Colour = 'red' | 'black' | 'green';

export const colourOf = (n: number): Colour => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

export type SpotKind =
  | 'straight'
  | 'split'
  | 'street'
  | 'trio'
  | 'corner'
  | 'first-four'
  | 'line'
  | 'dozen'
  | 'column'
  | 'even-money';

/** Somewhere a chip can go, the numbers it backs, and what it pays to one. */
export interface Spot {
  id: string;
  kind: SpotKind;
  numbers: readonly number[];
  pays: number;
  /** How it reads: "17", "Split 14 and 17", "Red". */
  label: string;
}

/**
 * Every spot on the layout, by id. The grid runs in twelve rows of three: 1-2-3 is the first row,
 * 34-35-36 the last, and a number's column is 1 (1, 4, 7…), 2 (2, 5, 8…) or 3 (3, 6, 9…).
 */
export const SPOTS: ReadonlyMap<string, Spot> = (() => {
  const spots = new Map<string, Spot>();
  const add = (id: string, kind: SpotKind, numbers: number[], label: string) => {
    // Every bet is fair but for the zero: k numbers out of 36 pay 36/k back, stake included.
    spots.set(id, { id, kind, numbers, pays: 36 / numbers.length - 1, label });
  };
  const column = (n: number) => ((n - 1) % 3) + 1;

  for (let n = 0; n <= 36; n++) add(`n${n}`, 'straight', [n], String(n));

  for (const n of [1, 2, 3]) add(`s0-${n}`, 'split', [0, n], `Split 0 and ${n}`);
  for (let n = 1; n <= 36; n++) {
    if (column(n) < 3) add(`s${n}-${n + 1}`, 'split', [n, n + 1], `Split ${n} and ${n + 1}`);
    if (n <= 33) add(`s${n}-${n + 3}`, 'split', [n, n + 3], `Split ${n} and ${n + 3}`);
  }

  for (let n = 1; n <= 34; n += 3) add(`st${n}`, 'street', [n, n + 1, n + 2], `Street ${n} to ${n + 2}`);
  add('t0-1-2', 'trio', [0, 1, 2], 'Trio 0, 1 and 2');
  add('t0-2-3', 'trio', [0, 2, 3], 'Trio 0, 2 and 3');

  for (let n = 1; n <= 32; n++) {
    if (column(n) < 3) add(`c${n}-${n + 4}`, 'corner', [n, n + 1, n + 3, n + 4], `Corner ${n}, ${n + 1}, ${n + 3} and ${n + 4}`);
  }
  add('f', 'first-four', [0, 1, 2, 3], 'First four');

  for (let n = 1; n <= 31; n += 3) add(`l${n}`, 'line', [n, n + 1, n + 2, n + 3, n + 4, n + 5], `Six line ${n} to ${n + 5}`);

  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  for (const d of [1, 2, 3]) add(`d${d}`, 'dozen', range(d * 12 - 11, d * 12), `${d * 12 - 11} to ${d * 12}`);
  for (const c of [1, 2, 3]) add(`col${c}`, 'column', range(1, 36).filter((n) => column(n) === c), `Column ${c}`);

  const all = range(1, 36);
  add('red', 'even-money', all.filter((n) => colourOf(n) === 'red'), 'Red');
  add('black', 'even-money', all.filter((n) => colourOf(n) === 'black'), 'Black');
  add('odd', 'even-money', all.filter((n) => n % 2 === 1), 'Odd');
  add('even', 'even-money', all.filter((n) => n % 2 === 0), 'Even');
  add('low', 'even-money', range(1, 18), '1 to 18');
  add('high', 'even-money', range(19, 36), '19 to 36');
  return spots;
})();

export const isSpotId = (id: unknown): id is string => typeof id === 'string' && SPOTS.has(id);

/** Chips on the layout: dollars by spot id. */
export type Bets = Record<string, number>;

/** The limits on what one person can have on the layout in a spin. */
export const LIMITS = { minSpot: 1, maxSpin: 5_000 } as const;

export const betTotal = (bets: Bets) => Object.values(bets).reduce((sum, v) => sum + v, 0);

/** Each winning spot of `bets` when the ball lands in `result`, and what it brings back, stake included. */
export function payout(bets: Bets, result: number): { back: number; wins: { spot: string; back: number }[] } {
  const wins: { spot: string; back: number }[] = [];
  let back = 0;
  for (const [id, stake] of Object.entries(bets)) {
    const spot = SPOTS.get(id);
    if (!spot || !spot.numbers.includes(result)) continue;
    const returned = stake * (spot.pays + 1);
    wins.push({ spot: id, back: returned });
    back += returned;
  }
  return { back, wins };
}

/**
 * Why a set of bets can't go on the layout, or null if it can: every spot real, every amount a
 * whole number of dollars at least the minimum, and the total within the spin's limit and `funds`.
 */
export function betsProblem(bets: unknown, funds: number): string | null {
  if (!bets || typeof bets !== 'object' || Array.isArray(bets)) return "Those bets don't make sense.";
  let total = 0;
  for (const [id, amount] of Object.entries(bets)) {
    if (!isSpotId(id)) return "That isn't a place on the layout.";
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < LIMITS.minSpot) return 'Bets are whole dollars.';
    total += amount;
  }
  if (total > LIMITS.maxSpin) return `The most you can have on one spin is $${LIMITS.maxSpin.toLocaleString('en-US')}.`;
  if (total > funds) return "You don't have that much in your bankroll.";
  return null;
}

/** Bets times `factor`, for Double. */
export function scaleBets(bets: Bets, factor: number): Bets {
  return Object.fromEntries(Object.entries(bets).map(([id, v]) => [id, v * factor]));
}

// ─── What the browser is shown ─────────────────────────────────────────────

/**
 * Betting: chips going down. Spinning: no more bets, the ball is rolling, and where it'll land is
 * kept from everyone. Landed: the number is out and winnings are paid.
 */
export type RoulettePhase = 'betting' | 'spinning' | 'landed';

export interface RoulettePlayerView {
  id: string;
  name: string;
  emoji: string | null;
  npc: boolean;
  /** Their seat, which also picks their chip colour. */
  seat: number;
  connected: boolean;
  /** Their bankroll. */
  bank: number;
  /** Their chips on the layout: being placed while betting, riding the wheel after. */
  bets: Bets;
  /** Pressed Spin (or "Same bets"), and in for the next spin. */
  ready: boolean;
  /** Going again with the same bets once this spin lands. */
  sameBets: boolean;
  /** What they had down on the last spin they played, for Repeat and Double. */
  lastBets: Bets | null;
  /** Their result on the spin just landed (or the last one they played), until they bet again. */
  lastNet: number | null;
  /** The spots that won for them this spin, with what each brought back. */
  wins: { spot: string; back: number }[];
}

export interface RouletteView extends TableCommon {
  game: 'roulette';
  phase: RoulettePhase;
  spin: number;
  players: RoulettePlayerView[];
  /** The number the ball landed in: only once it has, never while it's still rolling. */
  result: number | null;
  /** Recent results, newest first. */
  recent: number[];
  seats: number;
  limits: typeof LIMITS;
}

/** A move at a roulette table, as the client sends it. */
export type RouletteMove =
  /** Your chips on the layout, all of them: replaces what you had down. */
  | { kind: 'bets'; bets: Bets }
  /** In (or out) for the next spin with what you have down. */
  | { kind: 'ready'; ready: boolean }
  /** You're ready: don't wait out the countdown. */
  | { kind: 'now' }
  /** While a spin lands: go again with the same bets. */
  | { kind: 'same'; on: boolean };
