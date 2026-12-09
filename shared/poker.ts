import type { Card, Rank } from './types.ts';
import type { Pot } from './holdem.ts';

/**
 * Poker hands: ranking any five to seven cards, naming the best hand ("Two pair, kings and
 * sevens"), and dividing the chips put in into a main pot and side pots. Shared, so the table can
 * spell out your hand as the board comes (docs/casino-plan.md, 2.5).
 */

export const RANK_VALUE: Record<Rank, number> = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13, A: 14,
};

/** Hand categories, worst to best. */
export const CATEGORIES = [
  'High card',
  'Pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
] as const;
export type Category = (typeof CATEGORIES)[number];

const ONE: Record<number, string> = {
  2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace',
};
const MANY: Record<number, string> = {
  2: 'twos', 3: 'threes', 4: 'fours', 5: 'fives', 6: 'sixes', 7: 'sevens', 8: 'eights', 9: 'nines', 10: 'tens', 11: 'jacks', 12: 'queens', 13: 'kings', 14: 'aces',
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export interface HandRank {
  /** Higher beats lower; equal is a tie. */
  score: number;
  category: Category;
  /** The best five cards, most important first. */
  cards: Card[];
  /** How the hand reads: "Pair of jacks", "Straight, nine high", "Royal flush". */
  name: string;
}

/**
 * Ranks exactly five cards. The score packs the category and the tie-breaking values into one
 * number: the category, then up to five values in order of importance, each a base-15 digit.
 */
function rank5(cards: Card[]): { score: number; category: number; order: number[] } {
  const values = cards.map((c) => RANK_VALUE[c.rank]).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  // Values grouped by how many of each, then by value: the order that breaks ties.
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');

  let straightHigh = 0;
  if (counts.size === 5) {
    if (values[0] - values[4] === 4) straightHigh = values[0];
    else if (values[0] === 14 && values[1] === 5) straightHigh = 5; // the wheel: A-2-3-4-5
  }

  let category: number;
  let order: number[];
  if (straightHigh && flush) [category, order] = [8, [straightHigh]];
  else if (shape === '41') [category, order] = [7, groups.map((g) => g[0])];
  else if (shape === '32') [category, order] = [6, groups.map((g) => g[0])];
  else if (flush) [category, order] = [5, values];
  else if (straightHigh) [category, order] = [4, [straightHigh]];
  else if (shape === '311') [category, order] = [3, groups.map((g) => g[0])];
  else if (shape === '221') [category, order] = [2, groups.map((g) => g[0])];
  else if (shape === '2111') [category, order] = [1, groups.map((g) => g[0])];
  else [category, order] = [0, values];

  let score = category;
  for (let i = 0; i < 5; i++) score = score * 15 + (order[i] ?? 0);
  return { score, category, order };
}

function nameOf(category: number, order: number[]): string {
  const [a, b] = order;
  switch (category) {
    case 8:
      return a === 14 ? 'Royal flush' : `Straight flush, ${ONE[a]} high`;
    case 7:
      return `Four ${MANY[a]}`;
    case 6:
      return `Full house, ${MANY[a]} full of ${MANY[b]}`;
    case 5:
      return `Flush, ${ONE[a]} high`;
    case 4:
      return `Straight, ${ONE[a]} high`;
    case 3:
      return `Three ${MANY[a]}`;
    case 2:
      return `Two pair, ${MANY[a]} and ${MANY[b]}`;
    case 1:
      return `Pair of ${MANY[a]}`;
    default:
      return `${cap(ONE[a])} high`;
  }
}

/** The five cards in the order that reads best: the groups first, a wheel's ace last. */
function orderCards(cards: Card[], category: number, order: number[]): Card[] {
  const byValue = [...cards].sort((x, y) => RANK_VALUE[y.rank] - RANK_VALUE[x.rank]);
  if ((category === 4 || category === 8) && order[0] === 5) return [...byValue.slice(1), byValue[0]];
  if (category === 4 || category === 8 || category === 5 || category === 0) return byValue;
  return order.flatMap((v) => byValue.filter((c) => RANK_VALUE[c.rank] === v));
}

/** The best five-card hand from five to seven cards. */
export function bestHand(cards: Card[]): HandRank {
  if (cards.length < 5 || cards.length > 7) throw new Error('A poker hand is made from five to seven cards.');
  let best: { score: number; category: number; order: number[]; five: Card[] } | null = null;
  const n = cards.length;
  // Every way to choose five: 1 for five cards, 6 for six, 21 for seven.
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const r = rank5(five);
            if (!best || r.score > best.score) best = { ...r, five };
          }
  const b = best!;
  return { score: b.score, category: CATEGORIES[b.category], cards: orderCards(b.five, b.category, b.order), name: nameOf(b.category, b.order) };
}

/** Just the score of five cards, for counting hands quickly (tests). */
export const score5 = (cards: Card[]) => rank5(cards).score;
export const category5 = (cards: Card[]) => CATEGORIES[rank5(cards).category];

/**
 * What a player holds so far, for spelling out as the board comes: their best hand once there are
 * five cards, and before the flop a pair or their high card.
 */
export function describeHand(hole: Card[], board: Card[]): string {
  const all = [...hole, ...board];
  if (all.length >= 5) return bestHand(all).name;
  const [x, y] = hole.map((c) => RANK_VALUE[c.rank]).sort((p, q) => q - p);
  if (x === y) return `Pair of ${MANY[x]}`;
  return `${cap(ONE[x])} high`;
}

// ─── Pots ────────────────────────────────────────────────────────────────

export interface Contribution {
  id: string;
  /** Everything this player put in during the hand. */
  amount: number;
  folded: boolean;
}

/**
 * The main pot and side pots from what everyone put in. Each pot goes up to the next all-in
 * player's total; only players still in who put in at least that much can win it. Folded chips
 * stay in the pots they reached. Pots with the same players eligible are merged. (Any uncalled bet
 * is returned before this, so nothing sits above the last live player's total.)
 */
export function buildPots(contribs: Contribution[]): Pot[] {
  const live = contribs.filter((c) => !c.folded && c.amount > 0);
  const levels = [...new Set(live.map((c) => c.amount))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (const level of levels) {
    const amount = contribs.reduce((sum, c) => sum + Math.max(0, Math.min(c.amount, level) - prev), 0);
    const eligible = live.filter((c) => c.amount >= level).map((c) => c.id);
    const last = pots[pots.length - 1];
    if (last && last.eligible.length === eligible.length && last.eligible.every((id, i) => id === eligible[i])) last.amount += amount;
    else if (amount > 0) pots.push({ amount, eligible });
    prev = level;
  }
  // Chips above the last live player's total (a folded player out-bet them) join the top pot.
  const above = contribs.reduce((sum, c) => sum + Math.max(0, c.amount - prev), 0);
  if (above > 0 && pots.length) pots[pots.length - 1].amount += above;
  return pots;
}

/**
 * Splits a pot between tied winners, given in seat order starting left of the button: equal
 * shares, and any odd chips one each to the first winners in that order.
 */
export function splitPot(amount: number, winners: string[]): Map<string, number> {
  const share = Math.floor(amount / winners.length);
  let odd = amount - share * winners.length;
  const out = new Map<string, number>();
  for (const w of winners) {
    out.set(w, share + (odd > 0 ? 1 : 0));
    odd--;
  }
  return out;
}
