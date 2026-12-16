import { type Bead, type Bets, LIMITS, betOf, betTotal } from '../../shared/baccarat.ts';
import { randInt } from '../npc.ts';

/**
 * Baccarat's house regulars (docs/baccarat-plan.md, 6.5). Each bets in keeping with a personality
 * the moment betting opens; coming and going is the shared table's (server/table.ts). The streak
 * chaser and the chopper read the scoreboard as real players do; neither does any better for it.
 */

export type BaccaratKind = 'banker' | 'player' | 'streak' | 'chopper' | 'tie' | 'pairs';

export interface BaccaratNpc {
  kind: BaccaratKind;
  /** Their usual bet on Player or Banker, in dollars. */
  unit: number;
  /** Rounds left before they get up and leave on their own. */
  staying: number;
  /** The streak chaser's bet now, and the side it's on: doubled while that side keeps winning, back to `unit` when it breaks. */
  press?: number;
  pressing?: 'player' | 'banker';
  departing?: boolean;
}

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

const KINDS: { kind: BaccaratKind; weight: number; unit: readonly number[] }[] = [
  // Banker every round: the best bet on the table.
  { kind: 'banker', weight: 3, unit: [10, 25, 50, 100] },
  // Player every round, against the house's favourite.
  { kind: 'player', weight: 2, unit: [10, 25, 50] },
  // Whichever side won last, pressing while the streak runs.
  { kind: 'streak', weight: 2, unit: [5, 10, 25] },
  // The opposite of whichever side won last.
  { kind: 'chopper', weight: 2, unit: [10, 25] },
  // A main bet, and a small Tie when one seems "due".
  { kind: 'tie', weight: 1, unit: [10, 25] },
  // A main bet, and a Pair now and then.
  { kind: 'pairs', weight: 1, unit: [10, 25] },
];

export function newBaccaratNpc(): BaccaratNpc {
  let r = Math.random() * KINDS.reduce((s, k) => s + k.weight, 0);
  const k = KINDS.find((x) => (r -= x.weight) < 0) ?? KINDS[0];
  return { kind: k.kind, unit: pick(k.unit), staying: randInt(10, 40) };
}

/** An NPC of a given kind, for tests. */
export function baccaratNpcOf(kind: BaccaratKind, unit = 10): BaccaratNpc {
  return { kind, unit, staying: 99 };
}

/** What an NPC sits down with, or buys more with: 30 to 80 times their usual bet, to the nearest $5. */
export function baccaratNpcBankroll(npc: BaccaratNpc): number {
  return Math.max(50, Math.round((npc.unit * randInt(30, 80)) / 5) * 5);
}

/** The side that won the last round that wasn't a tie, or null before there's been one. */
function lastSide(road: readonly Bead[]): 'player' | 'banker' | null {
  for (let i = road.length - 1; i >= 0; i--) if (road[i].winner !== 'tie') return road[i].winner as 'player' | 'banker';
  return null;
}

/** The most the streak chaser presses to: eight times their unit. */
const MAX_PRESS = 8;

/**
 * Their chips for the coming round, given this shoe's scoreboard so far. Empty to sit this one
 * out. Always valid bets, within the table's limits and `bankroll`.
 */
export function baccaratNpcBets(npc: BaccaratNpc, bankroll: number, road: readonly Bead[]): Bets {
  if (Math.random() < 0.08) return {}; // everyone sits one out now and then
  const u = npc.unit;
  const last = lastSide(road);
  const bets: Bets = {};
  switch (npc.kind) {
    case 'banker':
      bets.banker = u;
      break;
    case 'player':
      bets.player = u;
      break;
    case 'streak': {
      const side = last ?? 'banker';
      // Still on the same side, and it won again: press. Otherwise back to the unit on the side that won.
      const won = road.length > 0 && road[road.length - 1].winner === side;
      npc.press = won && npc.press && npc.pressing === side ? Math.min(npc.press * 2, u * MAX_PRESS) : u;
      npc.pressing = side;
      bets[side] = npc.press;
      break;
    }
    case 'chopper':
      bets[last === 'banker' ? 'player' : last === 'player' ? 'banker' : pick(['player', 'banker'] as const)] = u;
      break;
    case 'tie': {
      bets.banker = u;
      // No tie for ten rounds or so: one must be "due".
      const sinceTie = road.length - 1 - road.map((b) => b.winner).lastIndexOf('tie');
      if (sinceTie >= randInt(8, 12)) bets.tie = 5;
      break;
    }
    case 'pairs':
      bets[Math.random() < 0.6 ? 'banker' : 'player'] = u;
      if (Math.random() < 0.3) bets[Math.random() < 0.5 ? 'ppair' : 'bpair'] = 5;
      break;
  }
  // Can't cover it all: they keep what they can, the main bet first, or sit out.
  const cap = Math.min(bankroll, LIMITS.maxRound);
  if (betTotal(bets) <= cap) return bets;
  const kept: Bets = {};
  let left = cap;
  for (const id of ['banker', 'player', 'tie', 'ppair', 'bpair'] as const) {
    const v = bets[id];
    if (v && v <= left && v >= betOf(id)!.min && v <= betOf(id)!.max) {
      kept[id] = v;
      left -= v;
    }
  }
  return kept;
}
