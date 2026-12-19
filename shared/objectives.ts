import type { GameKind } from './types.ts';

/**
 * Daily objectives (docs/objectives-plan.md): three a day, the same for everyone, an easy, a
 * medium and a hard one, each from a different game. Here: every objective, and which three a
 * given date has, so the server and the screens agree. Counting and paying are in
 * server/objectives.ts.
 */

export type Tier = 'easy' | 'medium' | 'hard';
export const TIERS: readonly Tier[] = ['easy', 'medium', 'hard'];

/** What each pays when it's done. */
export const REWARDS: Record<Tier, number> = { easy: 25, medium: 100, hard: 250 };

/** The games objectives come from, one objective in each tier for each. */
export const OBJECTIVE_GAMES = ['blackjack', 'holdem', 'roulette', 'baccarat', 'craps', 'shoveltoss', 'slots'] as const satisfies readonly GameKind[];
export type ObjectiveGame = (typeof OBJECTIVE_GAMES)[number];

/**
 * Something a game reports as a round settles, for one player with money in it. Each counts once
 * per time it happens: a hand of blackjack, a won pot, a Stick bet won.
 */
export type Happening =
  | 'blackjack.hand'
  | 'blackjack.natural'
  | 'blackjack.win'
  | 'blackjack.loss'
  | 'holdem.hand'
  | 'holdem.pot'
  | 'holdem.flushPot'
  | 'roulette.spin'
  | 'roulette.ahead'
  | 'roulette.straight'
  | 'baccarat.hand'
  | 'baccarat.banker'
  | 'baccarat.tie'
  | 'craps.hand'
  | 'craps.passPoint'
  | 'craps.hardway'
  | 'shoveltoss.toss'
  | 'shoveltoss.stick'
  | 'slots.spin'
  | 'slots.ahead'
  | 'slots.bonus';

export interface Objective {
  id: string;
  tier: Tier;
  game: ObjectiveGame;
  /** As it reads in a list: "Win a Tie bet". */
  label: string;
  /** How many of `counts` it takes. */
  target: number;
  counts: Happening;
  /** A run: this starts the count over (a lost hand, for a winning streak). */
  breaks?: Happening;
}

export const OBJECTIVES: readonly Objective[] = [
  { id: 'bj-hands', tier: 'easy', game: 'blackjack', label: 'Play 20 hands of blackjack', target: 20, counts: 'blackjack.hand' },
  { id: 'bj-naturals', tier: 'medium', game: 'blackjack', label: 'Get 2 blackjacks', target: 2, counts: 'blackjack.natural' },
  // A push doesn't break the run, or add to it.
  { id: 'bj-streak', tier: 'hard', game: 'blackjack', label: 'Win 5 hands of blackjack in a row', target: 5, counts: 'blackjack.win', breaks: 'blackjack.loss' },
  { id: 'he-hands', tier: 'easy', game: 'holdem', label: "Play 10 hands of Hold'em", target: 10, counts: 'holdem.hand' },
  { id: 'he-pots', tier: 'medium', game: 'holdem', label: "Win 3 pots at Hold'em", target: 3, counts: 'holdem.pot' },
  { id: 'he-flush', tier: 'hard', game: 'holdem', label: "Win a showdown at Hold'em with a flush or better", target: 1, counts: 'holdem.flushPot' },
  { id: 'rl-spins', tier: 'easy', game: 'roulette', label: 'Play 15 spins of roulette', target: 15, counts: 'roulette.spin' },
  { id: 'rl-ahead', tier: 'medium', game: 'roulette', label: 'Come out ahead on 5 roulette spins', target: 5, counts: 'roulette.ahead' },
  { id: 'rl-straight', tier: 'hard', game: 'roulette', label: 'Hit a single number at roulette', target: 1, counts: 'roulette.straight' },
  { id: 'bc-hands', tier: 'easy', game: 'baccarat', label: 'Play 15 hands of baccarat', target: 15, counts: 'baccarat.hand' },
  { id: 'bc-banker', tier: 'medium', game: 'baccarat', label: 'Win 3 Banker bets at baccarat', target: 3, counts: 'baccarat.banker' },
  { id: 'bc-tie', tier: 'hard', game: 'baccarat', label: 'Win a Tie bet at baccarat', target: 1, counts: 'baccarat.tie' },
  { id: 'cr-hands', tier: 'easy', game: 'craps', label: "Bet through 2 shooters' hands at craps", target: 2, counts: 'craps.hand' },
  { id: 'cr-point', tier: 'medium', game: 'craps', label: 'Win a Pass Line bet on a point at craps', target: 1, counts: 'craps.passPoint' },
  { id: 'cr-hard', tier: 'hard', game: 'craps', label: 'Win a hardway bet at craps', target: 1, counts: 'craps.hardway' },
  { id: 'st-tosses', tier: 'easy', game: 'shoveltoss', label: 'Play 10 tosses of Shoveltoss', target: 10, counts: 'shoveltoss.toss' },
  { id: 'st-stick', tier: 'medium', game: 'shoveltoss', label: 'Win a Stick bet at Shoveltoss', target: 1, counts: 'shoveltoss.stick' },
  { id: 'st-sticks', tier: 'hard', game: 'shoveltoss', label: 'Win 2 Stick bets at Shoveltoss', target: 2, counts: 'shoveltoss.stick' },
  { id: 'sl-spins', tier: 'easy', game: 'slots', label: 'Play 20 spins of slots', target: 20, counts: 'slots.spin' },
  { id: 'sl-ahead', tier: 'medium', game: 'slots', label: 'Come out ahead on 5 spins at slots', target: 5, counts: 'slots.ahead' },
  { id: 'sl-bonus', tier: 'hard', game: 'slots', label: 'Trigger a free-spin bonus at slots', target: 1, counts: 'slots.bonus' },
];

const objectiveFor = (tier: Tier, game: ObjectiveGame) => OBJECTIVES.find((o) => o.tier === tier && o.game === game)!;

const DAY = 24 * 60 * 60 * 1000;

/** A day's number, counted from 1970, for a calendar date like 2026-12-20. */
const dayNumber = (day: string) => Math.round(Date.parse(day) / DAY);

/** A small seeded random number generator (mulberry32), so a date always gives the same picks. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The games in a shuffled order, the same every time for one seed. */
function shuffled(seed: number): ObjectiveGame[] {
  const random = seeded(seed);
  const games: ObjectiveGame[] = [...OBJECTIVE_GAMES];
  for (let i = games.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [games[i], games[j]] = [games[j], games[i]];
  }
  return games;
}

/**
 * The order the hard objective's game goes round in: each run has every game once, shuffled, and a
 * run never starts with the game the one before ended on. So the hard objective is never the same
 * two days running, and every game has its turn each week or so.
 */
function hardRun(run: number): ObjectiveGame[] {
  const games = shuffled(run * 7919 + 17);
  if (run > 0 && games[0] === shuffled((run - 1) * 7919 + 17)[OBJECTIVE_GAMES.length - 1]) [games[0], games[1]] = [games[1], games[0]];
  return games;
}

/** The day's three objectives, easy first, for a calendar date like 2026-12-20. */
export function objectivesOn(day: string): Objective[] {
  const n = dayNumber(day);
  const count = OBJECTIVE_GAMES.length;
  const hard = hardRun(Math.floor(n / count))[n % count];
  const random = seeded(n * 104729 + 3);
  const others = OBJECTIVE_GAMES.filter((g) => g !== hard);
  const medium = others[Math.floor(random() * others.length)];
  const rest = others.filter((g) => g !== medium);
  const easy = rest[Math.floor(random() * rest.length)];
  return [objectiveFor('easy', easy), objectiveFor('medium', medium), objectiveFor('hard', hard)];
}

/** One of the day's objectives as the screens show it. */
export interface ObjectiveView {
  id: string;
  tier: Tier;
  game: ObjectiveGame;
  label: string;
  target: number;
  progress: number;
  done: boolean;
  reward: number;
}

/** The day's objectives and how far you've got, from GET /api/objectives. */
export interface ObjectivesView {
  /** Your calendar day, like 2026-12-20. */
  day: string;
  objectives: ObjectiveView[];
}
