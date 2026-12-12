import { type HoldemPlayerView, type HoldemView, type LastAction, type PokerAction, type Street, dealTime, stakesLabel } from '../../shared/holdem.ts';
import { describeHand } from '../../shared/poker.ts';
import type { HoldemStats, PublicCard } from '../../shared/types.ts';
import { npcName, randInt } from '../npc.ts';
import { RULES } from '../rules.ts';
import { GameError, NO_TIMERS, RECENT, type Seat, Table, type Vacate } from '../table.ts';
import type { Wallet, Wallets } from '../wallets.ts';
import { type HandPlayer, HoldemHand } from './hand.ts';
import { type PokerNpc, type Seen, decide, newPokerNpc, thinkMs } from './npc.ts';

/**
 * A Texas Hold'em table (docs/casino-plan.md, 2.2 to 2.4): six seats, no-limit, fixed blinds. It
 * seats people through the shared table (server/table.ts) and deals one hand after another with
 * the rules engine (./hand.ts), pausing between streets so the table can show them.
 *
 * Money: sitting down buys in from your bankroll (up to 100 big blinds, at least 40, or what you
 * have); those chips sit on the table, counted in your wallet's `onTables`, until you leave and
 * they go back. A hand cut off by a restart is void: everyone gets back the chips they had when it
 * started. House NPCs (./npc.ts) fill seats at busy times, as at blackjack, playing from exactly
 * what a person in their seat would see; their chips are their own, not anyone's wallet.
 */

export interface Stakes {
  small: number;
  big: number;
}

export const DEFAULT_STAKES: Stakes = { small: 1, big: 2 };

const SEATS = 6;
const TIMING = {
  nextHand: 3_000, // between one hand ending and the next being dealt
  street: 900, // before the flop, turn or river comes out
  showdown: 1_200, // before the cards are turned up
  dealt: 250, // after the last hole card lands, before the first turn
  results: 5_000, // the results stay on the table this long
  turn: 25_000, // a little less than blackjack's 30: the action goes round up to six players, four times a hand
  turnAway: 6_000, // when the player whose turn it is has disconnected
};

export interface HoldemPlayer extends Seat {
  npc: PokerNpc | null;
  /** Chips at this table, between hands. During a hand the hand holds them. */
  chips: number;
  /** Chips at the start of the hand in play: what they get back if it's voided. */
  handStart: number;
  /** Dealt out of hands until they come back (two timeouts in a row, out of chips, or by choice). */
  sittingOut: boolean;
  /** Turns in a row their clock ran out on. */
  timeouts: number;
  /** Each hand's net since they last sat down, newest last (the latest RECENT), for the tracker over their seat. */
  recent: number[];
}

/** What survives a restart: who sat where, with how many chips. A hand in play is void. */
export interface HoldemSnapshot {
  game: 'holdem';
  code: string;
  look?: string | null;
  hand: number;
  public: boolean;
  stakes: Stakes;
  button: number | null;
  /** `recent` is missing in saves from before the tracker. */
  players: { token: string; id: string; name: string; seat: number | null; chips: number; sittingOut: boolean; recent?: number[] }[];
}

const holdemStats = (w: Wallet): HoldemStats => {
  w.games ??= {};
  return (w.games.holdem ??= { hands: 0, won: 0, showdowns: 0, biggestPot: 0, net: 0 });
};

export class HoldemRoom extends Table<HoldemPlayer, PokerNpc> {
  readonly game = 'holdem' as const;
  readonly stakes: Stakes;
  /** The hand in play, or the one just finished while its results are shown. */
  private hand: HoldemHand | null = null;
  private handNumber = 0;
  /** The seat of the dealer button in the last hand dealt. */
  private button: number | null = null;
  /** True between the hand's end and the next deal: results stay up, seats can change. */
  private resting = true;
  /** The finished hand's results are on the table; the next hand comes when they clear. */
  private showingResults = false;
  /** The hole cards are still going round the table: nobody acts until they've all landed. */
  private dealing = false;
  private stepTimer: NodeJS.Timeout | null = null;

  constructor(
    code: string,
    private readonly onChange: (room: HoldemRoom) => void,
    wallets: Wallets,
    stakes: Stakes = DEFAULT_STAKES,
    /** House NPCs come and go (tests turn them off), and a look from the opener's collection. */
    options: { npcs?: boolean; look?: string | null } = {},
  ) {
    super(code, wallets, { seats: SEATS, startingBankroll: RULES.startingBankroll, npcs: options.npcs ?? true }, options.look ?? null);
    this.stakes = stakes;
  }

  /** Buy-ins run from 40 to 100 big blinds. */
  get buyIn() {
    return { min: this.stakes.big * 40, max: this.stakes.big * 100 };
  }

  // ─── The shared table's hooks ──────────────────────────────────────────

  protected get betweenHands() {
    return this.resting;
  }

  protected newPlayer(seat: Seat & { npc: PokerNpc | null }): HoldemPlayer {
    const p: HoldemPlayer = { ...seat, chips: 0, handStart: 0, sittingOut: false, timeouts: 0, recent: [] };
    // An NPC sits down with a full buy-in from their own money.
    if (p.npc) this.npcBuys(p);
    return p;
  }

  /** Poker needs opponents: at least two NPCs whenever a person sits, in seats people aren't using. */
  protected get npcFloor() {
    return 2;
  }

  protected newNpc(taken: Set<string>): { name: string; npc: PokerNpc } {
    return { name: npcName(taken), npc: newPokerNpc() };
  }

  /**
   * An NPC buys chips from their own money, which they top up when it runs low: to anywhere from
   * the least to the most a buy-in allows (40 to 100 big blinds), so every stack starts different.
   */
  private npcBuys(p: HoldemPlayer) {
    const amount = this.stakes.big * randInt(this.buyIn.min / this.stakes.big, this.buyIn.max / this.stakes.big) - p.chips;
    if (amount <= 0) return;
    if (p.wallet.bankroll < amount) p.wallet.bankroll += RULES.startingBankroll;
    p.wallet.bankroll -= amount;
    p.chips += amount;
  }

  /** Sitting down buys in: the most allowed, or the whole bankroll if that's less. */
  protected onSit(p: HoldemPlayer) {
    p.recent = []; // a fresh tracker each time they sit down
    if (p.npc || p.chips > 0) return;
    const amount = Math.min(this.buyIn.max, p.wallet.bankroll);
    if (amount < this.stakes.big) {
      p.sittingOut = true;
      this.addLog(`${p.name} needs at least $${this.stakes.big} to play`, 'info');
      return;
    }
    this.moveToTable(p, amount);
    p.sittingOut = false;
    this.addLog(`${p.name} bought in for $${amount.toLocaleString('en-US')}`, 'info');
  }

  /** Leaving a seat between hands cashes out its chips. */
  protected vacate(p: HoldemPlayer, _why: Vacate) {
    this.cashOut(p);
  }

  /** Leaving mid-hand: fold now if it's your turn, else when it comes; cash out when the hand ends. */
  protected leaveMidHand(p: HoldemPlayer) {
    p.leaving = true;
    // While the cards are going out, the fold waits for the deal (drive() folds anyone leaving).
    if (this.hand?.toAct?.id === p.id && !this.dealing) this.act(p.token, { kind: 'fold' });
  }

  protected onAway(p: HoldemPlayer) {
    // Gone mid-turn: a few seconds to come back before the clock acts for them.
    if (this.hand?.toAct?.id === p.id && this.deadline) {
      this.setDeadline(Math.min(this.deadline - Date.now(), TIMING.turnAway), () => this.timeUp());
    }
    if (this.resting) this.maybeDeal();
  }

  protected onSeated() {
    this.maybeDeal();
  }

  /** A person connecting may be what the table was waiting for to deal (NPCs sat down first). */
  protected onConnect(_p: HoldemPlayer) {
    if (this.resting) this.maybeDeal();
  }

  protected onSeatsChanged() {
    this.maybeDeal();
  }

  protected changed() {
    this.onChange(this);
  }

  /** The lobby lists a Hold'em table with its blinds. */
  listing(everything = false) {
    const l = super.listing(everything);
    return l && { ...l, stakes: stakesLabel(this.stakes) };
  }

  /** Chips held at this table: what a restart would give back (a hand in play is void). */
  chipsHeld(token: string) {
    const p = this.players.get(token);
    if (!p || p.npc) return 0;
    return p.inRound ? p.handStart : p.chips;
  }

  /** Chips on a Hold'em table aren't in the bankroll, so nothing needs refunding to it on save. */
  stakedFor(_token: string) {
    return 0;
  }

  /**
   * A buyback's winnings (the shared table puts them in your bankroll) come straight to the table
   * as chips, up to the most you can bring, and deal you back in if they cover the big blind.
   */
  protected onBuyback(p: HoldemPlayer) {
    if (p.npc || p.inRound || p.seat === null) return;
    const amount = Math.min(this.buyIn.max - p.chips, p.wallet.bankroll);
    if (amount <= 0) return;
    this.moveToTable(p, amount);
    if (p.chips >= this.stakes.big) {
      p.sittingOut = false;
      p.timeouts = 0;
    }
    this.addLog(`${p.name} bought in for $${amount.toLocaleString('en-US')}`, 'info');
    this.maybeDeal();
  }

  // ─── Money ─────────────────────────────────────────────────────────────

  private moveToTable(p: HoldemPlayer, amount: number) {
    p.wallet.bankroll -= amount;
    p.wallet.onTables = (p.wallet.onTables ?? 0) + amount;
    p.chips += amount;
  }

  private cashOut(p: HoldemPlayer) {
    if (p.npc || p.chips === 0) return;
    p.wallet.bankroll += p.chips;
    p.wallet.onTables = Math.max(0, (p.wallet.onTables ?? 0) - p.chips);
    if (!p.wallet.onTables) delete p.wallet.onTables;
    this.addLog(`${p.name} cashed out $${p.chips.toLocaleString('en-US')}`, 'info');
    p.chips = 0;
  }

  /** Between hands, top your chips back up to the most you can bring, from your bankroll. */
  topUp(token: string) {
    const p = this.seated(token);
    if (p.inRound) throw new GameError('Top up between hands.');
    const amount = Math.min(this.buyIn.max - p.chips, p.wallet.bankroll);
    if (amount <= 0) throw new GameError(p.chips >= this.buyIn.max ? "You're already at the most you can bring." : 'Your bankroll is empty.');
    this.moveToTable(p, amount);
    p.sittingOut = false;
    this.addLog(`${p.name} topped up $${amount.toLocaleString('en-US')}`, 'info');
    this.maybeDeal();
    this.emit();
  }

  /** Sit out of the coming hands, or come back. */
  setSittingOut(token: string, out: boolean) {
    const p = this.seated(token);
    if (!out && p.chips < this.stakes.big) throw new GameError('Top up before coming back in.');
    p.sittingOut = out;
    p.timeouts = 0;
    this.addLog(out ? `${p.name} is sitting out` : `${p.name} is back`, 'info');
    if (!out) this.maybeDeal();
    this.emit();
  }

  // ─── Hands ─────────────────────────────────────────────────────────────

  /** Who's dealt into the next hand: seated, with chips, and not sitting out. */
  private dealable() {
    return this.seatedPlayers().filter((p) => !p.leaving && !p.sittingOut && p.chips > 0);
  }

  /** Between hands, deal the next one soon if there are two to play and a person among them. */
  private maybeDeal() {
    // While results show, their clock leads to the next hand; nothing else may cancel it.
    if (!this.resting || this.stepTimer || this.showingResults) return;
    const players = this.dealable();
    const ready = players.length >= 2 && players.some((p) => !p.npc && p.sockets > 0);
    if (!ready) {
      this.clearTimer();
      return;
    }
    if (!this.deadline) this.setDeadline(TIMING.nextHand, () => this.deal());
  }

  private deal() {
    const players = this.dealable();
    if (!this.resting || players.length < 2) return;
    // The button moves to the next player round the table.
    const seats = players.map((p) => p.seat!);
    this.button = seats.find((s) => this.button === null || s > this.button) ?? seats[0];
    this.handNumber++;
    for (const p of this.players.values()) {
      p.inRound = false;
      p.handStart = p.chips;
    }
    for (const p of players) p.inRound = true;
    this.hand = new HoldemHand(
      players.map((p) => ({ id: p.id, seat: p.seat!, stack: p.chips })),
      this.button,
      this.stakes,
    );
    this.resting = false;
    this.addLog(`Hand ${this.handNumber}: blinds $${this.stakes.small}/$${this.stakes.big}`, 'info');
    // The table deals a card at a time (shared/holdem.ts): the first turn waits for the last one.
    this.dealing = true;
    const hand = this.hand;
    this.stepTimer = setTimeout(() => {
      this.stepTimer = null;
      this.dealing = false;
      if (this.hand !== hand) return;
      this.drive();
      this.emit();
    }, dealTime(players.length) + TIMING.dealt);
  }

  /** Moves the hand along: wait for the player to act, deal the next street, or show down. */
  private drive() {
    const hand = this.hand;
    if (!hand) return;
    this.clearStep();
    this.clearTimer();
    switch (hand.step) {
      case 'act': {
        const p = this.byId(hand.toAct!.id);
        // Someone who's left folds as soon as it's their turn.
        if (!p || p.leaving) return this.act(p?.token ?? '', { kind: 'fold' }, true);
        this.setDeadline(p.sockets > 0 || p.npc ? TIMING.turn : TIMING.turnAway, () => this.timeUp());
        if (p.npc) this.npcTurn(p, hand);
        break;
      }
      case 'deal':
        this.stepTimer = setTimeout(() => {
          this.stepTimer = null;
          hand.nextStreet();
          this.addLog(this.streetLine(hand), 'info');
          this.drive();
          this.emit();
        }, TIMING.street);
        break;
      case 'showdown':
        this.stepTimer = setTimeout(() => {
          this.stepTimer = null;
          hand.showdown();
          this.finish();
          this.emit();
        }, TIMING.showdown);
        break;
      case 'done':
        this.finish();
        break;
    }
  }

  /** A move by the player whose turn it is. */
  act(token: string, action: PokerAction, forced = false) {
    const hand = this.hand;
    const p = forced ? this.byId(hand?.toAct?.id ?? '') : this.seated(token);
    if (this.dealing) throw new GameError('Hold on, the cards are still being dealt.');
    if (!hand || !p || hand.step !== 'act' || hand.toAct?.id !== p.id) throw new GameError("It isn't your turn.");
    hand.act(p.id, action);
    if (!forced) p.timeouts = 0;
    this.addLog(this.actionLine(p, hand.players.find((q) => q.id === p.id)!.last), 'info');
    this.drive();
    this.emit();
  }

  /** What an NPC sees on their turn: what a person in their seat would, and nothing more. */
  private seenBy(hand: HoldemHand, id: string): Seen {
    const n = hand.players.length;
    const i = hand.players.findIndex((q) => q.id === id);
    const me = hand.players[i];
    const o = hand.options(id)!;
    return {
      street: hand.street,
      hole: me.hole,
      board: hand.board,
      toCall: o.toCall,
      minTo: o.minTo,
      maxTo: o.maxTo,
      currentBet: hand.currentBet,
      pot: hand.potTotal,
      bigBlind: this.stakes.big,
      stack: me.stack,
      opponents: hand.players.filter((q) => !q.folded && q.id !== id).length,
      // Seats after the button: the small blind is first, the button last.
      position: (((i - hand.button + n) % n || n) - 1) / Math.max(1, n - 1),
    };
  }

  /** An NPC's turn: a moment's thought, then their move. */
  private npcTurn(p: HoldemPlayer, hand: HoldemHand) {
    const seen = this.seenBy(hand, p.id);
    this.stepTimer = setTimeout(() => {
      this.stepTimer = null;
      if (this.hand !== hand || hand.toAct?.id !== p.id) return;
      let move: PokerAction;
      try {
        move = decide(p.npc!, seen);
        this.act(p.token, move, true);
      } catch (e) {
        // Never stall the table on a bad move: check or fold instead, and say so in the server log.
        console.error(`NPC ${p.name} made a move the table refused:`, e);
        this.act(p.token, { kind: hand.options(p.id)?.toCall ? 'fold' : 'check' }, true);
      }
    }, thinkMs(seen));
  }

  /** The turn clock ran out: check if that's free, else fold. Two in a row sits you out. */
  private timeUp() {
    const hand = this.hand;
    const p = hand?.toAct ? this.byId(hand.toAct.id) : undefined;
    if (!hand || !p) return;
    if (NO_TIMERS && !p.npc && p.sockets > 0) {
      this.setDeadline(TIMING.turn, () => this.timeUp());
      return;
    }
    p.timeouts++;
    const free = hand.options(p.id)!.toCall === 0;
    if (p.timeouts >= 2 && !p.sittingOut) {
      p.sittingOut = true;
      this.addLog(`${p.name} ran out of time twice and is sitting out`, 'info');
    } else this.addLog(`${p.name} ran out of time`, 'info');
    this.act(p.token, { kind: free ? 'check' : 'fold' }, true);
  }

  /** The hand is over: chips back to the players, stats kept, results shown until the next deal. */
  private finish() {
    const hand = this.hand;
    if (!hand || this.resting) return;
    this.clearTimer();
    const pot = hand.players.reduce((s, q) => s + q.won, 0);
    for (const hp of hand.players) {
      const p = this.byId(hp.id);
      if (!p) continue;
      const delta = hp.stack - p.handStart;
      p.chips = hp.stack;
      // Every hand they were dealt, by what it made or cost them (a free fold breaks even).
      p.recent.push(delta);
      if (p.recent.length > RECENT) p.recent.splice(0, p.recent.length - RECENT);
      // The hand is settled: a restart now keeps these chips rather than voiding it.
      p.handStart = p.chips;
      if (!p.npc) {
        p.wallet.onTables = Math.max(0, (p.wallet.onTables ?? 0) + delta);
        const st = holdemStats(p.wallet);
        st.hands++;
        st.net += delta;
        if (hp.won > 0) st.won++;
        if (!hand.uncontested && !hp.folded) st.showdowns++;
        st.biggestPot = Math.max(st.biggestPot, hp.won > 0 ? pot : 0);
        p.wallet.lastSeen = Date.now();
      }
      if (p.npc) p.npc.staying--;
      if (hp.won > 0) {
        const how = hand.uncontested ? '' : hp.best ? ` with ${hp.best.name.toLowerCase()}` : '';
        this.addLog(`${p.name} won $${hp.won.toLocaleString('en-US')}${how}`, 'win');
      }
    }
    this.resting = true;
    this.showingResults = true;
    this.setDeadline(TIMING.results, () => this.nextHand());
  }

  /** After the results: people who left go, anyone out of chips sits out, and the next hand comes. */
  private nextHand() {
    this.showingResults = false;
    for (const p of this.players.values()) {
      p.inRound = false;
      if (p.leaving) {
        p.leaving = false;
        p.seat = null;
        this.cashOut(p);
      } else if (p.npc && p.chips < this.stakes.big * 20) {
        // An NPC low on chips buys back up to a full stack.
        this.npcBuys(p);
        this.addLog(`${p.name} bought more chips`, 'info');
      } else if (p.seat !== null && p.chips === 0 && !p.sittingOut) {
        p.sittingOut = true;
        this.addLog(`${p.name} is out of chips`, 'info');
      }
    }
    this.hand = null;
    // NPCs who promised a seat go, people waiting sit down, and NPCs drift in and out.
    this.seatWaiting();
    this.manageNpcs(!this.seatedPlayers().some((p) => p.npc));
    this.maybeDeal();
  }

  private clearStep() {
    if (this.stepTimer) clearTimeout(this.stepTimer);
    this.stepTimer = null;
  }

  destroy() {
    super.destroy();
    this.clearStep();
  }

  private byId(id: string) {
    for (const p of this.players.values()) if (p.id === id) return p;
    return undefined;
  }

  private actionLine(p: HoldemPlayer, last: LastAction | null) {
    if (!last) return `${p.name} acted`;
    const amt = last.amount !== undefined ? ` $${last.amount.toLocaleString('en-US')}` : '';
    const verb = { fold: 'folds', check: 'checks', call: 'calls', bet: 'bets', raise: 'raises to', allin: 'is all in for', smallBlind: 'posts', bigBlind: 'posts' }[last.kind];
    return `${p.name} ${verb}${amt}`;
  }

  private streetLine(hand: HoldemHand) {
    const name = (c: { rank: string; suit: string }) => `${c.rank}${{ S: '♠', H: '♥', D: '♦', C: '♣' }[c.suit]}`;
    const label: Partial<Record<Street, string>> = { flop: 'Flop', turn: 'Turn', river: 'River' };
    const shown = hand.street === 'flop' ? hand.board : hand.board.slice(-1);
    return `${label[hand.street]}: ${shown.map(name).join(' ')}`;
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  /** The table as `viewer` sees it: their own hole cards face up, everyone else's face down until shown. */
  view(viewer?: string | null): HoldemView {
    const hand = this.hand;
    const me = viewer ? this.players.get(viewer) : undefined;
    const shown = hand?.street === 'showdown';
    const inHand = new Map<string, HandPlayer>(hand ? hand.players.map((hp) => [hp.id, hp]) : []);
    const players: HoldemPlayerView[] = this.seatedPlayers().map((p) => {
      const hp = inHand.get(p.id);
      const mine = me?.id === p.id;
      const visible = hp && (mine || (shown && !hp.folded));
      const cards: PublicCard[] = !hp || hp.folded ? [] : visible ? hp.hole : hp.hole.map((c) => ({ id: c.id, hidden: true }));
      const best =
        hp && shown && hp.best && !hp.folded
          ? { name: hp.best.name, cards: hp.best.cards.map((c) => c.id) }
          : hp && mine && !hp.folded
            ? { name: describeHand(hp.hole, hand!.board), cards: [] }
            : null;
      return {
        id: p.id,
        name: p.name,
        emoji: p.wallet.emoji ?? null,
        npc: !!p.npc,
        seat: p.seat!,
        connected: !!p.npc || p.sockets > 0,
        stack: hp ? hp.stack : p.chips,
        bet: hp && !hand!.finished ? hp.bet : 0,
        cards,
        folded: !!hp?.folded,
        allIn: !!hp?.allIn,
        sittingOut: p.sittingOut,
        last: hp?.last ?? null,
        best,
        won: hp && hand!.finished ? hp.won || null : null,
        recent: p.recent,
        // Everything you have: the bankroll, chips at other tables, and the chips in front of you
        // here (what's already in the pot is counted once the hand is settled).
        bank: mine && !p.npc ? p.wallet.bankroll + (p.wallet.onTables ?? 0) - this.chipsHeld(p.token) + (hp ? hp.stack + hp.bet : p.chips) : null,
      };
    });
    const order = hand ? hand.players : [];
    return {
      game: 'holdem',
      code: this.code,
      deadline: this.deadline,
      log: this.log,
      now: Date.now(),
      waiting: [...this.players.values()].filter((p) => p.waitingForSeat).map((p) => ({ id: p.id, name: p.name })),
      public: this.isPublic,
      theme: this.dressedIn,
      secret: !!this.theme,
      street: hand ? hand.street : 'waiting',
      board: hand ? hand.board : [],
      pots: hand && !hand.finished ? hand.pots() : [],
      blinds: this.stakes,
      buyIn: this.buyIn,
      seats: SEATS,
      button: hand ? this.button : null,
      smallBlind: hand ? order[hand.smallBlind].seat : null,
      bigBlind: hand ? order[hand.bigBlind].seat : null,
      turn: hand && hand.step === 'act' && !this.dealing ? hand.options(hand.toAct!.id) : null,
      players,
      hand: this.handNumber,
    };
  }

  // ─── Saving ────────────────────────────────────────────────────────────

  snapshot(): HoldemSnapshot {
    return {
      game: 'holdem',
      code: this.code,
      look: this.look,
      hand: this.handNumber,
      public: this.isPublic,
      stakes: this.stakes,
      button: this.button,
      // A hand in play is void: everyone keeps the chips they had when it was dealt.
      players: [...this.players.values()]
        .filter((p) => !p.npc)
        .map((p) => ({ token: p.token, id: p.id, name: p.name, seat: p.seat, chips: this.chipsHeld(p.token), sittingOut: p.sittingOut, recent: p.recent })),
    };
  }

  static restore(s: HoldemSnapshot, onChange: (room: HoldemRoom) => void, wallets: Wallets): HoldemRoom {
    const room = new HoldemRoom(s.code, onChange, wallets, s.stakes, { look: s.look ?? null });
    room.handNumber = s.hand;
    room.button = s.button;
    room.isPublic = room.theme ? false : s.public;
    for (const q of s.players) {
      const wallet = wallets.get(q.token);
      room.players.set(q.token, {
        token: q.token,
        id: q.id,
        name: q.name,
        seat: q.seat,
        wallet,
        sockets: 0,
        inRound: false,
        leaving: false,
        npc: null,
        waitingForSeat: false,
        // Back after a restart: away until they reconnect, so an empty seat is freed in time.
        awaySince: Date.now(),
        chips: q.chips,
        handStart: q.chips,
        sittingOut: q.sittingOut,
        timeouts: 0,
        recent: Array.isArray(q.recent) ? q.recent.filter((n) => typeof n === 'number').slice(-RECENT) : [],
      });
    }
    return room;
  }
}
