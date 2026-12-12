import type { Card, PublicCard, TableCommon } from './types.ts';

/**
 * Texas Hold'em: what the browser is shown of a table (docs/casino-plan.md, part 2). The server
 * holds the deck and everyone's hole cards; a player's view has only their own cards, plus any
 * turned up at showdown.
 */

export type Street = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type PokerActionKind = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

/** A move at a Hold'em table, as the client sends it. */
export interface PokerAction {
  kind: PokerActionKind;
  /** What a bet or raise goes to. */
  to?: number;
}

/** What a player last did this hand, for their name plate ("Raised to $30"). */
export interface LastAction {
  kind: PokerActionKind | 'smallBlind' | 'bigBlind';
  /** The amount for a call, or what a bet or raise went to. */
  amount?: number;
}

export interface HoldemPlayerView {
  id: string;
  name: string;
  emoji: string | null;
  npc: boolean;
  seat: number;
  connected: boolean;
  /** Chips at the table, not counting this street's bet. */
  stack: number;
  /** Chips put in on this street, sitting in front of their seat until the street ends. */
  bet: number;
  /** Two cards once dealt (face down unless yours or shown at showdown); empty when folded or out. */
  cards: PublicCard[];
  folded: boolean;
  allIn: boolean;
  sittingOut: boolean;
  last: LastAction | null;
  /** Their best hand: always for your own cards, and for everyone's shown at showdown. */
  best: { name: string; cards: string[] } | null;
  /** What they won at showdown (or when everyone else folded). */
  won: number | null;
  /** Each hand's net since they sat down, oldest first, the latest ten: the win/loss tracker over their seat. */
  recent: number[];
  /**
   * Yours only (null for everyone else): everything you have, your bankroll plus your chips at
   * every table, for "Chips $200 of $1,000".
   */
  bank: number | null;
}

export interface Pot {
  amount: number;
  /** Who can win it: the players still in who put in enough to be part of it. */
  eligible: string[];
}

/** Your options when it's your turn. */
export interface PokerTurn {
  playerId: string;
  /** What calling costs you now (0 means you can check). */
  toCall: number;
  /** The least you can bet or raise to, and the most (all in). Null when you can only call or fold. */
  minTo: number | null;
  maxTo: number;
}

export interface HoldemView extends TableCommon {
  game: 'holdem';
  street: Street;
  /** Up to five community cards. */
  board: Card[];
  /** The main pot first, then side pots; bets still in front of players aren't in them yet. */
  pots: Pot[];
  blinds: { small: number; big: number };
  buyIn: { min: number; max: number };
  seats: number;
  /** Seats of the dealer button and the blinds this hand. */
  button: number | null;
  smallBlind: number | null;
  bigBlind: number | null;
  turn: PokerTurn | null;
  players: HoldemPlayerView[];
  hand: number;
}

/** The felt's two printed lines at a Hold'em table. */
export function holdemPrint(view: Pick<HoldemView, 'blinds' | 'buyIn'>): readonly [string, string] {
  const $ = (n: number) => `$${n.toLocaleString('en-US')}`;
  return [`No-limit Hold'em`, `Blinds ${$(view.blinds.small)}/${$(view.blinds.big)} · Buy in ${$(view.buyIn.min)} to ${$(view.buyIn.max)}`];
}

/** Everything in the middle: the pots plus the bets in front of players. */
export function potTotal(view: HoldemView) {
  return view.pots.reduce((s, p) => s + p.amount, 0) + view.players.reduce((s, p) => s + p.bet, 0);
}

/** How a last action reads on a name plate. */
export function actionLabel(a: LastAction): string {
  const amt = a.amount !== undefined ? `$${a.amount.toLocaleString()}` : '';
  switch (a.kind) {
    case 'fold':
      return 'Folded';
    case 'check':
      return 'Checked';
    case 'call':
      return `Called ${amt}`;
    case 'bet':
      return `Bet ${amt}`;
    case 'raise':
      return `Raised to ${amt}`;
    case 'allin':
      return 'All in';
    case 'smallBlind':
      return `Small blind ${amt}`;
    case 'bigBlind':
      return `Big blind ${amt}`;
  }
}

/** The stakes a Hold'em table can be opened at (docs/casino-plan.md: $1/$2 and $5/$10). */
export const STAKES = [
  { id: '1-2', small: 1, big: 2 },
  { id: '5-10', small: 5, big: 10 },
] as const;
export type StakesId = (typeof STAKES)[number]['id'];

export const stakesLabel = (s: { small: number; big: number }) => `$${s.small}/$${s.big}`;

/*
 * The deal, as a poker dealer does it: one card at a time off the deck, starting with the player
 * left of the button and going round the table twice. Before the flop, the turn and the river the
 * dealer burns a card, then deals the street. The table draws it at this pace, and the server
 * holds the first turn until the last hole card has landed.
 */

/** Between one card leaving the deck and the next. Blackjack deals at the same pace (server/room.ts). */
export const DEAL_STEP = 170;
/** A card's flight from the deck to its place (src/components/Card.tsx). */
export const DEAL_FLIGHT = 460;

/** From the first hole card leaving the deck to the last one landing, for `players` dealt in. */
export const dealTime = (players: number) => (2 * players - 1) * DEAL_STEP + DEAL_FLIGHT;

/**
 * When each player's hole cards leave the deck, in ms from the start of the deal: the first card
 * to the player left of the button, round the table, then the second cards the same way.
 */
export function holeCardDelays(view: Pick<HoldemView, 'players' | 'button' | 'seats'>): Map<string, [number, number]> {
  const dealt = view.players.filter((p) => p.cards.length > 0);
  const button = view.button ?? 0;
  // Seats after the button come first; the button itself is dealt last.
  const order = dealt.sort((a, b) => ((a.seat - button - 1 + view.seats) % view.seats) - ((b.seat - button - 1 + view.seats) % view.seats));
  return new Map(order.map((p, i) => [p.id, [i * DEAL_STEP, (order.length + i) * DEAL_STEP]]));
}
