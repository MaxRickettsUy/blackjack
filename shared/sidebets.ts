import type { Card, Suit } from './types.ts';

/**
 * Blackjack's side bets: Perfect Pairs, Lucky Ladies and Bust It. Each is its own wager beside the
 * main bet, paid by its own table whatever happens to the hand. Shared so the dock shows exactly
 * the payouts the server pays.
 *
 * House edges for this game's rules (a 6-deck shoe, the dealer standing on all 17s), worked out
 * exactly: Perfect Pairs 6.1%, Lucky Ladies 17.6%, Bust It 5.9%.
 */

export type SideBet = 'pairs' | 'ladies' | 'bust';
export const SIDE_BETS: readonly SideBet[] = ['pairs', 'ladies', 'bust'];
export const isSideBet = (s: unknown): s is SideBet => SIDE_BETS.includes(s as SideBet);

/** Each side bet's stake, by kind. A missing or zero one isn't placed. */
export type SideBets = Partial<Record<SideBet, number>>;

/** A side bet is at least $5 and at most $100, in whole dollars. */
export const SIDE_LIMITS = { min: 5, max: 100 } as const;

export const sideTotal = (s: SideBets) => SIDE_BETS.reduce((sum, k) => sum + (s[k] ?? 0), 0);

/** How each reads, and its payout table, for the dock's card. */
export const SIDE_INFO: Record<SideBet, { name: string; short: string; wins: string; summary: string; pays: readonly [string, number][] }> = {
  pairs: {
    name: 'Perfect Pairs',
    short: 'Pairs',
    wins: 'Your first two cards are a pair',
    summary: 'Pair 6:1, same colour 12:1, same suit 25:1',
    pays: [
      ['Mixed pair (red and black)', 6],
      ['Coloured pair (same colour)', 12],
      ['Perfect pair (same suit)', 25],
    ],
  },
  ladies: {
    name: 'Lucky Ladies',
    short: 'Ladies',
    wins: 'Your first two cards total 20',
    summary: 'Any 20 4:1, suited 10:1, matched 25:1, Q♥ Q♥ 200:1',
    pays: [
      ['Any 20', 4],
      ['Suited 20', 10],
      ['Matched 20 (same card)', 25],
      ['Two queens of hearts', 200],
      ['Two queens of hearts, dealer blackjack', 1000],
    ],
  },
  bust: {
    name: 'Bust It',
    short: 'Bust It',
    wins: 'The dealer busts',
    summary: '3 cards 1:1, 4 cards 2:1, 5 cards 9:1, 6 or more 50:1 and up',
    pays: [
      ['Busts with 3 cards', 1],
      ['With 4 cards', 2],
      ['With 5 cards', 9],
      ['With 6 cards', 50],
      ['With 7 cards', 100],
      ['With 8 or more', 250],
    ],
  },
};

/** What a side bet came to: what it paid to one (0 if it lost), and what happened, for the log. */
export interface SideOutcome {
  pays: number;
  label: string;
}

const RED = new Set<Suit>(['H', 'D']);
const value = (c: Card) => (c.rank === 'A' ? 11 : ['10', 'J', 'Q', 'K'].includes(c.rank) ? 10 : Number(c.rank));

/** Perfect Pairs, on the player's first two cards. */
export function judgePairs(a: Card, b: Card): SideOutcome {
  if (a.rank !== b.rank) return { pays: 0, label: 'No pair' };
  if (a.suit === b.suit) return { pays: 25, label: 'Perfect pair' };
  if (RED.has(a.suit) === RED.has(b.suit)) return { pays: 12, label: 'Coloured pair' };
  return { pays: 6, label: 'Mixed pair' };
}

/**
 * Lucky Ladies, on the player's first two cards totalling 20 (an ace and a nine count). Two queens
 * of hearts pay most, and most of all when the dealer has blackjack, so it's judged once the
 * dealer has checked.
 */
export function judgeLadies(a: Card, b: Card, dealerBlackjack: boolean): SideOutcome {
  const total = value(a) + value(b);
  if (total !== 20) return { pays: 0, label: 'No 20' };
  const queenOfHearts = (c: Card) => c.rank === 'Q' && c.suit === 'H';
  if (queenOfHearts(a) && queenOfHearts(b)) {
    return dealerBlackjack ? { pays: 1000, label: 'Two queens of hearts with a dealer blackjack' } : { pays: 200, label: 'Two queens of hearts' };
  }
  if (a.rank === b.rank && a.suit === b.suit) return { pays: 25, label: 'Matched 20' };
  if (a.suit === b.suit) return { pays: 10, label: 'Suited 20' };
  return { pays: 4, label: 'Any 20' };
}

/** Bust It, on the dealer's finished hand: paid by how many cards it took to bust. */
export function judgeBust(dealer: Card[]): SideOutcome {
  let total = 0;
  let aces = 0;
  for (const c of dealer) {
    total += value(c);
    if (c.rank === 'A') aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  if (total <= 21) return { pays: 0, label: 'Dealer stood' };
  const n = dealer.length;
  const pays = n >= 8 ? 250 : ({ 3: 1, 4: 2, 5: 9, 6: 50, 7: 100 } as Record<number, number>)[n] ?? 1;
  return { pays, label: `Dealer bust with ${n} cards` };
}

/** One side bet's result this round, as the table shows it. */
export interface SideResult {
  kind: SideBet;
  bet: number;
  /** Won less the stake: negative when it lost. */
  net: number;
  label: string;
}

/** Why these side bets can't be placed, or null if they can. */
export function sideProblem(kind: unknown, amount: unknown): string | null {
  if (!isSideBet(kind)) return "That isn't a side bet here.";
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0) return 'Side bets are whole dollars.';
  if (amount !== 0 && (amount < SIDE_LIMITS.min || amount > SIDE_LIMITS.max))
    return `A side bet is $${SIDE_LIMITS.min} to $${SIDE_LIMITS.max}.`;
  return null;
}
