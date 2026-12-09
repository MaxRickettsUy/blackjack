import type { PokerAction, Street } from './holdem.ts';
import { RANK_VALUE, bestHand } from './poker.ts';
import type { Card, Rank, Suit } from './types.ts';

/**
 * Hold'em odds, shared by the house players' brain (server/holdem/npc.ts) and the browser's hints:
 * how a starting hand ranks, and the chance of winning from what's showing. Both work from only
 * the player's own cards and the table, never anything hidden. docs/npcs.md has the rules.
 */

// ─── Starting hands ──────────────────────────────────────────────────────

/** The Chen formula: a quick score for two hole cards (higher is better, -1 to 20). */
function chen(a: Card, b: Card): number {
  const [hi, lo] = [RANK_VALUE[a.rank], RANK_VALUE[b.rank]].sort((x, y) => y - x);
  const points = (v: number) => (v === 14 ? 10 : v === 13 ? 8 : v === 12 ? 7 : v === 11 ? 6 : v / 2);
  let score = points(hi);
  if (hi === lo) return Math.max(5, score * 2);
  if (a.suit === b.suit) score += 2;
  const gap = hi - lo - 1;
  score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && hi < 12) score += 1;
  return Math.ceil(score);
}

/** Every starting hand's place among all 1,326: the share of hands that score better (0 is the best). */
const STARTING = (() => {
  const ranks = Object.keys(RANK_VALUE) as Rank[];
  const suits: Suit[] = ['S', 'H', 'D', 'C'];
  const deck = suits.flatMap((suit) => ranks.map((rank): Card => ({ id: '', rank, suit })));
  const scores: number[] = [];
  for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) scores.push(chen(deck[i], deck[j]));
  scores.sort((x, y) => y - x);
  const better = new Map<number, number>();
  for (const s of new Set(scores)) better.set(s, scores.filter((x) => x > s).length / scores.length);
  return better;
})();

/** Where two hole cards rank among all starting hands: 0 for aces, near 1 for seven-deuce. */
export function startingRank(hole: Card[]): number {
  return STARTING.get(chen(hole[0], hole[1])) ?? 1;
}

// ─── After the flop ──────────────────────────────────────────────────────

const ALL: Card[] = (['S', 'H', 'D', 'C'] as Suit[]).flatMap((suit) =>
  (Object.keys(RANK_VALUE) as Rank[]).map((rank): Card => ({ id: `${rank}${suit}`, rank, suit })),
);

/**
 * The chance of winning (ties count half) against `opponents` random hands, from `samples` deals
 * of the cards still to come. Knows only your cards and the board.
 */
export function equity(hole: Card[], board: Card[], opponents: number, samples = 250, rnd = Math.random): number {
  const known = new Set([...hole, ...board].map((c) => `${c.rank}${c.suit}`));
  const deck = ALL.filter((c) => !known.has(c.id));
  let total = 0;
  for (let s = 0; s < samples; s++) {
    // Deal from a partial shuffle: just enough cards for the board and the opponents.
    const need = 5 - board.length + opponents * 2;
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rnd() * (deck.length - i));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const full = [...board, ...deck.slice(0, 5 - board.length)];
    const mine = bestHand([...hole, ...full]).score;
    let best = 0;
    let tied = 0;
    for (let o = 0; o < opponents; o++) {
      const at = 5 - board.length + o * 2;
      const theirs = bestHand([deck[at], deck[at + 1], ...full]).score;
      if (theirs > best) [best, tied] = [theirs, 0];
      if (theirs === best) tied++;
    }
    total += mine > best ? 1 : mine === best ? 1 / (tied + 1) : 0;
  }
  return total / samples;
}

// ─── What a player sees ──────────────────────────────────────────────────

/** What a player sees on their turn: their own cards and the table, nothing hidden. */
export interface Seen {
  street: Street;
  hole: Card[];
  board: Card[];
  /** What calling costs, the least and most a bet or raise can go to (null: no raising). */
  toCall: number;
  minTo: number | null;
  maxTo: number;
  /** The highest bet this round, and the chips in the middle including this round's bets. */
  currentBet: number;
  pot: number;
  bigBlind: number;
  stack: number;
  /** Players still in the hand besides them. */
  opponents: number;
  /** 0 acting first, 1 on the button: later is better. */
  position: number;
}


// ─── Hints ───────────────────────────────────────────────────────────────

export interface Advice {
  move: PokerAction['kind'];
  /** Why, in a sentence: the hand's rank, or the chance of winning against the price. */
  why: string;
  /** For a bet or raise, the size it suggests, as a share of the pot. */
  size?: 'half' | 'three-quarters' | 'pot';
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * What a sound, tight-aggressive player would do, for the Hints toggle: the house shark's ranges
 * with no bluffs and no traps, so the advice is steady and explainable. Before the flop it reads
 * the starting hand's rank and position; after it, the chance of winning against the price.
 */
export function advise(seen: Seen, samples = 400, rnd = Math.random): Advice {
  const free = seen.toCall === 0;
  const canRaise = seen.minTo !== null;
  const raise = seen.currentBet > 0 ? 'raise' : 'bet';
  if (seen.street === 'preflop') {
    const rank = startingRank(seen.hole);
    const top = `a top ${pct(Math.max(rank, 0.01))} starting hand`;
    const pos = 0.75 + 0.5 * seen.position;
    const raised = seen.currentBet > seen.bigBlind;
    if (!raised) {
      if (rank < 0.17 * pos && canRaise) return { move: raise, why: `${cap(top)}: raise.` };
      if (rank < 0.22 * pos) return { move: free ? 'check' : 'call', why: `${cap(top)}: worth playing${free ? '' : ', not raising'}.` };
      return { move: free ? 'check' : 'fold', why: `Only ${top.replace('a top', 'the top')}: ${free ? 'check and see a free flop' : 'fold it'}.` };
    }
    // Re-raise only the very best (queens or better, jacks, ace-king suited); call with the next tier.
    if (rank < 0.02 && canRaise) return { move: raise, why: `${cap(top)}, strong enough to raise a raise.` };
    if (rank < 0.1) return { move: 'call', why: `${cap(top)}: call the raise.` };
    return { move: 'fold', why: `Facing a raise, ${top.replace('a top', 'the top')} isn't enough: fold.` };
  }
  const e = equity(seen.hole, seen.board, Math.max(1, seen.opponents), samples, rnd);
  const against = `against ${seen.opponents === 1 ? 'one player' : `${seen.opponents} players`}`;
  const chance = `You win about ${pct(e)} of the time ${against}`;
  if (free) {
    if (e > 0.55 && canRaise) return { move: 'bet', size: e > 0.75 ? 'three-quarters' : 'half', why: `${chance}: bet ${e > 0.75 ? 'about ¾ of the pot' : 'about half the pot'}.` };
    return { move: 'check', why: `${chance}: check.` };
  }
  const price = seen.toCall / (seen.pot + seen.toCall);
  const odds = `Calling costs ${pct(price)} of what you'd win`;
  if (e > 0.72 && canRaise) return { move: 'raise', size: 'pot', why: `${chance}, well ahead: raise.` };
  if (e >= price) return { move: seen.toCall >= seen.stack ? 'allin' : 'call', why: `${chance}. ${odds}: call.` };
  return { move: 'fold', why: `${chance}. ${odds}: fold.` };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
