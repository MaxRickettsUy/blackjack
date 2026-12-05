import type { ActionOptions, Card, PublicCard } from './types.ts';

// Basic strategy for 6 decks, dealer stands on soft 17, double after split, late surrender.
// Used for the hints in the browser and by the by-the-book NPCs on the server.

type Move = 'H' | 'S' | 'D' | 'Ds' | 'P' | 'R';

const up = (c: Card) => (c.rank === 'A' ? 11 : ['10', 'J', 'Q', 'K'].includes(c.rank) ? 10 : Number(c.rank));
const val = (c: Card) => up(c);

function pair(rank: number, d: number): Move | null {
  switch (rank) {
    case 11:
    case 8:
      return 'P';
    case 10:
      return null;
    case 9:
      return d === 7 || d >= 10 ? 'S' : 'P';
    case 7:
      return d <= 7 ? 'P' : null;
    case 6:
      return d <= 6 ? 'P' : null;
    case 5:
      return null;
    case 4:
      return d === 5 || d === 6 ? 'P' : null;
    default: // 2s and 3s
      return d <= 7 ? 'P' : null;
  }
}

function soft(total: number, d: number): Move {
  if (total >= 19) return 'S';
  if (total === 18) return d >= 3 && d <= 6 ? 'Ds' : d <= 8 ? 'S' : 'H';
  if (total === 17) return d >= 3 && d <= 6 ? 'D' : 'H';
  if (total >= 15) return d >= 4 && d <= 6 ? 'D' : 'H';
  return d >= 5 && d <= 6 ? 'D' : 'H';
}

function hard(total: number, d: number): Move {
  if (total >= 17) return 'S';
  if (total === 16) return d >= 9 ? 'R' : d <= 6 ? 'S' : 'H';
  if (total === 15) return d === 10 ? 'R' : d <= 6 ? 'S' : 'H';
  if (total >= 13) return d <= 6 ? 'S' : 'H';
  if (total === 12) return d >= 4 && d <= 6 ? 'S' : 'H';
  if (total === 11) return d <= 10 ? 'D' : 'H';
  if (total === 10) return d <= 9 ? 'D' : 'H';
  if (total === 9) return d >= 3 && d <= 6 ? 'D' : 'H';
  return 'H';
}

export type Advice = 'hit' | 'stand' | 'double' | 'split' | 'surrender';

/** What basic strategy plays: anything with the hand's cards and value will do. */
export interface StrategyHand {
  cards: Card[];
  total: number;
  soft: boolean;
}

export function advise(hand: StrategyHand, dealerUp: PublicCard | undefined, can: ActionOptions): Advice | null {
  if (!dealerUp || 'hidden' in dealerUp) return null;
  const d = up(dealerUp);
  let move: Move | null = null;
  if (can.split && hand.cards.length === 2) move = pair(val(hand.cards[0]), d);
  if (!move) move = hand.soft ? soft(hand.total, d) : hard(hand.total, d);
  if (move === 'R') move = can.surrender ? 'R' : 'H';
  if (move === 'D') move = can.double ? 'D' : 'H';
  if (move === 'Ds') move = can.double ? 'D' : 'S';
  return ({ H: 'hit', S: 'stand', D: 'double', P: 'split', R: 'surrender' } as const)[move];
}
