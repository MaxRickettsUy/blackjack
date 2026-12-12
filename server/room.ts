import { randomInt } from 'node:crypto';
import type {
  Action,
  ActionOptions,
  Card,
  HandStatus,
  HandView,
  Outcome,
  Phase,
  PlayerStats,
  PlayerView,
  PublicCard,
  RebetSize,
  BlackjackView,
  Rules,
} from '../shared/types.ts';
import { rebetAmount } from '../shared/types.ts';
import { type SideBets, type SideResult, SIDE_INFO, judgeBust, judgeLadies, judgePairs, sideProblem, sideTotal } from '../shared/sidebets.ts';
import { Shoe, cardValue, handValue, isNatural } from './cards.ts';
import { type Npc, newNpc, npcBankroll, npcBet, npcPlay, npcSides, npcTakesInsurance, npcThinkMs } from './npc.ts';
import { DEAL_STEP } from '../shared/holdem.ts';
import { themeMinBet } from '../shared/themes.ts';
import { GameError, NO_TIMERS, type Seat, Table, type Vacate, newId } from './table.ts';
import type { Wallets } from './wallets.ts';

export { GameError, NO_TIMERS, isGameError } from './table.ts';

import { RULES } from './rules.ts';

export { RULES };

const TIMING = {
  deal: DEAL_STEP, // between cards on the deal (and hits): the same pace as Hold'em's
  dealer: 750, // between dealer draws
  betCountdown: 20_000, // after the first player is ready
  turn: 30_000,
  turnAway: 6_000, // when the player whose turn it is has disconnected
  insurance: 12_000,
  settle: 5_500,
};


const MAX_HANDS = 4;
const HISTORY = 80;
/** How many of a player's latest rounds the tracker over their seat shows. */
const RECENT = 10;

interface Hand {
  id: string;
  cards: Card[];
  bet: number;
  status: HandStatus;
  fromSplit: boolean;
  splitAces: boolean;
  outcome: Outcome | null;
  net: number | null;
}

/** Someone at a blackjack table: the shared seat (server/table.ts) and their game. */
export interface Player extends Seat {
  bet: number;
  ready: boolean;
  insurance: number | null;
  insuranceDecided: boolean;
  hands: Hand[];
  lastNet: number | null;
  lastBet: number | null;
  rebet: boolean;
  /** ...at last round's bet, half it, or double it. */
  rebetSize: RebetSize;
  /** Ran out of time on a hand this round, so probably not at the screen. */
  timedOut: boolean;
  /** Set for house NPCs: their blackjack personality. */
  npc: Npc | null;
  /**
   * The buy-in they chose to bring to this table (null: their whole bankroll), and the chips they
   * have left from it. Bets are capped by the stack; wins and losses move bankroll and stack alike.
   */
  stackLimit: number | null;
  stack: number;
  /** Side bets for the coming round, left down between rounds like the main bet. */
  sides: SideBets;
  /** This round's side bets still waiting to be settled (refunded if the server restarts). */
  riding: SideBets;
  /** The side bets of the last round dealt, for Same bet. */
  lastSides: SideBets;
  sideResults: SideResult[];
  /** Each round's net since they last sat down, newest last (the latest RECENT), for the tracker over their seat. */
  recent: number[];
}

/** What survives a server restart: who sat where. Their money is saved in their wallet. */
export interface RoomSnapshot {
  /** Missing in saves from before the casino had more than one game: those are blackjack. */
  game?: 'blackjack';
  code: string;
  /** The look its opener chose, if any. */
  look?: string | null;
  round: number;
  /** Listed in the lobby. Missing in saves from before tables were listed: those stay private. */
  public?: boolean;
  players: {
    token: string;
    id: string;
    name: string;
    seat: number | null;
    bet: number;
    /** Side bets down for the next round. Missing in saves from before side bets. */
    sides?: SideBets;
    /** Their chosen buy-in at this table and the chips left from it (stakes in play refunded). */
    stackLimit?: number | null;
    stack?: number;
    /** Their latest rounds' nets since they sat down. Missing in saves from before the tracker. */
    recent?: number[];
    /** Older saves kept money per table; these are read once to open wallets, then dropped. */
    bankroll?: number;
    history?: number[];
    stats?: PlayerStats;
  }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A blackjack table. Seating, NPCs coming and going, and the lobby are shared (server/table.ts). */
export class Room extends Table<Player, Npc> {
  readonly game = 'blackjack' as const;
  phase: Phase = 'betting';
  round = 0;
  /** This table's rules: the house rules, with a themed table's own minimum bet. */
  readonly rules: Rules;

  private shoe = new Shoe(RULES.decks);
  private shuffledRound = 0;
  private dealer: Card[] = [];
  private holeRevealed = false;
  private turn: { token: string; hand: number } | null = null;
  private busy = false;
  private insuranceDone: (() => void) | null = null;
  private npcTimer: NodeJS.Timeout | null = null;

  constructor(
    code: string,
    private readonly onChange: (room: Room) => void,
    wallets: Wallets,
    /** A look from the opener's collection; the stakes still come from the code alone. */
    look: string | null = null,
  ) {
    super(code, wallets, { seats: RULES.seats, startingBankroll: RULES.startingBankroll }, look);
    this.rules = { ...RULES, minBet: themeMinBet(code) ?? RULES.minBet };
  }

  // ─── The shared table's hooks (server/table.ts) ────────────────────────

  protected get betweenHands() {
    return this.phase === 'betting';
  }

  protected newPlayer(seat: Seat & { npc: Npc | null }): Player {
    return {
      ...seat,
      bet: 0,
      ready: false,
      insurance: null,
      insuranceDecided: false,
      hands: [],
      lastNet: null,
      lastBet: null,
      rebet: false,
      rebetSize: 'same',
      timedOut: false,
      stackLimit: null,
      stack: 0,
      sides: {},
      riding: {},
      lastSides: {},
      sideResults: [],
      recent: [],
    };
  }

  /** A fresh tracker each time they sit down. */
  protected onSit(p: Player) {
    p.recent = [];
  }

  protected newNpc(taken: Set<string>) {
    return newNpc(taken);
  }

  protected vacate(p: Player, why: Vacate) {
    p.ready = false;
    if (why === 'bumped') return; // their bet stays in the circle for when they're back
    p.bet = 0;
    p.sides = {};
    if (why === 'away') p.rebet = false;
  }

  protected leaveMidHand(p: Player) {
    // Keep the hands in play until settlement; stand whatever is still live.
    p.leaving = true;
    p.ready = false;
    if (this.phase === 'insurance' && !p.insuranceDecided) this.decideInsurance(p, false);
    if (this.turn?.token === p.token && !this.busy) this.autoStand();
  }

  protected onAway(p: Player) {
    if (this.turn?.token === p.token && this.deadline && !this.busy) {
      this.setDeadline(Math.min(this.deadline - Date.now(), TIMING.turnAway), () => this.autoStand());
    }
    if (this.phase === 'betting') this.maybeStart();
    if (this.phase === 'insurance') this.checkInsurance();
  }

  protected onSeated() {
    this.npcBets();
  }

  protected onSeatsChanged() {
    this.maybeStart();
  }

  protected changed() {
    this.onChange(this);
  }

  /** What a player can bet with at this table: their stack if they set one, else their bankroll. */
  private funds(p: Player) {
    return p.stackLimit === null ? p.wallet.bankroll : Math.min(p.stack, p.wallet.bankroll);
  }

  /** Money in or out at this table: always the bankroll, and the stack along with it. */
  private pay(p: Player, amount: number) {
    p.wallet.bankroll += amount;
    if (p.stackLimit !== null) p.stack += amount;
  }

  /** The buy-in amounts a player can choose to bring to a table. */
  static readonly STACKS = [100, 250, 500, 1000] as const;

  /**
   * Bring only `limit` to this table (null: the whole bankroll). Not mid-hand. The stack starts
   * full, or as much of it as the bankroll covers.
   */
  setStack(token: string, limit: number | null) {
    const p = this.seated(token);
    if (p.inRound) throw new GameError('Change your table stack between hands.');
    if (limit !== null && !(Room.STACKS as readonly number[]).includes(limit)) throw new GameError("That isn't one of the stack sizes.");
    if (limit !== null && limit < this.rules.minBet) throw new GameError(`Your stack has to cover the $${this.rules.minBet} minimum here.`);
    p.stackLimit = limit;
    p.stack = limit === null ? 0 : Math.min(limit, p.wallet.bankroll);
    if (p.bet > this.funds(p)) {
      p.bet = 0;
      p.ready = false;
    }
    this.emit();
  }

  /** Refill a spent table stack from the bankroll, back to the amount chosen. */
  reload(token: string) {
    const p = this.seated(token);
    if (p.stackLimit === null) throw new GameError("You're playing with your whole bankroll.");
    if (p.inRound) throw new GameError('Wait for this round to finish.');
    if (p.stack >= this.rules.minBet) throw new GameError('Reload once your stack runs below the minimum bet.');
    if (p.wallet.bankroll < this.rules.minBet) throw new GameError('Your bankroll is too low to reload. Rebuy first.');
    p.stack = Math.min(p.stackLimit, p.wallet.bankroll);
    this.addLog(`${p.name} reloaded $${fmt(p.stack)}`, 'info');
    this.emit();
  }

  // ─── Betting ───────────────────────────────────────────────────────────

  setBet(token: string, amount: number) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('Bets are closed until this round ends.');
    if (!Number.isFinite(amount) || amount < 0 || amount % 1 !== 0) throw new GameError('Bets are whole dollars.');
    if (amount > this.rules.maxBet) throw new GameError(`The table maximum is $${this.rules.maxBet.toLocaleString()}.`);
    if (amount + sideTotal(p.sides) > this.funds(p))
      throw new GameError(p.stackLimit === null ? "You don't have that much in your bankroll." : "That's more than your table stack.");
    p.bet = amount;
    if (amount < this.rules.minBet) p.ready = false;
    this.maybeStart();
    this.emit();
  }

  setReady(token: string, ready: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('This round has already been dealt.');
    if (ready && p.bet < this.rules.minBet) throw new GameError(`Place at least $${this.rules.minBet} to be dealt in.`);
    if (ready && p.bet + sideTotal(p.sides) > this.funds(p))
      throw new GameError(p.stackLimit === null ? "You don't have that much in your bankroll." : "That's more than your table stack.");
    p.ready = ready;
    this.maybeStart();
    this.emit();
  }

  /**
   * A side bet's stake for the coming round (shared/sidebets.ts), 0 to take it off. It plays only
   * with a main bet, and the two together have to fit in your bankroll or table stack.
   */
  setSide(token: string, kind: unknown, amount: unknown) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('Bets are closed until this round ends.');
    const problem = sideProblem(kind, amount);
    if (problem) throw new GameError(problem);
    const k = kind as keyof SideBets;
    const next = { ...p.sides, [k]: amount as number };
    if (!next[k]) delete next[k];
    if (p.bet + sideTotal(next) > this.funds(p))
      throw new GameError(p.stackLimit === null ? "You don't have that much in your bankroll." : "That's more than your table stack.");
    p.sides = next;
    this.emit();
  }

  /** A ready player skips the betting countdown; anyone still betting sits this round out. */
  dealNow(token: string) {
    const p = this.seated(token);
    if (this.phase !== 'betting' || this.busy || !this.deadline) return;
    if (!p.ready) throw new GameError('Place your bet and deal yourself in first.');
    this.addLog(`${p.name} skipped the countdown`, 'info');
    void this.startRound();
  }

  /**
   * While a round settles, choose to go again without pressing "Deal me in": at last round's bet,
   * half it or double it.
   */
  setRebet(token: string, on: boolean, size: RebetSize = 'same') {
    const p = this.seated(token);
    if (this.phase !== 'settling') throw new GameError('You can only choose that while a round is ending.');
    if (on && !this.canRebet(p, size)) {
      throw new GameError(
        size === 'double'
          ? "You can't cover double last round's bet."
          : size === 'half'
            ? `Half last round's bet is under the $${this.rules.minBet} minimum.`
            : "You can't cover last round's bet.",
      );
    }
    p.rebet = on;
    p.rebetSize = on ? size : 'same';
    this.emit();
  }

  /** Whether last round's bet, resized, is a bet you can make now. */
  private canRebet(p: Player, size: RebetSize = 'same') {
    if (p.lastBet === null) return false;
    const bet = rebetAmount(p.lastBet, size);
    return bet >= this.rules.minBet && bet <= this.rules.maxBet && bet + sideTotal(p.lastSides) <= this.funds(p);
  }

  /** A buyback's winnings refill a table stack too. */
  protected onBuyback(p: Player) {
    if (p.stackLimit !== null) p.stack = Math.min(p.stackLimit, p.wallet.bankroll);
  }

  private maybeStart() {
    if (this.phase !== 'betting' || this.busy) return;
    const seated = this.seatedPlayers();
    const ready = seated.filter((p) => p.ready);
    const waiting = seated.filter((p) => !p.ready && p.sockets > 0);
    // NPCs bet as soon as betting opens, but a round only starts for a person.
    if (!ready.some((p) => !p.npc)) {
      this.clearTimer();
      return;
    }
    if (waiting.length === 0) {
      void this.startRound();
      return;
    }
    if (!this.deadline && !NO_TIMERS) this.setDeadline(TIMING.betCountdown, () => void this.startRound());
  }

  // ─── The round ─────────────────────────────────────────────────────────

  private async startRound() {
    if (this.phase !== 'betting' || this.busy) return;
    const players = this.seatedPlayers().filter((p) => p.ready && p.bet >= this.rules.minBet && p.bet + sideTotal(p.sides) <= this.funds(p));
    if (players.length === 0) return;
    this.clearTimer();
    this.busy = true;

    if (this.shoe.pastCut) {
      this.shoe = new Shoe(RULES.decks);
      this.shuffledRound = this.round + 1;
      this.addLog('The dealer shuffled a fresh shoe', 'info');
    }
    this.round++;
    this.phase = 'dealing';
    this.dealer = [];
    this.holeRevealed = false;
    for (const p of this.players.values()) {
      p.ready = false;
      p.hands = [];
      p.lastNet = null;
      p.rebet = false;
      p.rebetSize = 'same';
      p.timedOut = false;
      p.insurance = null;
      p.insuranceDecided = false;
      p.inRound = false;
      p.riding = {};
      p.sideResults = [];
    }
    for (const p of players) {
      // The side bets go down with the main bet, and are settled on their own.
      this.pay(p, -(p.bet + sideTotal(p.sides)));
      p.riding = { ...p.sides };
      p.lastSides = { ...p.sides };
      p.lastBet = p.bet;
      p.hands = [this.newHand(p.bet)];
      p.inRound = true;
    }
    this.emit();
    await sleep(TIMING.deal);

    for (let pass = 0; pass < 2; pass++) {
      for (const p of players) {
        p.hands[0].cards.push(this.shoe.draw());
        this.emit();
        await sleep(TIMING.deal);
      }
      this.dealer.push(this.shoe.draw());
      this.emit();
      await sleep(TIMING.deal);
    }
    for (const p of players) {
      if (isNatural(p.hands[0].cards)) p.hands[0].status = 'blackjack';
    }

    const up = this.dealer[0];
    if (up.rank === 'A') {
      this.phase = 'insurance';
      for (const p of players) p.insurance = null;
      for (const p of players) {
        if (p.npc) this.decideInsurance(p, npcTakesInsurance(p.npc) && this.funds(p) >= p.hands[0].bet / 2);
      }
      const done = new Promise<void>((resolve) => (this.insuranceDone = resolve));
      this.busy = false;
      if (!NO_TIMERS) this.setDeadline(TIMING.insurance, () => this.closeInsurance());
      this.checkInsurance();
      this.emit();
      await done;
      this.busy = true;
    }

    if (cardValue(up.rank) >= 10 || up.rank === 'A') {
      if (isNatural(this.dealer)) {
        this.holeRevealed = true;
        this.phase = 'dealer';
        this.addLog('Dealer has blackjack', 'lose');
        this.settleDealtSides();
        this.emit();
        await sleep(TIMING.dealer * 1.4);
        this.settle();
        return;
      }
      if (up.rank === 'A') this.addLog('Dealer checked: no blackjack', 'info');
    }

    // Whether the dealer has blackjack is known now, which Lucky Ladies' top prize needs.
    this.settleDealtSides();
    this.phase = 'playing';
    this.busy = false;
    await this.nextTurn(null);
  }

  /** Settles one side bet: pays what it won, and records how it went. */
  private settleSide(p: Player, kind: keyof SideBets, pays: number, label: string) {
    const bet = p.riding[kind];
    if (!bet) return;
    delete p.riding[kind];
    const back = pays > 0 ? bet * (pays + 1) : 0;
    this.pay(p, back);
    p.sideResults.push({ kind, bet, net: back - bet, label });
    if (back > 0) this.addLog(`${p.name}'s ${SIDE_INFO[kind].name}: ${label.toLowerCase()}, won $${fmt(back - bet)}`, 'win');
  }

  /** Perfect Pairs and Lucky Ladies, on everyone's first two cards, once the dealer has checked. */
  private settleDealtSides() {
    const dealerBJ = isNatural(this.dealer);
    for (const p of this.roundPlayers()) {
      const [a, b] = p.hands[0].cards;
      if (p.riding.pairs) {
        const o = judgePairs(a, b);
        this.settleSide(p, 'pairs', o.pays, o.label);
      }
      if (p.riding.ladies) {
        const o = judgeLadies(a, b, dealerBJ);
        this.settleSide(p, 'ladies', o.pays, o.label);
      }
    }
  }

  private checkInsurance() {
    if (this.phase !== 'insurance') return;
    const pending = this.roundPlayers().filter((p) => !p.insuranceDecided && p.sockets > 0 && !p.leaving);
    if (pending.length === 0) this.closeInsurance();
  }

  private closeInsurance() {
    if (this.phase !== 'insurance') return;
    for (const p of this.roundPlayers()) {
      if (!p.insuranceDecided) {
        p.insurance = 0;
        p.insuranceDecided = true;
      }
    }
    this.clearTimer();
    const done = this.insuranceDone;
    this.insuranceDone = null;
    done?.();
  }

  insurance(token: string, take: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'insurance' || !p.inRound) throw new GameError('Insurance is only offered when the dealer shows an ace.');
    if (p.insuranceDecided) throw new GameError('You already decided on insurance.');
    this.decideInsurance(p, take);
    this.checkInsurance();
    this.emit();
  }

  private decideInsurance(p: Player, take: boolean) {
    const cost = p.hands[0].bet / 2;
    if (take && this.funds(p) < cost) throw new GameError(`Insurance costs $${fmt(cost)} and your bankroll is short.`);
    p.insuranceDecided = true;
    p.insurance = take ? cost : 0;
    if (take) {
      this.pay(p, -cost);
      this.addLog(`${p.name} took insurance`, 'info');
    }
  }

  /** Move to the next hand that still needs a decision, or to the dealer. */
  private async nextTurn(from: { token: string; hand: number } | null) {
    this.clearTimer();
    const order = this.roundPlayers();
    let started = from === null;
    for (const p of order) {
      for (let h = 0; h < p.hands.length; h++) {
        if (!started) {
          if (p.token === from!.token && h === from!.hand) started = true;
          continue;
        }
        const hand = p.hands[h];
        if (hand.status !== 'playing') continue;
        this.turn = { token: p.token, hand: h };
        // The second hand of a split gets its second card only when it's played.
        if (hand.cards.length === 1) {
          this.busy = true;
          this.emit();
          await sleep(TIMING.deal);
          hand.cards.push(this.shoe.draw());
          this.busy = false;
          if (handValue(hand.cards).total === 21) {
            hand.status = 'stood';
            this.emit();
            await sleep(TIMING.deal);
            continue;
          }
        }
        if (p.leaving) {
          hand.status = 'stood';
          continue;
        }
        this.setDeadline(p.sockets > 0 ? TIMING.turn : TIMING.turnAway, () => this.turnTimeUp());
        this.emit();
        if (p.npc) this.npcTurn(p);
        return;
      }
    }
    this.turn = null;
    await this.runDealer();
  }

  /** The turn clock ran out: stand the hand, or with timers off, start the clock again. */
  private turnTimeUp() {
    const p = this.turn ? this.players.get(this.turn.token) : undefined;
    if (NO_TIMERS && p && !p.npc && p.sockets > 0 && this.phase === 'playing' && !this.busy) {
      this.setDeadline(TIMING.turn, () => this.turnTimeUp());
      return;
    }
    this.autoStand();
  }

  private autoStand() {
    if (this.phase !== 'playing' || !this.turn || this.busy) return;
    const p = this.players.get(this.turn.token);
    if (!p) return;
    const hand = p.hands[this.turn.hand];
    if (hand.status === 'playing') {
      hand.status = 'stood';
      if (p.sockets > 0 && !p.leaving) this.addLog(`${p.name} ran out of time and stood`, 'info');
      p.timedOut = true;
    }
    void this.nextTurn(this.turn);
  }

  private options(p: Player, hand: Hand): ActionOptions {
    const two = hand.cards.length === 2;
    return {
      hit: !hand.splitAces,
      stand: true,
      double: two && !hand.splitAces && this.funds(p) >= hand.bet,
      split:
        two &&
        cardValue(hand.cards[0].rank) === cardValue(hand.cards[1].rank) &&
        p.hands.length < MAX_HANDS &&
        !hand.splitAces &&
        this.funds(p) >= hand.bet,
      surrender: two && !hand.fromSplit && p.hands.length === 1,
    };
  }

  async act(token: string, action: Action) {
    const p = this.seated(token);
    if (this.phase !== 'playing' || !this.turn || this.turn.token !== token) throw new GameError("It isn't your turn.");
    if (this.busy) throw new GameError('Hold on, the dealer is still dealing.');
    const at = this.turn;
    const hand = p.hands[at.hand];
    const can = this.options(p, hand);
    if (!can[action]) throw new GameError(`You can't ${action} this hand.`);
    this.clearTimer();
    this.busy = true;
    try {
      switch (action) {
        case 'hit': {
          hand.cards.push(this.shoe.draw());
          const { total } = handValue(hand.cards);
          if (total > 21) hand.status = 'bust';
          else if (total === 21) hand.status = 'stood';
          break;
        }
        case 'stand':
          hand.status = 'stood';
          break;
        case 'double': {
          this.pay(p, -hand.bet);
          hand.bet *= 2;
          hand.cards.push(this.shoe.draw());
          hand.status = handValue(hand.cards).total > 21 ? 'bust' : 'doubled';
          this.addLog(`${p.name} doubled down`, 'info');
          break;
        }
        case 'surrender':
          hand.status = 'surrendered';
          this.addLog(`${p.name} surrendered`, 'info');
          break;
        case 'split': {
          const aces = hand.cards[0].rank === 'A';
          this.pay(p, -hand.bet);
          const second: Hand = { ...this.newHand(hand.bet), cards: [hand.cards[1]], fromSplit: true, splitAces: aces };
          hand.cards = [hand.cards[0]];
          hand.fromSplit = true;
          hand.splitAces = aces;
          p.hands.splice(at.hand + 1, 0, second);
          this.addLog(`${p.name} split ${aces ? 'aces' : 'a pair'}`, 'info');
          this.emit();
          await sleep(TIMING.deal);
          hand.cards.push(this.shoe.draw());
          if (aces) {
            // Split aces get one card each and no more.
            this.emit();
            await sleep(TIMING.deal);
            second.cards.push(this.shoe.draw());
            hand.status = 'stood';
            second.status = 'stood';
          } else if (handValue(hand.cards).total === 21) {
            hand.status = 'stood';
          }
          break;
        }
      }
      if (hand.status === 'playing' && p.leaving) hand.status = 'stood';
      this.emit();
      if (hand.status === 'playing') {
        // Clear busy before emitting, or clients get an all-false options set
        // and the action buttons stay disabled until the turn times out.
        this.busy = false;
        this.setDeadline(p.npc ? TIMING.turnAway : TIMING.turn, () => this.turnTimeUp());
        this.emit();
        if (p.npc) this.npcTurn(p);
        return;
      }
      await sleep(TIMING.deal);
    } finally {
      this.busy = false;
    }
    await this.nextTurn(at);
  }

  private async runDealer() {
    this.busy = true;
    this.phase = 'dealer';
    this.holeRevealed = true;
    this.emit();
    await sleep(TIMING.dealer);
    // The dealer plays out the hand if anyone's hand is still live, or anyone has Bust It riding on it.
    const live = this.roundPlayers().some((p) => p.hands.some((h) => h.status === 'stood' || h.status === 'doubled') || !!p.riding.bust);
    if (live) {
      // Dealer stands on all 17s, soft ones included.
      while (handValue(this.dealer).total < 17) {
        this.dealer.push(this.shoe.draw());
        this.emit();
        await sleep(TIMING.dealer);
      }
    }
    this.settle();
  }

  private settle() {
    this.phase = 'settling';
    this.turn = null;
    this.holeRevealed = true;
    const dealer = handValue(this.dealer);
    const dealerBJ = isNatural(this.dealer);
    const dealerBust = dealer.total > 21;
    if (dealerBust) this.addLog(`Dealer busts with ${dealer.total}`, 'win');
    else if (!dealerBJ) this.addLog(`Dealer stands on ${dealer.total}`, 'info');

    for (const p of this.roundPlayers()) {
      if (p.riding.bust) {
        const o = judgeBust(this.dealer);
        this.settleSide(p, 'bust', o.pays, o.label);
      }
      // The side bets' results count in the round's result, alongside the hands and insurance.
      let net = p.sideResults.reduce((s, r) => s + r.net, 0);
      if (p.insurance && p.insurance > 0) {
        if (dealerBJ) {
          this.pay(p, p.insurance * 3);
          net += p.insurance * 2;
        } else net -= p.insurance;
      }
      for (const hand of p.hands) {
        const { total } = handValue(hand.cards);
        const natural = hand.status === 'blackjack';
        let outcome: Outcome;
        let back: number; // what goes back to the bankroll, stake included
        if (hand.status === 'surrendered') [outcome, back] = ['surrender', hand.bet / 2];
        else if (hand.status === 'bust') [outcome, back] = ['lose', 0];
        else if (dealerBJ) [outcome, back] = natural ? ['push', hand.bet] : ['lose', 0];
        else if (natural) [outcome, back] = ['blackjack', hand.bet * 2.5];
        else if (dealerBust || total > dealer.total) [outcome, back] = ['win', hand.bet * 2];
        else if (total === dealer.total) [outcome, back] = ['push', hand.bet];
        else [outcome, back] = ['lose', 0];
        hand.outcome = outcome;
        hand.net = back - hand.bet;
        this.pay(p, back);
        net += hand.net;
        p.wallet.stats.hands++;
        if (outcome === 'win' || outcome === 'blackjack') p.wallet.stats.won++;
        else if (outcome === 'push') p.wallet.stats.pushed++;
        else p.wallet.stats.lost++;
        if (outcome === 'blackjack') p.wallet.stats.blackjacks++;
      }
      p.lastNet = net;
      p.recent.push(net);
      if (p.recent.length > RECENT) p.recent.splice(0, p.recent.length - RECENT);
      p.wallet.lastSeen = Date.now();
      if (p.npc) p.npc.staying--;
      // Go again at the same stake unless they choose to change it, or seem to have walked away.
      p.rebet = p.sockets > 0 && !p.leaving && !p.timedOut && this.canRebet(p);
      p.rebetSize = 'same';
      p.wallet.stats.peak = Math.max(p.wallet.stats.peak, p.wallet.bankroll);
      p.wallet.history.push(p.wallet.bankroll);
      if (p.wallet.history.length > HISTORY) p.wallet.history.splice(0, p.wallet.history.length - HISTORY);
      const bj = p.hands.some((h) => h.outcome === 'blackjack');
      if (net > 0) this.addLog(`${p.name} ${bj ? 'hit blackjack and ' : ''}won $${fmt(net)}`, 'win');
      else if (net < 0) this.addLog(`${p.name} lost $${fmt(-net)}`, 'lose');
      else this.addLog(`${p.name} pushed`, 'push');
    }
    this.busy = false;
    this.setDeadline(TIMING.settle, () => this.resetForBetting());
    this.emit();
  }

  private resetForBetting() {
    this.clearTimer();
    this.phase = 'betting';
    this.dealer = [];
    this.holeRevealed = false;
    this.turn = null;
    for (const p of this.players.values()) {
      p.hands = [];
      p.inRound = false;
      p.ready = false;
      p.insurance = null;
      p.insuranceDecided = false;
      p.riding = {};
      // Last round's side bet results go as its cards do: the circles are fresh for new bets.
      p.sideResults = [];
      if (p.leaving) {
        p.seat = null;
        p.leaving = false;
        p.bet = 0;
        p.sides = {};
      }
      // The last bet stays in the circle, like at a real table, if it's still affordable; the side
      // bets too, if they fit beside it.
      if (p.bet > this.funds(p)) p.bet = 0;
      if (p.bet + sideTotal(p.sides) > this.funds(p)) p.sides = {};
      if (p.rebet && p.seat !== null && p.sockets > 0 && this.canRebet(p)) {
        // Resized as they chose if that still works; otherwise the same bet. Same side bets either way.
        p.bet = rebetAmount(p.lastBet!, this.canRebet(p, p.rebetSize) ? p.rebetSize : 'same');
        p.sides = { ...p.lastSides };
        p.ready = true;
      }
      p.rebet = false;
      p.rebetSize = 'same';
    }
    this.seatWaiting();
    this.manageNpcs(!this.seatedPlayers().some((p) => p.npc));
    this.npcBets();
    this.maybeStart();
    this.emit();
  }

  // ─── NPCs ──────────────────────────────────────────────────────────────

  /** NPCs bring different amounts, in keeping with how they bet (npcBankroll). */
  protected npcBankroll(npc: Npc) {
    return npcBankroll(npc, this.rules.minBet);
  }

  /** Every seated NPC places a bet for the coming round (or sits it out), buying in again if low. */
  private npcBets() {
    if (this.phase !== 'betting') return;
    for (const p of this.seatedPlayers()) {
      if (!p.npc || p.ready) continue;
      // Low on chips for their usual bet, or for this table's minimum: buy more.
      if (p.wallet.bankroll < Math.max(p.npc.unit, this.rules.minBet)) {
        p.wallet.bankroll += npcBankroll(p.npc, this.rules.minBet);
        p.wallet.stats.rebuys++;
        p.wallet.history.push(p.wallet.bankroll);
        this.addLog(`${p.name} bought more chips`, 'info');
      }
      p.bet = npcBet(p.npc, p.wallet.bankroll, p.lastNet, this.rules.minBet, this.rules.maxBet);
      p.sides = npcSides(p.npc);
      if (p.bet + sideTotal(p.sides) > p.wallet.bankroll) p.sides = {};
      p.ready = p.bet >= this.rules.minBet;
    }
  }

  /** An NPC's turn: a moment's thought, then a move in keeping with their personality. */
  private npcTurn(p: Player) {
    if (this.npcTimer) clearTimeout(this.npcTimer);
    const at = this.turn!;
    this.npcTimer = setTimeout(() => {
      this.npcTimer = null;
      const now = this.turn;
      if (this.phase !== 'playing' || this.busy || !now || now.token !== at.token || now.hand !== at.hand) return;
      const hand = p.hands[now.hand];
      const move = npcPlay(p.npc!, hand.cards, this.dealer[0], this.options(p, hand));
      this.act(p.token, move).catch(() => this.autoStand());
    }, npcThinkMs(p.npc!));
  }

  // ─── Helpers ───────────────────────────────────────────────────────────

  private newHand(bet: number): Hand {
    return { id: newId(), cards: [], bet, status: 'playing', fromSplit: false, splitAces: false, outcome: null, net: null };
  }

  private roundPlayers() {
    return this.seatedPlayers().filter((p) => p.inRound);
  }

  destroy() {
    super.destroy();
    if (this.npcTimer) clearTimeout(this.npcTimer);
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  // The same for everyone: blackjack has no hidden cards of one player's that another shouldn't see.
  view(_viewer?: string | null): BlackjackView {
    const visible: PublicCard[] = this.dealer.map((c, i) =>
      i === 1 && !this.holeRevealed ? { id: c.id, hidden: true } : c,
    );
    const shown = this.holeRevealed ? this.dealer : this.dealer.slice(0, 1);
    const dv = handValue(shown);
    const turnPlayer = this.turn ? this.players.get(this.turn.token) : undefined;

    return {
      game: 'blackjack',
      code: this.code,
      phase: this.phase,
      round: this.round,
      players: this.seatedPlayers().map((p) => this.playerView(p)),
      dealer: {
        cards: visible,
        total: shown.length ? dv.total : null,
        soft: dv.soft,
        blackjack: this.holeRevealed && isNatural(this.dealer),
      },
      turn:
        this.turn && turnPlayer && this.phase === 'playing'
          ? {
              playerId: turnPlayer.id,
              hand: this.turn.hand,
              options: this.busy
                ? { hit: false, stand: false, double: false, split: false, surrender: false }
                : this.options(turnPlayer, turnPlayer.hands[this.turn.hand]),
            }
          : null,
      deadline: this.deadline,
      shoe: { remaining: this.shoe.remaining, total: this.shoe.total, shuffledRound: this.shuffledRound },
      log: this.log,
      rules: this.rules,
      now: Date.now(),
      waiting: [...this.players.values()].filter((p) => p.waitingForSeat).map((p) => ({ id: p.id, name: p.name })),
      public: this.isPublic,
      theme: this.dressedIn,
      secret: !!this.theme,
    };
  }

  private playerView(p: Player): PlayerView {
    return {
      id: p.id,
      name: p.name,
      seat: p.seat,
      bankroll: this.funds(p),
      bank: p.wallet.bankroll,
      stackLimit: p.stackLimit,
      connected: !!p.npc || p.sockets > 0,
      npc: !!p.npc,
      emoji: p.wallet.emoji ?? null,
      bet: p.bet,
      ready: p.ready,
      insurance: p.insurance,
      insuranceDecided: p.insuranceDecided,
      hands: p.hands.map(
        (h): HandView => ({
          id: h.id,
          cards: h.cards,
          bet: h.bet,
          ...handValue(h.cards),
          status: h.status,
          outcome: h.outcome,
          net: h.net,
        }),
      ),
      lastNet: p.lastNet,
      lastBet: p.lastBet,
      rebet: p.rebet,
      rebetSize: p.rebetSize,
      history: p.wallet.history,
      stats: p.wallet.stats,
      sides: this.phase === 'betting' ? { ...p.sides } : p.inRound ? { ...p.lastSides } : {},
      sideResults: p.sideResults,
      recent: p.recent,
    };
  }

  /** Money this token has riding on a round still in play here: refunded if the server restarts. */
  stakedFor(token: string) {
    const p = this.players.get(token);
    if (!p || !p.inRound || this.phase === 'settling') return 0;
    return p.hands.reduce((sum, h) => sum + h.bet, 0) + (p.insurance ?? 0) + sideTotal(p.riding);
  }

  snapshot(): RoomSnapshot & { game: 'blackjack' } {
    return {
      game: 'blackjack',
      code: this.code,
      look: this.look,
      round: this.round,
      public: this.isPublic,
      // NPCs aren't saved: new ones wander in when people come back.
      players: [...this.players.values()]
        .filter((p) => !p.npc)
        .map((p) => ({
          token: p.token,
          id: p.id,
          name: p.name,
          seat: p.seat,
          bet: p.bet,
          sides: p.sides,
          stackLimit: p.stackLimit,
          stack: p.stackLimit === null ? 0 : p.stack + this.stakedFor(p.token),
          recent: p.recent,
        })),
    };
  }

  static restore(s: RoomSnapshot, onChange: (room: Room) => void, wallets: Wallets): Room {
    const room = new Room(s.code, onChange, wallets, s.look ?? null);
    room.round = s.round;
    room.isPublic = room.theme ? false : (s.public ?? false);
    for (const q of s.players) {
      // An older save: open the wallet from this table's bankroll. If the same player had money at
      // several tables, keep the largest.
      if (q.bankroll !== undefined && (!wallets.has(q.token) || wallets.get(q.token).bankroll < q.bankroll)) {
        wallets.put({
          token: q.token,
          bankroll: q.bankroll,
          history: q.history ?? [q.bankroll],
          stats: q.stats ?? { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: q.bankroll, rebuys: 0 },
          lastSeen: Date.now(),
        });
      }
      const wallet = wallets.get(q.token);
      wallet.name ??= q.name; // saves from before the leaderboard kept names only at tables
      room.players.set(q.token, {
        token: q.token,
        id: q.id,
        name: q.name,
        seat: q.seat,
        wallet,
        bet: Math.min(q.bet, q.stackLimit ? Math.min(q.stack ?? q.stackLimit, wallet.bankroll) : wallet.bankroll),
        sockets: 0,
        ready: false,
        insurance: null,
        insuranceDecided: false,
        hands: [],
        inRound: false,
        leaving: false,
        lastNet: null,
        lastBet: null,
        rebet: false,
        rebetSize: 'same',
        timedOut: false,
        npc: null,
        waitingForSeat: false,
        // Back after a restart: away until they reconnect, so an empty seat is freed in time.
        awaySince: Date.now(),
        stackLimit: q.stackLimit ?? null,
        stack: q.stackLimit ? Math.min(q.stack ?? q.stackLimit, wallet.bankroll) : 0,
        sides: q.sides ?? {},
        riding: {},
        lastSides: {},
        sideResults: [],
        recent: Array.isArray(q.recent) ? q.recent.filter((n) => typeof n === 'number').slice(-RECENT) : [],
      });
    }
    return room;
  }
}

export function fmt(n: number) {
  return n % 1 === 0 ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function newCode(taken: (code: string) => boolean): string {
  // Tables are capped far below the ~330,000 possible codes, so a free one turns up within a few
  // tries; the bound just guarantees this can never spin forever.
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
    if (!taken(code)) return code;
  }
  throw new GameError('Could not find a free table code. Try again in a moment.');
}
