import type { Card } from './types.ts';

/**
 * Buyback mini games: instead of a free $1,000 when you've run out, you play one of these for
 * between $10 and $1,000. The server decides or holds every result; the browser only animates
 * it. These are the shapes both sides agree on.
 */

export type BuybackGame = 'wheel' | 'plinko' | 'scratch' | 'highlow';

export const BUYBACK_MAX = 1000;

/** Buybacks you can start in a calendar day, in your own time zone. */
export const BUYBACKS_PER_DAY = 3;

/**
 * A buyback opens only when your whole bankroll is under this, the lowest minimum of any table,
 * and pays at least this much. Being short of a pricier table's minimum (the Green table's $420) isn't
 * enough: you play somewhere cheaper, so a high-stakes table can't be farmed for big buybacks.
 */
export const BUYBACK_BELOW = 10;

export const BUYBACK_NAMES: Record<BuybackGame, string> = {
  wheel: 'Prize wheel',
  plinko: 'Chip drop',
  scratch: 'Scratch card',
  highlow: 'High-low',
};

/** What the browser is shown of a buyback in progress (never anything it shouldn't know yet). */
export type BuybackView =
  | {
      game: 'wheel';
      /** The wheel's segments, clockwise from the top. */
      segments: number[];
      /** The segment it lands on, decided before the spin. */
      result: number;
      payout: number;
      done: true;
    }
  | {
      game: 'plinko';
      rows: number;
      /** Prize per slot, left to right (rows + 1 of them). */
      slots: number[];
      /** The chip's bounces, top to bottom: 0 = left, 1 = right. Its slot is the count of rights. */
      path: number[];
      payout: number;
      done: true;
    }
  | {
      game: 'scratch';
      /** Nine panels; a value once scratched (or all of them once done), null while covered. */
      cells: (number | null)[];
      picks: number[];
      picksLeft: number;
      payout: number | null;
      done: boolean;
    }
  | {
      game: 'highlow';
      /** The card showing now. */
      card: Card;
      /** Prizes up the ladder; step 0 is the guaranteed minimum. */
      ladder: number[];
      step: number;
      /** The last guess's result, to animate. */
      last: 'right' | 'wrong' | 'tie' | null;
      payout: number | null;
      done: boolean;
    };

export type BuybackMove = { kind: 'scratch'; cell: number } | { kind: 'guess'; higher: boolean } | { kind: 'cashout' };

/** High–low order: twos low, aces high. */
export const HIGHLOW_RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
