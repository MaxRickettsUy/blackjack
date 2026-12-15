import { randomInt } from 'node:crypto';
import type { Card, Rank, Suit } from '../shared/types.ts';

const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

export function cardValue(rank: Rank): number {
  if (rank === 'A') return 11;
  if (rank === '10' || rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return Number(rank);
}

/** Two cards that can be split: the same rank, so a king splits only with a king, not a jack or a 10. */
export function isPair(cards: Card[]): boolean {
  return cards.length === 2 && cards[0].rank === cards[1].rank;
}

/** Best total for a hand; `soft` means an ace is still counted as 11. */
export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c.rank);
    if (c.rank === 'A') aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export function isNatural(cards: Card[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21;
}

let shoeSerial = 0;

/** A multi-deck shoe with a cut card. Reshuffled between rounds once the cut card comes out. */
export class Shoe {
  readonly total: number;
  private cards: Card[] = [];
  private cut: number;

  constructor(readonly decks: number, penetration = 0.75) {
    const serial = ++shoeSerial;
    for (let d = 0; d < decks; d++) {
      for (const suit of SUITS) {
        for (const rank of RANKS) {
          this.cards.push({ id: '', rank, suit });
        }
      }
    }
    this.total = this.cards.length;
    // Fisher-Yates with a CSPRNG.
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
    // Ids are numbered after the shuffle: the dealer's face-down card is sent with its id, so an id
    // numbered in deck order would tell anyone reading the traffic what the card is.
    this.cards.forEach((c, i) => (c.id = `${serial}.${i}`));
    // Place the cut card somewhere around the target penetration.
    this.cut = Math.round(this.total * (1 - penetration)) + randomInt(-8, 9);
  }

  get remaining(): number {
    return this.cards.length;
  }

  get pastCut(): boolean {
    return this.cards.length <= this.cut;
  }

  draw(): Card {
    const card = this.cards.pop();
    if (!card) throw new Error('Shoe is empty');
    return card;
  }
}
