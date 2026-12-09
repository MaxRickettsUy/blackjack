import { randomInt } from 'node:crypto';
import type { LastAction, PokerAction, PokerTurn, Street } from '../../shared/holdem.ts';
import { type HandRank, bestHand, buildPots, splitPot } from '../../shared/poker.ts';
import type { Card, Rank, Suit } from '../../shared/types.ts';
import { GameError, newId } from '../table.ts';

/**
 * One hand of no-limit Texas Hold'em, start to finish, with no clocks and no network: the table
 * (server/holdem/room.ts) deals it a step at a time and shows it. The rules (docs/casino-plan.md,
 * 2.1): blinds, then four betting rounds; a raise at least the size of the last bet or raise; an
 * all-in short of that doesn't reopen the betting for players who've acted; an uncalled bet goes
 * back; side pots for every all-in; heads-up, the button posts the small blind and acts first
 * before the flop, last after it. Every chip is accounted for: stacks plus chips put in never
 * change during a hand.
 */

const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

/** A shuffled deck. Ids are random, so a face-down card's id says nothing about it. */
export function shuffledDeck(): Card[] {
  const deck = SUITS.flatMap((suit) => RANKS.map((rank): Card => ({ id: newId(), rank, suit })));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export interface HandSeat {
  id: string;
  seat: number;
  stack: number;
}

export interface HandPlayer {
  id: string;
  seat: number;
  stack: number;
  hole: Card[];
  /** Chips put in on this betting round. */
  bet: number;
  /** Chips put in over the whole hand. */
  put: number;
  folded: boolean;
  allIn: boolean;
  /** Has acted since the betting was last opened (a full bet or raise reopens it for everyone else). */
  acted: boolean;
  last: LastAction | null;
  /** Their best hand, once shown at showdown. */
  best: HandRank | null;
  /** Chips won from the pots this hand. */
  won: number;
}

/** What the table does next: wait for someone to act, deal the next street, show down, or nothing. */
export type HandStep = 'act' | 'deal' | 'showdown' | 'done';

export class HoldemHand {
  readonly players: HandPlayer[];
  street: Street = 'preflop';
  board: Card[] = [];
  /** The highest bet this round, and the size of the last full bet or raise (the least a raise adds). */
  currentBet = 0;
  lastRaise: number;
  /** Index of the player to act, or null between betting rounds. */
  private turn: number | null = null;
  readonly button: number;
  readonly smallBlind: number;
  readonly bigBlind: number;
  /** The last player to bet or raise on the river, who shows first. */
  private aggressor: number | null = null;
  finished = false;
  /** Who won without a showdown, when everyone else folded. */
  uncontested = false;
  /** Things worth saying in the table's log, oldest first; the table takes them as they come. */
  readonly events: string[] = [];

  constructor(
    seats: HandSeat[],
    buttonSeat: number,
    readonly blinds: { small: number; big: number },
    private readonly deck: Card[] = shuffledDeck(),
  ) {
    if (seats.length < 2) throw new GameError('A hand needs at least two players.');
    this.players = [...seats]
      .sort((a, b) => a.seat - b.seat)
      .map((s) => ({ ...s, hole: [], bet: 0, put: 0, folded: false, allIn: false, acted: false, last: null, best: null, won: 0 }));
    this.button = this.players.findIndex((p) => p.seat === buttonSeat);
    if (this.button < 0) throw new GameError('The button has to be at a seat in the hand.');
    const n = this.players.length;
    this.smallBlind = n === 2 ? this.button : (this.button + 1) % n;
    this.bigBlind = (this.smallBlind + 1) % n;
    this.lastRaise = blinds.big;

    this.post(this.smallBlind, blinds.small, 'smallBlind');
    this.post(this.bigBlind, blinds.big, 'bigBlind');
    this.currentBet = blinds.big;
    // Two cards each, one at a time, starting left of the button.
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i <= n; i++) this.players[(this.button + i) % n].hole.push(this.draw());
    // Preflop the first to act is left of the big blind (heads-up, the button).
    this.turn = this.nextToAct(this.bigBlind);
    if (this.turn === null) this.closeRound();
  }

  // ─── Reading the hand ──────────────────────────────────────────────────

  get toAct(): HandPlayer | null {
    return this.turn === null ? null : this.players[this.turn];
  }

  /** What happens next, for the table to drive. */
  get step(): HandStep {
    if (this.finished) return 'done';
    if (this.turn !== null) return 'act';
    return this.street === 'river' || this.board.length === 5 ? 'showdown' : 'deal';
  }

  /** Everything in the middle: chips put in, including this round's bets. */
  get potTotal() {
    return this.players.reduce((s, p) => s + p.put, 0);
  }

  /** The pots as they stand (bets this round not yet included), for showing. */
  pots() {
    return buildPots(this.players.map((p) => ({ id: p.id, amount: p.put - p.bet, folded: p.folded })));
  }

  /** Your options when it's your turn, or null when it isn't. */
  options(id: string): PokerTurn | null {
    const p = this.toAct;
    if (!p || p.id !== id) return null;
    const toCall = Math.min(this.currentBet - p.bet, p.stack);
    const maxTo = p.bet + p.stack;
    // A raise is open to you unless you've acted and the betting wasn't reopened, or you can't
    // put in more than a call.
    const canRaise = !p.acted && maxTo > this.currentBet;
    const minTo = canRaise ? Math.min(this.currentBet + this.lastRaise, maxTo) : null;
    return { playerId: id, toCall, minTo, maxTo };
  }

  // ─── Acting ────────────────────────────────────────────────────────────

  act(id: string, action: PokerAction) {
    const p = this.toAct;
    if (!p || p.id !== id) throw new GameError("It isn't your turn.");
    const opts = this.options(id)!;
    const owed = this.currentBet - p.bet;
    switch (action.kind) {
      case 'fold':
        p.folded = true;
        p.last = { kind: 'fold' };
        this.events.push(`${id} folds`);
        break;
      case 'check':
        if (owed > 0) throw new GameError(`You can't check: it's $${owed} to call.`);
        p.last = { kind: 'check' };
        break;
      case 'call': {
        if (owed <= 0) throw new GameError('There is nothing to call: check instead.');
        const amount = Math.min(owed, p.stack);
        this.pay(p, amount);
        p.last = p.allIn ? { kind: 'allin', amount: p.bet } : { kind: 'call', amount };
        break;
      }
      case 'bet':
      case 'raise':
      case 'allin': {
        const to = action.kind === 'allin' ? opts.maxTo : Math.floor(Number(action.to));
        if (!Number.isFinite(to)) throw new GameError('Say how much to bet.');
        if (to > opts.maxTo) throw new GameError("That's more than you have.");
        if (to <= this.currentBet) {
          // All in for no more than a call is a call.
          if (action.kind !== 'allin') throw new GameError(`A raise has to go above $${this.currentBet}.`);
          this.pay(p, to - p.bet);
          p.last = { kind: 'allin', amount: p.bet };
          break;
        }
        if (action.kind === 'bet' && this.currentBet > 0) throw new GameError('There is already a bet: raise instead.');
        if (action.kind === 'raise' && this.currentBet === 0) throw new GameError('There is no bet to raise: bet instead.');
        if (opts.minTo === null) throw new GameError('The betting is not open to you again: call or fold.');
        const allIn = to === opts.maxTo;
        if (to < opts.minTo && !allIn) throw new GameError(`The least you can ${this.currentBet ? 'raise to' : 'bet'} is $${opts.minTo}.`);
        const raise = to - this.currentBet;
        this.pay(p, to - p.bet);
        if (raise >= this.lastRaise) {
          // A full bet or raise: everyone else gets to act again.
          this.lastRaise = raise;
          for (const q of this.players) if (q !== p) q.acted = false;
        }
        // (An all-in for less than a full raise raises the price but reopens nothing.)
        this.currentBet = to;
        this.aggressor = this.turn;
        p.last = p.allIn ? { kind: 'allin', amount: to } : { kind: this.currentBet === raise ? 'bet' : 'raise', amount: to };
        break;
      }
      default:
        throw new GameError("That isn't a poker move.");
    }
    p.acted = true;
    this.afterAction();
  }

  // ─── Streets and the end of the hand ───────────────────────────────────

  /** Deals the next street (burning a card first) and opens its betting. */
  nextStreet() {
    if (this.step !== 'deal') throw new GameError('Not time to deal.');
    this.draw(); // burn
    const next: Record<string, [Street, number]> = { preflop: ['flop', 3], flop: ['turn', 1], turn: ['river', 1] };
    const [street, count] = next[this.street];
    for (let i = 0; i < count; i++) this.board.push(this.draw());
    this.street = street;
    this.currentBet = 0;
    this.lastRaise = this.blinds.big;
    this.aggressor = null;
    for (const p of this.players) {
      p.bet = 0;
      if (!p.folded && !p.allIn) {
        p.acted = false;
        p.last = null;
      }
    }
    // After the flop the first to act is left of the button.
    this.turn = this.nextToAct(this.button);
    if (this.turn === null) this.closeRound();
  }

  /** Shows down: every hand still in is turned up, and each pot goes to the best hand eligible for it. */
  showdown() {
    if (this.step !== 'showdown') throw new GameError('Not time for the showdown.');
    this.street = 'showdown';
    const live = this.players.filter((p) => !p.folded);
    for (const p of live) p.best = bestHand([...p.hole, ...this.board]);
    // Odd chips go to the first winners left of the button.
    const order = (ids: string[]) =>
      [...ids].sort((a, b) => this.fromButton(this.players.findIndex((p) => p.id === a)) - this.fromButton(this.players.findIndex((p) => p.id === b)));
    for (const pot of buildPots(this.players.map((p) => ({ id: p.id, amount: p.put, folded: p.folded })))) {
      const contenders = live.filter((p) => pot.eligible.includes(p.id));
      const top = Math.max(...contenders.map((p) => p.best!.score));
      const winners = order(contenders.filter((p) => p.best!.score === top).map((p) => p.id));
      for (const [id, share] of splitPot(pot.amount, winners)) {
        const w = this.players.find((p) => p.id === id)!;
        w.won += share;
        w.stack += share;
      }
    }
    for (const p of this.players) p.put = 0;
    this.finished = true;
  }

  /** Who shows first at showdown: the last to bet or raise on the river, else the first left of the button. */
  get showsFirst(): string | null {
    const live = this.players.filter((p) => !p.folded);
    if (this.aggressor !== null && !this.players[this.aggressor].folded) return this.players[this.aggressor].id;
    const n = this.players.length;
    for (let i = 1; i <= n; i++) {
      const p = this.players[(this.button + i) % n];
      if (!p.folded) return p.id;
    }
    return live[0]?.id ?? null;
  }

  // ─── Inside ────────────────────────────────────────────────────────────

  private draw(): Card {
    const c = this.deck.shift();
    if (!c) throw new Error('The deck ran out.');
    return c;
  }

  /** Seats from the button: the player left of it is 1, the button itself n. */
  private fromButton(i: number) {
    const n = this.players.length;
    return (i - this.button + n) % n || n;
  }

  private post(i: number, amount: number, kind: 'smallBlind' | 'bigBlind') {
    const p = this.players[i];
    this.pay(p, Math.min(amount, p.stack));
    p.last = p.allIn ? { kind: 'allin', amount: p.bet } : { kind, amount: p.bet };
  }

  private pay(p: HandPlayer, amount: number) {
    p.stack -= amount;
    p.bet += amount;
    p.put += amount;
    if (p.stack === 0) p.allIn = true;
  }

  private canAct = (p: HandPlayer) => !p.folded && !p.allIn;
  private needsToAct = (p: HandPlayer) => this.canAct(p) && (!p.acted || p.bet < this.currentBet);

  /** The next player after index `from` who still has to act this round, or null if the round is over. */
  private nextToAct(from: number): number | null {
    const n = this.players.length;
    // Nobody left to bet against: with no one able to act, or just one who isn't facing a bet
    // (everyone else is all in or folded), the round is over.
    const able = this.players.filter(this.canAct);
    if (able.length === 0) return null;
    if (able.length === 1 && able[0].bet >= this.currentBet) return null;
    for (let i = 1; i <= n; i++) {
      const j = (from + i) % n;
      if (this.needsToAct(this.players[j])) return j;
    }
    return null;
  }

  private afterAction() {
    const live = this.players.filter((p) => !p.folded);
    if (live.length === 1) return this.winUncontested(live[0]);
    this.turn = this.nextToAct(this.turn!);
    if (this.turn === null) this.closeRound();
  }

  /** The betting round is over: an uncalled bet goes back, and the bets join the pot. */
  private closeRound() {
    this.turn = null;
    this.returnUncalled();
  }

  /** If one player bet more than anyone else matched, the difference goes back to them. */
  private returnUncalled() {
    const sorted = [...this.players].sort((a, b) => b.bet - a.bet);
    const [top, second] = sorted;
    const extra = top.bet - (second?.bet ?? 0);
    if (extra > 0) {
      top.bet -= extra;
      top.put -= extra;
      top.stack += extra;
      top.allIn = top.stack === 0;
      this.events.push(`$${extra} uncalled returned to ${top.id}`);
    }
  }

  private winUncontested(winner: HandPlayer) {
    this.turn = null;
    this.returnUncalled();
    const total = this.players.reduce((s, p) => s + p.put, 0);
    winner.won = total;
    winner.stack += total;
    for (const p of this.players) p.put = 0;
    this.uncontested = true;
    this.finished = true;
  }
}
