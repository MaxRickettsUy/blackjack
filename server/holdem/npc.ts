import type { PokerAction } from '../../shared/holdem.ts';
import { type Seen, equity, startingRank } from '../../shared/pokerOdds.ts';
import type { HouseNpc } from '../table.ts';

// The odds (starting-hand ranks, the chance of winning) are shared with the browser's hints.
export { type Seen, equity, startingRank } from '../../shared/pokerOdds.ts';

/**
 * Hold'em NPCs (docs/casino-plan.md, 2.6): house players with a personality, who decide from
 * exactly what a person in their seat would see (their own two cards, the board, the bets and the
 * pot), never anything hidden.
 *
 * Before the flop they rank their two cards (the Chen formula, as a share of all starting hands)
 * and play the best of them, more loosely in late position and more tightly facing a raise. After
 * it they estimate their chance of winning by dealing out the rest a few hundred times against
 * random hands, and weigh that against the price of a call. Personality sets how many hands they
 * play and raise, how hard they bet, how often they bluff, how stubbornly they call, and whether
 * they slow-play a monster. docs/npcs.md sets out every rule below with its numbers.
 */

export type PokerKind = 'rock' | 'shark' | 'regular' | 'station' | 'maniac';

export interface PokerNpc extends HouseNpc {
  kind: PokerKind;
  /** Share of starting hands played (voluntarily put money in) and raised, before position. */
  vpip: number;
  pfr: number;
  /** 0 to 1: how readily they bet and raise rather than check and call. */
  aggression: number;
  /** How often they bet or raise with a weak hand. */
  bluff: number;
  /** How far below the price they'll still call: calling stations call too much. */
  sticky: number;
  /** How often they check a monster to trap. */
  slowplay: number;
}

const KINDS: { kind: PokerKind; weight: number; knobs: Omit<PokerNpc, 'kind' | 'staying' | 'departing'> }[] = [
  // Tight and passive: waits for big hands and rarely bluffs.
  { kind: 'rock', weight: 2, knobs: { vpip: 0.14, pfr: 0.07, aggression: 0.25, bluff: 0.02, sticky: 0, slowplay: 0.1 } },
  // Tight and aggressive: picks good spots and bets them hard.
  { kind: 'shark', weight: 2, knobs: { vpip: 0.22, pfr: 0.17, aggression: 0.75, bluff: 0.12, sticky: 0.03, slowplay: 0.2 } },
  // Middle of the road.
  { kind: 'regular', weight: 3, knobs: { vpip: 0.28, pfr: 0.13, aggression: 0.45, bluff: 0.07, sticky: 0.08, slowplay: 0.1 } },
  // Loose and passive: plays lots of hands and calls far too often.
  { kind: 'station', weight: 2, knobs: { vpip: 0.5, pfr: 0.05, aggression: 0.15, bluff: 0.03, sticky: 0.25, slowplay: 0 } },
  // Loose and reckless: raises everything.
  { kind: 'maniac', weight: 1, knobs: { vpip: 0.62, pfr: 0.4, aggression: 0.95, bluff: 0.3, sticky: 0.15, slowplay: 0 } },
];

export function newPokerNpc(rnd = Math.random): PokerNpc {
  let r = rnd() * KINDS.reduce((s, k) => s + k.weight, 0);
  const k = KINDS.find((x) => (r -= x.weight) < 0) ?? KINDS[0];
  return { kind: k.kind, ...k.knobs, staying: 10 + Math.floor(rnd() * 30) };
}

/** An NPC of a given kind, for tests. */
export function pokerNpcOf(kind: PokerKind): PokerNpc {
  return { kind, ...KINDS.find((k) => k.kind === kind)!.knobs, staying: 99 };
}

// ─── Deciding ────────────────────────────────────────────────────────────

/** A bet or raise to `to`, rounded to the big blind and kept between the least and the most allowed. */
function sized(seen: Seen, to: number): PokerAction {
  const { minTo, maxTo, bigBlind, currentBet } = seen;
  if (minTo === null) return { kind: seen.toCall ? 'call' : 'check' };
  let amount = Math.max(minTo, Math.round(to / bigBlind) * bigBlind);
  if (amount >= maxTo * 0.9) amount = maxTo;
  amount = Math.min(amount, maxTo);
  if (amount === maxTo) return { kind: 'allin' };
  return { kind: currentBet ? 'raise' : 'bet', to: amount };
}

const passive = (seen: Seen): PokerAction => ({ kind: seen.toCall ? 'fold' : 'check' });
const call = (seen: Seen): PokerAction => (seen.toCall >= seen.stack ? { kind: 'allin' } : { kind: seen.toCall ? 'call' : 'check' });

/** The NPC's move: always one the table allows. `samples` sets how hard they think after the flop. */
export function decide(npc: PokerNpc, seen: Seen, rnd = Math.random, samples = 220): PokerAction {
  return seen.street === 'preflop' ? preflop(npc, seen, rnd) : postflop(npc, seen, rnd, samples);
}

/**
 * Before the flop, from the hand's rank among all starting hands (0 best) and position (which
 * scales every threshold from 0.75, first to act, to 1.25 on the button).
 * - Facing no raise: raise if rank < pfr (to 3 big blinds, plus up to half one per opponent; all
 *   in if 12 big blinds or less), call if rank < vpip, else fold or check.
 * - Facing a raise: re-raise if rank < pfr × 0.3 (to three times the bet, or all in if short);
 *   call if rank < vpip × 0.45 + sticky × 0.3 and it costs no more than (0.25 + sticky) of the
 *   stack, or at any price if rank < vpip × 0.2; else fold.
 */
function preflop(npc: PokerNpc, seen: Seen, rnd: () => number): PokerAction {
  const rank = startingRank(seen.hole);
  // Later position plays more hands: a quarter fewer under the gun, a quarter more on the button.
  const pos = 0.75 + 0.5 * seen.position;
  const raised = seen.currentBet > seen.bigBlind;
  const short = seen.stack + seen.toCall <= seen.bigBlind * 12;
  if (!raised) {
    if (rank < npc.pfr * pos) return short ? { kind: 'allin' } : sized(seen, seen.bigBlind * (3 + seen.opponents * 0.5 * rnd()));
    if (rank < npc.vpip * pos) return call(seen);
    return passive(seen);
  }
  // Facing a raise: re-raise only the very best, call with a narrower range, fold the rest.
  if (rank < npc.pfr * 0.3) return short ? { kind: 'allin' } : sized(seen, seen.currentBet * 3);
  if (rank < npc.vpip * 0.45 + npc.sticky * 0.3 && seen.toCall <= seen.stack * (0.25 + npc.sticky)) return call(seen);
  if (rank < npc.vpip * 0.2) return call(seen);
  return passive(seen);
}

/**
 * After the flop, from the chance of winning (e) against the players still in, and the price of a
 * call (the call over the pot plus the call). Bluffs count fully against one opponent, half
 * against more.
 * - No bet to face: bet the pot × (0.5 + 0.35 × aggression) if e > 0.62 − 0.12 × aggression
 *   (checking a monster above 0.85 as often as slowplay says); else bluff half the pot as often as
 *   bluff says; else check.
 * - Facing a bet: raise to the bet plus the pot × (0.6 + 0.4 × aggression) if e > 0.78 − 0.12 ×
 *   aggression (just calling a monster as often as slowplay says); call if e + sticky × 0.3 covers
 *   the price; bluff-raise to the bet plus the pot as often as bluff × 0.15; else fold.
 */
function postflop(npc: PokerNpc, seen: Seen, rnd: () => number, samples: number): PokerAction {
  const e = equity(seen.hole, seen.board, Math.max(1, seen.opponents), samples, rnd);
  const pot = Math.max(seen.pot, seen.bigBlind);
  const heads = seen.opponents <= 1 ? 1 : 0.5; // bluffs work best against one
  if (seen.toCall === 0) {
    if (e > 0.62 - 0.12 * npc.aggression) {
      if (e > 0.85 && rnd() < npc.slowplay) return { kind: 'check' };
      return sized(seen, pot * (0.5 + 0.35 * npc.aggression));
    }
    if (rnd() < npc.bluff * heads) return sized(seen, pot * 0.5);
    return { kind: 'check' };
  }
  const price = seen.toCall / (pot + seen.toCall);
  if (e > 0.78 - 0.12 * npc.aggression && seen.minTo !== null) {
    if (e > 0.85 && rnd() < npc.slowplay) return call(seen);
    return sized(seen, seen.currentBet + pot * (0.6 + 0.4 * npc.aggression));
  }
  if (e + npc.sticky * 0.3 >= price) return call(seen);
  if (seen.minTo !== null && rnd() < npc.bluff * 0.15 * heads) return sized(seen, seen.currentBet + pot);
  return { kind: 'fold' };
}

/** How long they think, in ms: longer for bigger decisions, so the table moves at a human pace. */
export function thinkMs(seen: Seen, rnd = Math.random) {
  const weight = seen.toCall ? Math.min(1, seen.toCall / Math.max(seen.pot, 1)) : 0;
  return 900 + rnd() * 1300 + weight * 1500;
}
