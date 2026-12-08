import { randomBytes, randomInt } from 'node:crypto';
import { BUYBACK_BELOW } from '../shared/buyback.ts';
import type {
  Action,
  ActionOptions,
  Card,
  HandStatus,
  HandView,
  LogEntry,
  Outcome,
  Phase,
  PlayerStats,
  PlayerView,
  PublicCard,
  RebetSize,
  Rules,
  TableListing,
  TableView,
} from '../shared/types.ts';
import { rebetAmount } from '../shared/types.ts';
import { Shoe, cardValue, handValue, isNatural } from './cards.ts';
import { type Npc, PEAK, busyness, newNpc, npcBet, npcPlay, npcTakesInsurance, npcTarget, npcThinkMs, validTimeZone } from './npc.ts';
import { isIcon } from '../shared/emoji.ts';
import { type ThemeCode, isThemeCode, themeMinBet } from '../shared/themes.ts';
import type { Wallet, Wallets } from './wallets.ts';

export const RULES: Rules = {
  decks: 6,
  minBet: 10,
  maxBet: 5000,
  startingBankroll: 1000,
  seats: 5,
};

const TIMING = {
  deal: 380, // between cards on the deal
  dealer: 750, // between dealer draws
  betCountdown: 20_000, // after the first player is ready
  turn: 30_000,
  turnAway: 6_000, // when the player whose turn it is has disconnected
  insurance: 12_000,
  settle: 5_500,
};

/**
 * Development only (`pnpm dev:inspect`): a person's decisions are never forced, so the UI can be
 * inspected at leisure. The turn clock still runs and its bar still shows, but it starts over
 * instead of standing you; insurance and the betting countdown have no clock. A production
 * server ignores it.
 */
export const NO_TIMERS = process.env.NODE_ENV !== 'production' && process.env.NO_TIMERS === '1';

const MAX_HANDS = 4;
/** Players a table remembers, seated or not (see forgetDeparted). */
const MAX_REMEMBERED = 30;
const HISTORY = 80;
const LOG = 40;

export class GameError extends Error {}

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

export interface Player {
  token: string;
  id: string;
  name: string;
  seat: number | null;
  /** Shared with every table this player sits at. */
  wallet: Wallet;
  sockets: number;
  bet: number;
  ready: boolean;
  insurance: number | null;
  insuranceDecided: boolean;
  hands: Hand[];
  inRound: boolean;
  leaving: boolean;
  lastNet: number | null;
  lastBet: number | null;
  rebet: boolean;
  /** ...at last round's bet, half it, or double it. */
  rebetSize: RebetSize;
  /** Ran out of time on a hand this round, so probably not at the screen. */
  timedOut: boolean;
  /** Set for house NPCs, who play on the server and give up their seat to people. */
  npc: Npc | null;
  /** Waiting for an NPC to finish its hand and give up its seat. */
  waitingForSeat: boolean;
  /** When their last connection dropped (null while connected): long enough away frees the seat. */
  awaySince: number | null;
  /**
   * The buy-in they chose to bring to this table (null: their whole bankroll), and the chips they
   * have left from it. Bets are capped by the stack; wins and losses move bankroll and stack alike.
   */
  stackLimit: number | null;
  stack: number;
}

/** What survives a server restart: who sat where. Their money is saved in their wallet. */
export interface RoomSnapshot {
  code: string;
  round: number;
  /** Listed in the lobby. Missing in saves from before tables were listed: those stay private. */
  public?: boolean;
  players: {
    token: string;
    id: string;
    name: string;
    seat: number | null;
    bet: number;
    /** Their chosen buy-in at this table and the chips left from it (stakes in play refunded). */
    stackLimit?: number | null;
    stack?: number;
    /** Older saves kept money per table; these are read once to open wallets, then dropped. */
    bankroll?: number;
    history?: number[];
    stats?: PlayerStats;
  }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const id = () => randomBytes(6).toString('base64url');

export class Room {
  readonly players = new Map<string, Player>();
  phase: Phase = 'betting';
  round = 0;
  /** Listed in the lobby for anyone to join; new tables are, unless someone switches it off. */
  isPublic = true;
  /** A themed private table (shared/themes.ts): never listed, dressed in its theme. */
  readonly theme: ThemeCode | null;
  /** This table's rules: the house rules, with a themed table's own minimum bet. */
  readonly rules: Rules;
  lastActive = Date.now();

  private shoe = new Shoe(RULES.decks);
  private shuffledRound = 0;
  private dealer: Card[] = [];
  private holeRevealed = false;
  private turn: { token: string; hand: number } | null = null;
  private deadline: number | null = null;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private insuranceDone: (() => void) | null = null;
  private npcTimer: NodeJS.Timeout | null = null;
  /** The players' time zone, which sets how busy the table gets with NPCs. */
  private tz: string | null = null;
  private log: LogEntry[] = [];
  private logSeq = 0;

  constructor(
    readonly code: string,
    private readonly onChange: (room: Room) => void,
    private readonly wallets: Wallets,
  ) {
    this.theme = isThemeCode(code) ? code : null;
    if (this.theme) this.isPublic = false;
    this.rules = { ...RULES, minBet: themeMinBet(code) ?? RULES.minBet };
  }

  // ─── Seating ───────────────────────────────────────────────────────────

  join(token: string, name: string, tz?: unknown, emoji?: unknown): Player {
    if (validTimeZone(tz)) this.tz = tz;
    const existing = this.players.get(token);
    let seat = existing?.seat ?? null;
    let bump: Player | undefined;
    if (seat === null) {
      const taken = new Set([...this.players.values()].map((q) => q.seat));
      let free = [...Array(RULES.seats).keys()].filter((s) => !taken.has(s));
      if (free.length === 0) {
        // An NPC gives up their seat first; failing that, someone who has gone away does (their
        // bankroll is kept).
        const idle = [...this.players.values()].filter((q) => q.seat !== null && q.sockets === 0 && !q.inRound);
        bump = idle.find((q) => q.npc) ?? idle.find((q) => !q.npc);
        if (bump) free = [bump.seat!];
      }
      if (free.length === 0) {
        // Every seat is taken mid-hand. If an NPC holds one, they'll give it up when the hand ends
        // and this person sits down then.
        const npc = existing?.waitingForSeat ? undefined : this.seatedPlayers().find((q) => q.npc && !q.npc.departing);
        if (!npc && !existing?.waitingForSeat) throw new GameError('This table is full. Every seat is taken.');
        if (npc) npc.npc!.departing = true;
        return this.waitForSeat(token, name, existing);
      }
      // Fill from the middle out, so a small table sits close together.
      const order = [2, 1, 3, 0, 4].filter((s) => s < RULES.seats);
      seat = order.find((s) => free.includes(s)) ?? free[0];
    }

    // Only someone who actually gets a seat opens a wallet (this can refuse if the server is full).
    const wallet = existing?.wallet ?? this.wallets.get(token);
    if (bump?.npc) this.npcLeaves(bump, 'gave up their seat');
    else if (bump) {
      bump.seat = null;
      bump.ready = false;
    }
    const p: Player = existing ?? {
      token,
      id: id(),
      name,
      seat: null,
      wallet,
      sockets: 0,
      bet: 0,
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
      awaySince: null,
      stackLimit: null,
      stack: 0,
    };
    p.name = name;
    p.leaving = false;
    p.wallet.lastSeen = Date.now();
    p.wallet.name = name;
    if (emoji === null || isIcon(emoji)) p.wallet.emoji = emoji;
    if (p.seat === null) {
      p.seat = seat;
      p.waitingForSeat = false;
      this.players.set(token, p);
      this.forgetDeparted();
      this.addLog(`${name} sat down`, 'info');
      if (this.phase === 'betting') {
        // The first person at a quiet table finds the regulars already there.
        this.manageNpcs(!this.seatedPlayers().some((q) => q.npc));
        this.npcBets();
      }
    }
    this.touch();
    return p;
  }

  /** Someone who'll take a departing NPC's seat when this hand ends. */
  private waitForSeat(token: string, name: string, existing: Player | undefined): Player {
    const p: Player = existing ?? {
      token,
      id: id(),
      name,
      seat: null,
      wallet: this.wallets.get(token),
      sockets: 0,
      bet: 0,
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
      awaySince: null,
      stackLimit: null,
      stack: 0,
    };
    p.name = name;
    p.leaving = false;
    p.wallet.lastSeen = Date.now();
    p.wallet.name = name;
    if (!p.waitingForSeat) this.addLog(`${name} is waiting for a seat`, 'info');
    p.waitingForSeat = true;
    this.players.set(token, p);
    this.touch();
    return p;
  }

  /**
   * A table remembers people who left so they can sit back down, but only so many: past that,
   * the ones longest gone are dropped. Their money is in their wallet, so nothing is lost.
   */
  private forgetDeparted() {
    const departed = [...this.players.values()].filter((q) => q.seat === null && q.sockets === 0 && !q.inRound);
    const excess = this.players.size - MAX_REMEMBERED;
    if (excess <= 0) return;
    departed.sort((x, y) => x.wallet.lastSeen - y.wallet.lastSeen);
    for (const q of departed.slice(0, excess)) this.players.delete(q.token);
  }

  connect(token: string) {
    const p = this.players.get(token);
    if (!p) return;
    p.sockets++;
    p.awaySince = null;
    this.emit();
  }

  disconnect(token: string) {
    const p = this.players.get(token);
    if (!p) return;
    p.sockets = Math.max(0, p.sockets - 1);
    if (p.sockets === 0) {
      p.awaySince = Date.now();
      if (this.turn?.token === token && this.deadline && !this.busy) {
        this.setDeadline(Math.min(this.deadline - Date.now(), TIMING.turnAway), () => this.autoStand());
      }
      if (this.phase === 'betting') this.maybeStart();
      if (this.phase === 'insurance') this.checkInsurance();
    }
    this.emit();
  }

  leave(token: string) {
    const p = this.mustGet(token);
    p.waitingForSeat = false;
    this.addLog(`${p.name} left the table`, 'info');
    if (p.inRound) {
      // Keep the hands in play until settlement; stand whatever is still live.
      p.leaving = true;
      p.ready = false;
      if (this.phase === 'insurance' && !p.insuranceDecided) this.decideInsurance(p, false);
      if (this.turn?.token === token && !this.busy) this.autoStand();
    } else {
      p.seat = null;
      p.ready = false;
      p.bet = 0;
      if (this.phase === 'betting') {
        this.manageNpcs();
        this.maybeStart();
      }
    }
    this.emit();
  }

  /** Change the icon beside your name. It lives in your wallet, so every table shows it. */
  setEmoji(token: string, emoji: unknown) {
    const p = this.mustGet(token);
    if (emoji !== null && !isIcon(emoji)) throw new GameError("That icon isn't one of the choices.");
    p.wallet.emoji = emoji;
    this.emit();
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

  /** Anyone seated can list the table in the lobby or take it off. */
  setPublic(token: string, on: boolean) {
    const p = this.seated(token);
    if (this.theme) throw new GameError('This table stays private: only people who know the code can find it.');
    if (p.npc || this.isPublic === on) return;
    this.isPublic = on;
    this.addLog(on ? `${p.name} listed the table in the lobby` : `${p.name} made the table private`, 'info');
    this.emit();
  }

  /** How the lobby shows this table, or null if it shouldn't be listed. */
  /**
   * How the lobby shows this table, or null if it shouldn't be listed. With `everything`
   * (development only), private and empty tables are listed too.
   */
  listing(everything = false): TableListing | null {
    if (!this.isPublic && !everything) return null;
    const seated = this.seatedPlayers();
    const people = seated.filter((p) => !p.npc && p.sockets > 0);
    if (people.length === 0 && !everything) return null;
    return {
      code: this.code,
      people: people.map((p) => ({ name: p.name, emoji: p.wallet.emoji ?? null })),
      npcs: seated.filter((p) => p.npc).length,
      open: RULES.seats - seated.filter((p) => !p.npc).length,
      playing: this.phase !== 'betting',
      private: !this.isPublic,
      theme: this.theme,
    };
  }

  /**
   * Frees the seats of people who have been away (no connection) for `afterMs`, once they're not in
   * a hand, so a forgotten tab can't hold a seat for ever and NPCs can sit down again. Their
   * bankroll stays in their wallet, and coming back seats them again. True if anything changed.
   */
  freeAwaySeats(afterMs: number): boolean {
    const cutoff = Date.now() - afterMs;
    let freed = false;
    for (const p of this.players.values()) {
      if (p.npc || p.sockets > 0 || p.awaySince === null || p.awaySince > cutoff || p.inRound) continue;
      if (p.seat !== null) {
        this.addLog(`${p.name} was away, so their seat was freed`, 'info');
        p.seat = null;
        p.ready = false;
        p.bet = 0;
        p.rebet = false;
        freed = true;
      }
      if (p.waitingForSeat) {
        p.waitingForSeat = false;
        freed = true;
      }
    }
    if (!freed) return false;
    if (this.phase === 'betting') {
      this.manageNpcs();
      this.maybeStart();
    }
    this.emit();
    return true;
  }

  /** The id of a seated player, for showing their reactions; null if they aren't seated. */
  seatedId(token: string) {
    const p = this.players.get(token);
    return p && p.seat !== null ? p.id : null;
  }

  get connectedCount() {
    let n = 0;
    for (const p of this.players.values()) if (p.sockets > 0) n++;
    return n;
  }

  // ─── Betting ───────────────────────────────────────────────────────────

  setBet(token: string, amount: number) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('Bets are closed until this round ends.');
    if (!Number.isFinite(amount) || amount < 0 || amount % 1 !== 0) throw new GameError('Bets are whole dollars.');
    if (amount > this.rules.maxBet) throw new GameError(`The table maximum is $${this.rules.maxBet.toLocaleString()}.`);
    if (amount > this.funds(p)) throw new GameError(p.stackLimit === null ? "You don't have that much in your bankroll." : "That's more than your table stack.");
    p.bet = amount;
    if (amount < this.rules.minBet) p.ready = false;
    this.maybeStart();
    this.emit();
  }

  setReady(token: string, ready: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('This round has already been dealt.');
    if (ready && p.bet < this.rules.minBet) throw new GameError(`Place at least $${this.rules.minBet} to be dealt in.`);
    if (ready && p.bet > this.funds(p)) throw new GameError(p.stackLimit === null ? "You don't have that much in your bankroll." : "That's more than your table stack.");
    p.ready = ready;
    this.maybeStart();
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
    return bet >= this.rules.minBet && bet <= Math.min(this.rules.maxBet, this.funds(p));
  }

  /**
   * A buyback can start when your whole bankroll is under $10 (the lowest minimum anywhere) and
   * you're not in a hand, whatever this table's minimum. Returns the least it will pay: $10.
   */
  buybackFloor(token: string) {
    const p = this.seated(token);
    if (p.inRound) throw new GameError('Wait for this round to finish.');
    if (p.wallet.bankroll >= BUYBACK_BELOW)
      throw new GameError(`You can play for a buyback once your bankroll drops below $${BUYBACK_BELOW}.`);
    return BUYBACK_BELOW;
  }

  /** Credits a buyback's winnings, refilling a table stack too. False if they aren't here any more. */
  grantBuyback(token: string, amount: number, game: string) {
    const p = this.players.get(token);
    if (!p) return false;
    creditBuyback(p.wallet, amount);
    if (p.stackLimit !== null) p.stack = Math.min(p.stackLimit, p.wallet.bankroll);
    this.addLog(`${p.name} won $${fmt(amount)} in the ${game.toLowerCase()} buyback`, 'win');
    this.emit();
    return true;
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
    const players = this.seatedPlayers().filter((p) => p.ready && p.bet >= this.rules.minBet && p.bet <= this.funds(p));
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
    }
    for (const p of players) {
      this.pay(p, -p.bet);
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
        this.emit();
        await sleep(TIMING.dealer * 1.4);
        this.settle();
        return;
      }
      if (up.rank === 'A') this.addLog('Dealer checked: no blackjack', 'info');
    }

    this.phase = 'playing';
    this.busy = false;
    await this.nextTurn(null);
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
    const live = this.roundPlayers().some((p) => p.hands.some((h) => h.status === 'stood' || h.status === 'doubled'));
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
      let net = 0;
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
      if (p.leaving) {
        p.seat = null;
        p.leaving = false;
        p.bet = 0;
      }
      // The last bet stays in the circle, like at a real table, if it's still affordable.
      if (p.bet > this.funds(p)) p.bet = 0;
      if (p.rebet && p.seat !== null && p.sockets > 0 && this.canRebet(p)) {
        // Resized as they chose if that still works; otherwise the same bet.
        p.bet = rebetAmount(p.lastBet!, this.canRebet(p, p.rebetSize) ? p.rebetSize : 'same');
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

  /** Between hands: NPCs who promised their seat leave, and the people waiting sit down. */
  private seatWaiting() {
    for (const p of this.seatedPlayers()) if (p.npc?.departing) this.npcLeaves(p, 'gave up their seat');
    const order = [2, 1, 3, 0, 4].filter((s) => s < RULES.seats);
    for (const p of [...this.players.values()].filter((q) => q.waitingForSeat)) {
      const taken = new Set(this.seatedPlayers().map((q) => q.seat));
      const seat = order.find((s) => !taken.has(s));
      if (seat === undefined) break;
      p.seat = seat;
      p.waitingForSeat = false;
      this.addLog(`${p.name} sat down`, 'info');
    }
  }

  /**
   * Between rounds, NPCs drift in and out: a random head count that runs higher at night and on
   * weekends, at most one arrival or departure a round (except for the first person to sit down),
   * and always one seat left open so a person can join. With no people seated, they all go.
   */
  private manageNpcs(arriving = false) {
    const seated = this.seatedPlayers();
    const people = seated.filter((p) => !p.npc);
    const npcs = seated.filter((p) => p.npc);
    let movable = npcs.filter((p) => !p.inRound);
    if (people.length === 0) {
      for (const p of movable) this.players.delete(p.token);
      return;
    }
    let count = npcs.length;
    const busy = busyness(this.tz);
    const waiting = [...this.players.values()].filter((p) => p.waitingForSeat).length;
    // At peak NPCs may take every seat (they give one up the moment a person needs it); otherwise
    // one stays open.
    const room = Math.max(0, RULES.seats - people.length - waiting - (busy >= PEAK ? 0 : 1));
    const go = (p: Player, why: string) => {
      this.npcLeaves(p, why);
      movable = movable.filter((q) => q !== p);
      count--;
    };
    while (count > room && movable.length) go(movable[movable.length - 1], 'left to make room');
    for (const p of [...movable]) if (p.npc!.staying <= 0) go(p, Math.random() < 0.5 ? 'cashed out' : 'left the table');
    const target = npcTarget(room, busy);
    if (arriving) while (count < target && this.addNpc()) count++;
    // Well short of the target, two arrive at once; one short, maybe one.
    else if (target - count >= 2) {
      if (this.addNpc()) this.addNpc();
    } else if (count < target && Math.random() < 0.5) this.addNpc();
    else if (count > target && movable.length && Math.random() < 0.35) go(movable[Math.floor(Math.random() * movable.length)], 'left the table');
  }

  private addNpc() {
    const taken = new Set(this.seatedPlayers().map((p) => p.seat));
    const free = [...Array(RULES.seats).keys()].filter((s) => !taken.has(s));
    if (free.length === 0) return false;
    const { name, npc } = newNpc(new Set([...this.players.values()].map((p) => p.name)));
    const token = `npc:${id()}`;
    this.players.set(token, {
      token,
      id: id(),
      name,
      seat: free[Math.floor(Math.random() * free.length)],
      // NPC money lives with the NPC, apart from people's wallets, and isn't saved.
      wallet: {
        token,
        bankroll: RULES.startingBankroll,
        history: [RULES.startingBankroll],
        stats: { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: RULES.startingBankroll, rebuys: 0 },
        lastSeen: Date.now(),
      },
      sockets: 0,
      bet: 0,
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
      npc,
      waitingForSeat: false,
      awaySince: null,
      stackLimit: null,
      stack: 0,
    });
    this.addLog(`${name} sat down`, 'info');
    return true;
  }

  private npcLeaves(p: Player, why: string) {
    this.players.delete(p.token);
    this.addLog(`${p.name} ${why}`, 'info');
  }

  /** Every seated NPC places a bet for the coming round (or sits it out), buying in again if low. */
  private npcBets() {
    if (this.phase !== 'betting') return;
    for (const p of this.seatedPlayers()) {
      if (!p.npc || p.ready) continue;
      // Low on chips for their usual bet, or for this table's minimum: buy more.
      if (p.wallet.bankroll < Math.max(p.npc.unit, this.rules.minBet)) {
        p.wallet.bankroll += RULES.startingBankroll;
        p.wallet.stats.rebuys++;
        p.wallet.history.push(p.wallet.bankroll);
        this.addLog(`${p.name} bought more chips`, 'info');
      }
      p.bet = npcBet(p.npc, p.wallet.bankroll, p.lastNet, this.rules.minBet, this.rules.maxBet);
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
    return { id: id(), cards: [], bet, status: 'playing', fromSplit: false, splitAces: false, outcome: null, net: null };
  }

  private seatedPlayers() {
    return [...this.players.values()].filter((p) => p.seat !== null).sort((a, b) => a.seat! - b.seat!);
  }

  private roundPlayers() {
    return this.seatedPlayers().filter((p) => p.inRound);
  }

  private mustGet(token: string) {
    const p = this.players.get(token);
    if (!p) throw new GameError('Join the table first.');
    return p;
  }

  private seated(token: string) {
    const p = this.mustGet(token);
    if (p.seat === null) throw new GameError("You aren't seated at this table.");
    return p;
  }

  private setDeadline(ms: number, fn: () => void) {
    this.clearTimer();
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.deadline = null;
      fn();
      this.emit();
    }, ms);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
  }

  private addLog(text: string, tone: LogEntry['tone']) {
    this.log.push({ id: ++this.logSeq, at: Date.now(), text, tone });
    if (this.log.length > LOG) this.log.shift();
  }

  private touch() {
    this.lastActive = Date.now();
  }

  private emit() {
    this.touch();
    this.onChange(this);
  }

  destroy() {
    this.clearTimer();
    if (this.npcTimer) clearTimeout(this.npcTimer);
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  view(): TableView {
    const visible: PublicCard[] = this.dealer.map((c, i) =>
      i === 1 && !this.holeRevealed ? { id: c.id, hidden: true } : c,
    );
    const shown = this.holeRevealed ? this.dealer : this.dealer.slice(0, 1);
    const dv = handValue(shown);
    const turnPlayer = this.turn ? this.players.get(this.turn.token) : undefined;

    return {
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
      theme: this.theme,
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
    };
  }

  /** Money this token has riding on a round still in play here: refunded if the server restarts. */
  stakedFor(token: string) {
    const p = this.players.get(token);
    if (!p || !p.inRound || this.phase === 'settling') return 0;
    return p.hands.reduce((sum, h) => sum + h.bet, 0) + (p.insurance ?? 0);
  }

  snapshot(): RoomSnapshot {
    return {
      code: this.code,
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
          stackLimit: p.stackLimit,
          stack: p.stackLimit === null ? 0 : p.stack + this.stakedFor(p.token),
        })),
    };
  }

  static restore(s: RoomSnapshot, onChange: (room: Room) => void, wallets: Wallets): Room {
    const room = new Room(s.code, onChange, wallets);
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
      });
    }
    return room;
  }
}

/** Adds a buyback's winnings to a wallet, counted as money put in for profit. */
export function creditBuyback(wallet: Wallet, amount: number) {
  wallet.stats.granted = (wallet.stats.granted ?? wallet.stats.rebuys * RULES.startingBankroll) + amount;
  wallet.stats.rebuys++;
  wallet.bankroll += amount;
  wallet.history.push(wallet.bankroll);
}

export function isGameError(e: unknown): e is Error {
  return e instanceof GameError;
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
