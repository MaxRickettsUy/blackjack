import { type Bets, LIMITS, MIN_BET as MIN, betOf, betTotal } from '../../shared/shoveltoss.ts';
import { randInt } from '../npc.ts';

/**
 * Shoveltoss's house regulars (docs/shoveltoss-plan.md, 6.5). Each bets in keeping with a
 * personality the moment betting opens; coming and going is the shared table's (server/table.ts).
 */

export type ShovelKind = 'steady' | 'underdog' | 'sticker' | 'dreamer' | 'hunch';

export interface ShovelNpc {
  kind: ShovelKind;
  /** Their usual bet on In or Out, in dollars (a multiple of $5, at least the $25 minimum). */
  unit: number;
  /** Tosses left before they get up and leave on their own. */
  staying: number;
  departing?: boolean;
}

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

const KINDS: { kind: ShovelKind; weight: number; unit: readonly number[] }[] = [
  // Always backs In, the favourite.
  { kind: 'steady', weight: 3, unit: [25, 50, 100, 200] },
  // Likes Out, for the better payout.
  { kind: 'underdog', weight: 2, unit: [25, 50, 100] },
  // Lives for the stick: the least on Stick every toss, and the least on In half the time.
  { kind: 'sticker', weight: 2, unit: [25] },
  // The least on Perfect stick every toss, whatever else.
  { kind: 'dreamer', weight: 2, unit: [25, 50] },
  // Goes with the last landing, or against it.
  { kind: 'hunch', weight: 2, unit: [25, 50] },
];

export function newShovelNpc(): ShovelNpc {
  let r = Math.random() * KINDS.reduce((s, k) => s + k.weight, 0);
  const k = KINDS.find((x) => (r -= x.weight) < 0) ?? KINDS[0];
  return { kind: k.kind, unit: pick(k.unit), staying: randInt(8, 30) };
}

/** An NPC of a given kind, for tests. */
export function shovelNpcOf(kind: ShovelKind, unit = 10): ShovelNpc {
  return { kind, unit, staying: 99 };
}

/** What an NPC sits down with, or buys more with: 30 to 80 times their usual bet, to the nearest $5. */
export function shovelNpcBankroll(npc: ShovelNpc): number {
  return Math.max(50, Math.round((npc.unit * randInt(30, 80)) / 5) * 5);
}

/**
 * Their chips for the coming toss, given how the last toss landed (null before the first). Empty
 * to sit this one out. Always valid bets, within the table's limits and `bankroll`.
 */
export function shovelNpcBets(npc: ShovelNpc, bankroll: number, lastLanding: string | null): Bets {
  if (Math.random() < 0.08) return {}; // everyone sits one out now and then
  const u = npc.unit;
  const bets: Bets = {};
  switch (npc.kind) {
    case 'steady':
      bets.in = u;
      break;
    case 'underdog':
      if (Math.random() < 0.85) bets.out = u;
      else bets.in = u;
      break;
    case 'sticker':
      bets.stick = MIN;
      if (Math.random() < 0.5) bets.in = u;
      break;
    case 'dreamer':
      bets.perfect = MIN;
      bets[Math.random() < 0.6 ? 'in' : 'out'] = u;
      break;
    case 'hunch': {
      const last = lastLanding === 'out' ? 'out' : lastLanding ? 'in' : pick(['in', 'out'] as const);
      const against = last === 'in' ? 'out' : 'in';
      bets[Math.random() < 0.6 ? last : against] = u;
      if (lastLanding === 'stick' || lastLanding === 'perfect') bets.stick = MIN;
      break;
    }
  }
  // Can't cover it all: they keep what they can, the main bet first, or sit out.
  const cap = Math.min(bankroll, LIMITS.maxToss);
  if (betTotal(bets) <= cap) return bets;
  const kept: Bets = {};
  let left = cap;
  for (const id of ['in', 'out', 'stick', 'perfect'] as const) {
    const v = bets[id];
    if (v && v <= left && v >= betOf(id)!.min) {
      kept[id] = v;
      left -= v;
    }
  }
  return kept;
}
