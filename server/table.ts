import { randomBytes } from 'node:crypto';
import { BUYBACK_BELOW } from '../shared/buyback.ts';
import type { GameKind, TableListing, TableView } from '../shared/types.ts';
import { isIcon } from '../shared/emoji.ts';
import { type LookId, isLookId } from '../shared/looks.ts';
import { type ThemeCode, isThemeCode, lookOf } from './secrets.ts';
import { PEAK, busyness, npcTarget, validTimeZone } from './npc.ts';
import { type Wallet, type Wallets, creditBuyback, holdings, profitOf } from './wallets.ts';

/**
 * What every table in the casino shares, whatever game it plays (docs/casino-plan.md, 1.1):
 * seats and who's in them, connecting and going away, people waiting for a seat, house NPCs
 * drifting in and out, icons, the lobby listing, and a turn clock. A game builds on this
 * (server/room.ts is blackjack) and fills in the hooks for what happens between and during hands.
 */

export class GameError extends Error {}

/**
 * Development only (`pnpm dev:inspect`): a person's decisions are never forced, so the UI can be
 * inspected at leisure. The turn clock still runs and its bar still shows, but it starts over
 * instead of acting for you; other countdowns have no clock. A production server ignores it.
 */
/** How many of a player's latest rounds or hands the win/loss tracker over their seat shows. */
export const RECENT = 10;

export const NO_TIMERS = process.env.NODE_ENV !== 'production' && process.env.NO_TIMERS === '1';

/** A house NPC as the table sees it: how long they'll stay, and whether they've promised their seat. */
export interface HouseNpc {
  /** Rounds left before they get up and leave on their own. */
  staying: number;
  /** Finishing this hand, then giving their seat to someone waiting. */
  departing?: boolean;
}

/** Someone at a table, as every game sees them. A game's player adds its own fields. */
export interface Seat {
  token: string;
  id: string;
  name: string;
  seat: number | null;
  /** Shared with every table this player sits at. */
  wallet: Wallet;
  sockets: number;
  /** Playing the hand in progress. */
  inRound: boolean;
  /** Left mid-hand: their seat frees once it ends. */
  leaving: boolean;
  /** Set for house NPCs, who play on the server and give up their seat to people. */
  npc: HouseNpc | null;
  /** Waiting for an NPC to finish its hand and give up its seat. */
  waitingForSeat: boolean;
  /** When their last connection dropped (null while connected): long enough away frees the seat. */
  awaySince: number | null;
  /** Where they stood (see `standing`) when they sat down here, for their profit or loss since. */
  sessionStart?: number;
}

/** Why someone's seat is being freed, so a game can reset what it needs to. */
export type Vacate = 'left' | 'away' | 'bumped';

/** Players a table remembers, seated or not (see forgetDeparted). */
const MAX_REMEMBERED = 30;

export const newId = () => randomBytes(6).toString('base64url');

export abstract class Table<P extends Seat, N extends HouseNpc = HouseNpc> {
  /** The game this table plays, for its whole life. */
  abstract readonly game: GameKind;
  readonly players = new Map<string, P>();
  /** Listed in the lobby for anyone to join; new tables are, unless someone switches it off. */
  isPublic = true;
  /** A secret table's code (server/secrets.ts): never listed, dressed in its look. */
  readonly theme: ThemeCode | null;
  /**
   * A look its opener chose from the card backs they've collected: the felt, rail, card backs and
   * printing of a secret table, but none of its stakes, secrecy or unlocking (docs/casino-plan.md,
   * part 3). Fixed for the table's life.
   */
  readonly look: LookId | null;
  lastActive = Date.now();

  protected deadline: number | null = null;
  private timer: NodeJS.Timeout | null = null;
  /** The players' time zone, which sets how busy the table gets with NPCs. */
  protected tz: string | null = null;

  constructor(
    readonly code: string,
    protected readonly wallets: Wallets,
    /** How many seats, what a house NPC sits down with, and whether NPCs come at all (default yes). */
    protected readonly table: { seats: number; startingBankroll: number; npcs?: boolean },
    look: string | null = null,
  ) {
    this.theme = isThemeCode(code) ? code : null;
    if (this.theme) this.isPublic = false;
    // A secret table wears its own look; any other table may wear a chosen one. (Tables saved
    // before looks had their own names kept a secret table's code instead.)
    if (!this.theme) this.look = isLookId(look) ? look : isThemeCode(look) ? lookOf(look) : null;
    else this.look = null;
  }

  /** What the table is dressed in, as the browser is told: its secret look, or its chosen one. */
  get dressedIn(): LookId | null {
    return this.theme ? lookOf(this.theme) : this.look;
  }

  // ─── What a game fills in ────────────────────────────────────────────────

  /** No hand in progress: seats can change, NPCs come and go. */
  protected abstract get betweenHands(): boolean;
  /** A new player with the game's own fields added to the shared ones. */
  protected abstract newPlayer(seat: Seat & { npc: N | null }): P;
  /** A fresh NPC for this game, with a name nobody at the table has. */
  protected abstract newNpc(taken: Set<string>): { name: string; npc: N };
  /** Clear a player's game state as their seat is freed. */
  protected abstract vacate(p: P, why: Vacate): void;
  /** Someone leaves while playing a hand: keep their hand in play until it ends. */
  protected abstract leaveMidHand(p: P): void;
  /** Someone's last connection dropped (the shared bookkeeping is done). */
  protected onAway(_p: P): void {}
  /** Someone connected (or came back): a table waiting for a person may be able to start. */
  protected onConnect(_p: P): void {}
  /** Someone sat down between hands (after NPCs have come and gone). */
  protected onSeated(): void {}
  /** A person has just taken a seat (joining, or after waiting for one): a Hold'em buy-in. */
  protected onSit(_p: P): void {}
  /** Seats changed between hands (someone left or was freed, after NPCs came and went). */
  protected onSeatsChanged(): void {}
  /** A buyback's winnings just landed in this player's wallet. */
  protected onBuyback(_p: P): void {}
  /** Tell the server this table changed, to send everyone the new view. */
  protected abstract changed(): void;
  /** The table as `viewer` sees it (a token): some games show each player only their own cards. */
  abstract view(viewer?: string | null): TableView;
  /** What's saved to survive a restart: at least the game and code. */
  abstract snapshot(): { game: GameKind; code: string };
  /** Money this token has riding on a hand still in play here: refunded if the server restarts. */
  abstract stakedFor(token: string): number;

  /**
   * Each seated person's profit or loss since they sat down here, by player id. It goes by their
   * profit (so the house's gifts, buybacks and daily winnings, counted as money given, don't show
   * as winnings), with money riding on a hand in play counted as still theirs, so it moves only
   * when a round settles. Taken from the first view after they sit (or after a restart).
   */
  protected sessionNets(): Record<string, number> {
    const nets: Record<string, number> = {};
    for (const p of this.players.values()) {
      if (p.npc || p.seat === null) {
        delete p.sessionStart;
        continue;
      }
      const now = profitOf(p.wallet) + this.stakedFor(p.token);
      p.sessionStart ??= now;
      nets[p.id] = now - p.sessionStart;
    }
    return nets;
  }
  /**
   * Chips this token has sitting at this table, apart from their bankroll (Hold'em buy-ins). A
   * blackjack table stack is part of the bankroll, so blackjack holds none.
   */
  chipsHeld(_token: string): number {
    return 0;
  }

  // ─── Seating ─────────────────────────────────────────────────────────────

  /** Seats in the order a table fills them: from the middle out, so a small table sits close. */
  protected seatOrder() {
    const n = this.table.seats;
    const mid = Math.floor((n - 1) / 2);
    const order = [mid];
    for (let d = 1; order.length < n; d++) {
      if (mid - d >= 0) order.push(mid - d);
      if (mid + d < n) order.push(mid + d);
    }
    return order;
  }

  join(token: string, name: string, tz?: unknown, emoji?: unknown): P {
    if (validTimeZone(tz)) this.tz = tz;
    const existing = this.players.get(token);
    let seat = existing?.seat ?? null;
    let bump: P | undefined;
    if (seat === null) {
      const taken = new Set([...this.players.values()].map((q) => q.seat));
      let free = [...Array(this.table.seats).keys()].filter((s) => !taken.has(s));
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
      seat = this.seatOrder().find((s) => free.includes(s)) ?? free[0];
    }

    // Only someone who actually gets a seat opens a wallet (this can refuse if the server is full).
    const wallet = existing?.wallet ?? this.wallets.get(token);
    if (bump?.npc) this.npcLeaves(bump);
    else if (bump) {
      bump.seat = null;
      this.vacate(bump, 'bumped');
    }
    const p = existing ?? this.person(token, name, wallet);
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
      delete p.sessionStart; // a new session here: the next view takes where they stand now
      this.onSit(p);
      if (this.betweenHands) {
        // The first person at a quiet table finds the regulars already there.
        this.manageNpcs(!this.seatedPlayers().some((q) => q.npc));
        this.onSeated();
      }
    }
    this.touch();
    return p;
  }

  /** A person new to this table, not yet seated. */
  private person(token: string, name: string, wallet: Wallet): P {
    return this.newPlayer({
      token,
      id: newId(),
      name,
      seat: null,
      wallet,
      sockets: 0,
      inRound: false,
      leaving: false,
      npc: null,
      waitingForSeat: false,
      awaySince: null,
    });
  }

  /** Someone who'll take a departing NPC's seat when this hand ends. */
  private waitForSeat(token: string, name: string, existing: P | undefined): P {
    const p = existing ?? this.person(token, name, this.wallets.get(token));
    p.name = name;
    p.leaving = false;
    p.wallet.lastSeen = Date.now();
    p.wallet.name = name;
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
    this.onConnect(p);
    this.emit();
  }

  disconnect(token: string) {
    const p = this.players.get(token);
    if (!p) return;
    p.sockets = Math.max(0, p.sockets - 1);
    if (p.sockets === 0) {
      p.awaySince = Date.now();
      this.onAway(p);
    }
    this.emit();
  }

  leave(token: string) {
    const p = this.mustGet(token);
    p.waitingForSeat = false;
    if (p.inRound) this.leaveMidHand(p);
    else {
      p.seat = null;
      this.vacate(p, 'left');
      if (this.betweenHands) {
        this.manageNpcs();
        this.onSeatsChanged();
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

  /** A new name from the profile page, for someone at this table; false if they aren't here. */
  rename(token: string, name: string): boolean {
    const p = this.players.get(token);
    if (!p || p.npc) return false;
    p.name = name;
    return true;
  }

  /** Anyone seated can list the table in the lobby or take it off. */
  setPublic(token: string, on: boolean) {
    const p = this.seated(token);
    if (this.theme) throw new GameError('This table stays private: only people who know the code can find it.');
    if (p.npc || this.isPublic === on) return;
    this.isPublic = on;
    this.emit();
  }

  /**
   * How the lobby shows this table, or null if it shouldn't be listed. A public table is listed
   * from the moment it's opened until it's forgotten (half an hour unused), empty or not, so people
   * find the tables already open rather than opening more; a full one isn't, as nobody could
   * join it. With `everything` (development only), private and full tables are listed too.
   */
  listing(everything = false): TableListing | null {
    if (!this.isPublic && !everything) return null;
    const seated = this.seatedPlayers();
    const people = seated.filter((p) => !p.npc && p.sockets > 0);
    const open = this.table.seats - seated.filter((p) => !p.npc).length;
    if (open === 0 && !everything) return null;
    return {
      game: this.game,
      code: this.code,
      people: people.map((p) => ({ name: p.name, emoji: p.wallet.emoji ?? null })),
      npcs: seated.filter((p) => p.npc).length,
      open,
      playing: !this.betweenHands,
      private: !this.isPublic,
      theme: this.theme ? lookOf(this.theme) : null,
      themed: !!this.look,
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
        p.seat = null;
        this.vacate(p, 'away');
        freed = true;
      }
      if (p.waitingForSeat) {
        p.waitingForSeat = false;
        freed = true;
      }
    }
    if (!freed) return false;
    if (this.betweenHands) {
      this.manageNpcs();
      this.onSeatsChanged();
    }
    this.emit();
    return true;
  }

  /**
   * A buyback can start when your whole bankroll is under $10 (the lowest minimum anywhere) and
   * you're not in a hand, whatever this table's minimum. Returns the least it will pay: $10.
   */
  buybackFloor(token: string) {
    const p = this.seated(token);
    if (p.inRound) throw new GameError('Wait for this round to finish.');
    // Chips sitting on poker tables count, so they can't be parked there to claim a buyback.
    if (holdings(p.wallet) >= BUYBACK_BELOW)
      throw new GameError(`You can play for a buyback once your bankroll drops below $${BUYBACK_BELOW}.`);
    return BUYBACK_BELOW;
  }

  /** Credits a buyback's winnings to someone at this table. False if they aren't here any more. */
  grantBuyback(token: string, amount: number) {
    const p = this.players.get(token);
    if (!p) return false;
    creditBuyback(p.wallet, amount);
    this.onBuyback(p);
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

  // ─── NPCs ────────────────────────────────────────────────────────────────

  /** Between hands: NPCs who promised their seat leave, and the people waiting sit down. */
  protected seatWaiting() {
    for (const p of this.seatedPlayers()) if (p.npc?.departing) this.npcLeaves(p);
    const order = this.seatOrder();
    for (const p of [...this.players.values()].filter((q) => q.waitingForSeat)) {
      const taken = new Set(this.seatedPlayers().map((q) => q.seat));
      const seat = order.find((s) => !taken.has(s));
      if (seat === undefined) break;
      p.seat = seat;
      p.waitingForSeat = false;
      delete p.sessionStart; // a new session here: the next view takes where they stand now
      this.onSit(p);
    }
  }

  /**
   * Between rounds, NPCs drift in and out: a random head count that runs higher at night and on
   * weekends, at most one arrival or departure a round (except for the first person to sit down),
   * and always one seat left open so a person can join. With no people seated, they all go. A game
   * with an NPC floor (npcFloor) never drops below it while a person sits, in seats people aren't
   * using: one who leaves is replaced straight away.
   */
  protected manageNpcs(arriving = false) {
    if (this.table.npcs === false) return;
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
    // The game's floor, in whatever seats people and those waiting for one leave free.
    const floor = Math.min(this.npcFloor, Math.max(0, this.table.seats - people.length - waiting));
    // At peak NPCs may take every seat (they give one up the moment a person needs it); otherwise
    // one stays open, unless the floor needs it.
    const room = Math.max(floor, this.table.seats - people.length - waiting - (busy >= PEAK ? 0 : 1));
    const go = (p: P) => {
      this.npcLeaves(p);
      movable = movable.filter((q) => q !== p);
      count--;
    };
    const add = () => {
      if (!this.addNpc()) return false;
      count++;
      return true;
    };
    while (count > room && movable.length) go(movable[movable.length - 1]);
    for (const p of [...movable]) if (p.npc!.staying <= 0) go(p);
    const target = Math.max(floor, npcTarget(room, busy));
    if (arriving) while (count < target && add());
    // Well short of the target, two arrive at once; one short, maybe one.
    else if (target - count >= 2) {
      if (add()) add();
    } else if (count < target && Math.random() < 0.5) add();
    else if (count > target && movable.length && Math.random() < 0.35) go(movable[Math.floor(Math.random() * movable.length)]);
    // Never below the floor: anyone who just left is replaced straight away.
    while (count < floor && add());
  }

  private addNpc() {
    const taken = new Set(this.seatedPlayers().map((p) => p.seat));
    const free = [...Array(this.table.seats).keys()].filter((s) => !taken.has(s));
    if (free.length === 0) return false;
    const { name, npc } = this.newNpc(new Set([...this.players.values()].map((p) => p.name)));
    const token = `npc:${newId()}`;
    const start = this.npcBankroll(npc);
    this.players.set(
      token,
      this.newPlayer({
        token,
        id: newId(),
        name,
        seat: free[Math.floor(Math.random() * free.length)],
        // NPC money lives with the NPC, apart from people's wallets, and isn't saved.
        wallet: {
          token,
          bankroll: start,
          history: [start],
          stats: { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: start, rebuys: 0 },
          lastSeen: Date.now(),
        },
        sockets: 0,
        inRound: false,
        leaving: false,
        npc,
        waitingForSeat: false,
        awaySince: null,
      }),
    );
    return true;
  }

  /**
   * The fewest NPCs a table keeps while a person is seated, as long as there are seats for them
   * (people always come first). None unless the game wants company, as Hold'em does.
   */
  protected get npcFloor(): number {
    return 0;
  }

  /** What an NPC sits down with: the starting bankroll, unless the game varies it. */
  protected npcBankroll(_npc: N): number {
    return this.table.startingBankroll;
  }

  protected npcLeaves(p: P) {
    this.players.delete(p.token);
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  protected seatedPlayers() {
    return [...this.players.values()].filter((p) => p.seat !== null).sort((a, b) => a.seat! - b.seat!);
  }

  protected mustGet(token: string) {
    const p = this.players.get(token);
    if (!p) throw new GameError('Join the table first.');
    return p;
  }

  protected seated(token: string) {
    const p = this.mustGet(token);
    if (p.seat === null) throw new GameError("You aren't seated at this table.");
    return p;
  }

  /** Run `fn` after `ms`, showing everyone the deadline; one at a time. */
  protected setDeadline(ms: number, fn: () => void) {
    this.clearTimer();
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.deadline = null;
      fn();
      this.emit();
    }, ms);
  }

  protected clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
  }

  protected touch() {
    this.lastActive = Date.now();
  }

  protected emit() {
    this.touch();
    this.changed();
  }

  destroy() {
    this.clearTimer();
  }
}

export function isGameError(e: unknown): e is Error {
  return e instanceof GameError;
}
