import { type Bets, LIMITS, SPOTS, betTotal } from '../../shared/roulette.ts';
import { randInt } from '../npc.ts';

/**
 * Roulette's house regulars (docs/casino-plan.md, 4.5). Each bets in keeping with a personality,
 * the moment betting opens; coming and going is the shared table's (server/table.ts).
 */

export type RouletteKind = 'colours' | 'martingale' | 'lucky' | 'spreader' | 'dozens';

export interface RouletteNpc {
  kind: RouletteKind;
  /** Their usual chip, in dollars. */
  unit: number;
  /** Spins left before they get up and leave on their own. */
  staying: number;
  /** Their favourite numbers, for the lucky-numbers player. */
  favourites: number[];
  /** What the martingale player is up to: their unit doubled once for each loss in a row. */
  losses: number;
  departing?: boolean;
}

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

const KINDS: { kind: RouletteKind; weight: number; unit: readonly number[] }[] = [
  { kind: 'colours', weight: 3, unit: [10, 25, 50, 100] },
  { kind: 'martingale', weight: 2, unit: [5, 10, 25] },
  { kind: 'lucky', weight: 2, unit: [1, 5, 5, 10] },
  { kind: 'spreader', weight: 2, unit: [1, 5, 5, 10] },
  { kind: 'dozens', weight: 2, unit: [10, 25, 50] },
];

export function newRouletteNpc(): RouletteNpc {
  let r = Math.random() * KINDS.reduce((s, k) => s + k.weight, 0);
  const k = KINDS.find((x) => (r -= x.weight) < 0) ?? KINDS[0];
  // Three to five different numbers: the first few of the wheel, shuffled.
  const numbers = [...Array(37).keys()];
  for (let i = numbers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  return { kind: k.kind, unit: pick(k.unit), staying: randInt(8, 30), favourites: numbers.slice(0, randInt(3, 5)), losses: 0 };
}

/** An NPC of a given kind, for tests. */
export function rouletteNpcOf(kind: RouletteKind, unit = 10): RouletteNpc {
  return { kind, unit, staying: 99, favourites: [7, 17, 23], losses: 0 };
}

/** What an NPC sits down with, or buys more with: 30 to 80 times their usual chip, to the nearest $5. */
export function rouletteNpcBankroll(npc: RouletteNpc): number {
  return Math.max(50, Math.round((npc.unit * randInt(30, 80)) / 5) * 5);
}

const INSIDE = [...SPOTS.values()].filter((s) => ['split', 'street', 'corner', 'line'].includes(s.kind)).map((s) => s.id);

/**
 * Their chips for the coming spin, given how the last one went for them (null: they sat it out or
 * just arrived). Empty to sit this one out. Always within the table's limits and `bankroll`.
 */
export function rouletteNpcBets(npc: RouletteNpc, bankroll: number, lastNet: number | null): Bets {
  if (Math.random() < 0.08) return {}; // everyone sits one out now and then
  const u = npc.unit;
  let bets: Bets = {};
  const put = (id: string, amount: number) => {
    bets[id] = (bets[id] ?? 0) + amount;
  };
  switch (npc.kind) {
    case 'colours':
      put(Math.random() < 0.85 ? pick(['red', 'black']) : pick(['odd', 'even', 'low', 'high']), u);
      break;
    case 'martingale': {
      // Doubles after each loss, back to one chip after a win; gives up the run once it can't.
      if (lastNet !== null) npc.losses = lastNet < 0 ? npc.losses + 1 : 0;
      let stake = u * 2 ** npc.losses;
      if (stake > Math.min(bankroll, LIMITS.maxSpin)) {
        npc.losses = 0;
        stake = u;
      }
      put('red', stake);
      break;
    }
    case 'lucky':
      for (const n of npc.favourites) put(`n${n}`, u);
      if (Math.random() < 0.3) put(`n${pick(npc.favourites)}`, u);
      break;
    case 'spreader':
      for (let i = randInt(6, 12); i > 0; i--) put(pick(INSIDE), u);
      break;
    case 'dozens': {
      const prefix = Math.random() < 0.6 ? 'd' : 'col';
      const skip = randInt(1, 3);
      for (let i = 1; i <= 3; i++) if (i !== skip) put(`${prefix}${i}`, u * (Math.random() < 0.2 ? 2 : 1));
      break;
    }
  }
  // Can't cover it all: they bet what they can, from the top, or sit out.
  const cap = Math.min(bankroll, LIMITS.maxSpin);
  if (betTotal(bets) > cap) {
    const trimmed: Bets = {};
    let left = cap;
    for (const [id, v] of Object.entries(bets)) {
      if (v > left) break;
      trimmed[id] = v;
      left -= v;
    }
    bets = trimmed;
  }
  return bets;
}
