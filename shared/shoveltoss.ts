import type { TableCommon } from './types.ts';

/**
 * Shoveltoss (docs/shoveltoss-plan.md): a shovel tossed over a pit of dirt lands out of the pit,
 * in it, or stuck blade first in the dirt, now and then dead upright. A stick is in the pit, so
 * it counts as in. Shared so the browser shows exactly the bets and payouts the server uses.
 */

/** How a toss lands. A stick and a perfect stick are both in the pit. */
export type Landing = 'out' | 'in' | 'stick' | 'perfect';

/**
 * The toss is drawn from this many equally likely results (6.2): 45% out, 55% in, and 1 in 25 a
 * stick (1 in 200 a perfect one).
 */
export const RESULTS = 200;

/** How many of the RESULTS land each way, in the order they're counted off. */
export const LANDINGS: readonly { landing: Landing; results: number }[] = [
  { landing: 'out', results: 90 },
  { landing: 'in', results: 102 },
  { landing: 'stick', results: 7 },
  { landing: 'perfect', results: 1 },
];

/** How result `n` (0 to RESULTS - 1) lands. */
export function landingOf(n: number): Landing {
  let left = n;
  for (const l of LANDINGS) {
    if (left < l.results) return l.landing;
    left -= l.results;
  }
  throw new RangeError(`No toss result ${n}`);
}

export type BetId = 'in' | 'out' | 'stick' | 'perfect';

/** A bet on the layout: what it wins on, what it pays (`win` for every `per` staked), and its limits. */
export interface ShovelBet {
  id: BetId;
  label: string;
  /** What it wins on, as the layout says it. */
  wins: string;
  landings: readonly Landing[];
  win: number;
  per: number;
  /** Bets go in steps of this many dollars, so every payout is whole dollars. */
  step: number;
  min: number;
  max: number;
}

export const BETS: readonly ShovelBet[] = [
  { id: 'in', label: 'In', wins: 'In the pit, stuck or not', landings: ['in', 'stick', 'perfect'], win: 4, per: 5, step: 5, min: 25, max: 1_000 },
  { id: 'out', label: 'Out', wins: 'Out of the pit', landings: ['out'], win: 6, per: 5, step: 5, min: 25, max: 1_000 },
  { id: 'stick', label: 'Stick', wins: 'Blade in the dirt', landings: ['stick', 'perfect'], win: 23, per: 1, step: 1, min: 25, max: 100 },
  { id: 'perfect', label: 'Perfect stick', wins: 'Stuck dead upright', landings: ['perfect'], win: 191, per: 1, step: 1, min: 25, max: 100 },
];

/** The least you can bet on anything: a bankroll under it can't play here. */
export const MIN_BET = Math.min(...BETS.map((b) => b.min));

export const BET_IDS = BETS.map((b) => b.id);

export const betOf = (id: string) => BETS.find((b) => b.id === id);

/** "4 to 5", "23 to 1". */
export const paysLabel = (b: ShovelBet) => `${b.win} to ${b.per}`;

/** Chips on the layout: dollars by bet id. */
export type Bets = Partial<Record<BetId, number>>;

/** How long the shovel is in the air, in milliseconds. */
export const TOSS_MS = 2_000;

/** The most one person can have on one toss. */
export const LIMITS = { maxToss: 5_000 } as const;

export const betTotal = (bets: Bets) => Object.values(bets).reduce<number>((sum, v) => sum + (v ?? 0), 0);

/** Each winning bet of `bets` on `landing`, and what it brings back, stake included. */
export function payout(bets: Bets, landing: Landing): { back: number; wins: { bet: BetId; back: number }[] } {
  const wins: { bet: BetId; back: number }[] = [];
  let back = 0;
  for (const b of BETS) {
    const stake = bets[b.id] ?? 0;
    if (!stake || !b.landings.includes(landing)) continue;
    const returned = stake + (stake / b.per) * b.win;
    wins.push({ bet: b.id, back: returned });
    back += returned;
  }
  return { back, wins };
}

/**
 * Why a set of bets can't go on the layout, or null if it can: every bet real, in its steps and
 * within its limits, and the total within the toss's limit and `funds`.
 */
export function betsProblem(bets: unknown, funds: number): string | null {
  if (!bets || typeof bets !== 'object' || Array.isArray(bets)) return "Those bets don't make sense.";
  let total = 0;
  for (const [id, amount] of Object.entries(bets)) {
    const b = betOf(id);
    if (!b) return "That isn't a bet on this layout.";
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) return 'Bets are whole dollars.';
    if (amount % b.step) return `${b.label} goes in $${b.step}s, so it pays whole dollars.`;
    if (amount < b.min) return `${b.label} is at least $${b.min}.`;
    if (amount > b.max) return `${b.label} is at most $${b.max.toLocaleString('en-US')}.`;
    total += amount;
  }
  if (total > LIMITS.maxToss) return `The most you can have on one toss is $${LIMITS.maxToss.toLocaleString('en-US')}.`;
  if (total > funds) return "You don't have that much in your bankroll.";
  return null;
}

/** Bets times `factor`, for ×2. */
export function scaleBets(bets: Bets, factor: number): Bets {
  return Object.fromEntries(Object.entries(bets).map(([id, v]) => [id, (v ?? 0) * factor]));
}

/**
 * `bets` with `chip` dollars more on `id`, rounded up to the bet's step and its least (a $1 chip
 * on an empty spot makes it $25) and capped at its most. The same bets if nothing more fits.
 */
export function addChip(bets: Bets, id: BetId, chip: number): Bets {
  const b = betOf(id)!;
  const now = bets[id] ?? 0;
  const next = Math.min(b.max, Math.max(b.min, Math.ceil((now + chip) / b.step) * b.step));
  return next === now ? bets : { ...bets, [id]: next };
}

/** How a landing reads. */
export const LANDING_NAMES: Record<Landing, string> = { out: 'Out', in: 'In', stick: 'Stick', perfect: 'Perfect stick' };

// ─── What the browser is shown ─────────────────────────────────────────────

/**
 * Betting: chips going down. Tossing: no more bets, the shovel is in the air, and how it'll land
 * is kept from everyone. Landed: it's down and winnings are paid.
 */
export type ShovelPhase = 'betting' | 'tossing' | 'landed';

export interface ShovelPlayerView {
  id: string;
  name: string;
  emoji: string | null;
  npc: boolean;
  /** Their seat, which also picks their chip colour. */
  seat: number;
  connected: boolean;
  bank: number;
  /** Their chips on the layout: being placed while betting, riding the toss after. */
  bets: Bets;
  /** Pressed Toss, and in for the next one. */
  ready: boolean;
  /** What they had down on the last toss they played, for Repeat. */
  lastBets: Bets | null;
  /** Their result on the toss just landed (or the last one they played), until they bet again. */
  lastNet: number | null;
  /** The bets that won for them this toss, with what each brought back. */
  wins: { bet: BetId; back: number }[];
}

export interface ShoveltossView extends TableCommon {
  game: 'shoveltoss';
  phase: ShovelPhase;
  toss: number;
  players: ShovelPlayerView[];
  /** How the shovel landed: only once it has, never while it's in the air. */
  landing: Landing | null;
  /** Recent landings, newest first. */
  recent: Landing[];
  seats: number;
}

/** A move at a Shoveltoss table, as the client sends it. */
export type ShovelMove =
  /** Your chips on the layout, all of them: replaces what you had down. */
  | { kind: 'bets'; bets: Bets }
  /** In (or out) for the next toss with what you have down. */
  | { kind: 'ready'; ready: boolean }
  /** You're ready: don't wait out the countdown. */
  | { kind: 'now' };
