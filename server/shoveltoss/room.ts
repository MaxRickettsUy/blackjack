import { randomInt } from 'node:crypto';
import {
  type Bets,
  type Landing,
  LANDINGS,
  RESULTS,
  TOSS_MS,
  type ShovelPhase,
  type ShovelPlayerView,
  type ShoveltossView,
  betTotal,
  betsProblem,
  landingOf,
  payout,
} from '../../shared/shoveltoss.ts';
import type { ShoveltossStats } from '../../shared/types.ts';
import { npcName } from '../npc.ts';
import { NPC_BANKROLL } from '../rules.ts';
import { GameError, NO_TIMERS, type Seat, Table, type Vacate } from '../table.ts';
import { noteObjectives } from '../objectives.ts';
import type { Wallet, Wallets } from '../wallets.ts';
import { type ShovelNpc, newShovelNpc, shovelNpcBankroll, shovelNpcBets } from './npc.ts';

/**
 * A Shoveltoss table (docs/shoveltoss-plan.md): six seats around one pit and one shared layout.
 * Everyone's chips go down while betting is open, against a clock that starts as it opens, as the
 * shooter's does at craps. The house tosses once every connected person has pressed Toss, or when
 * the clock runs out, and every chip on the layout rides, Toss pressed or not. A clock that runs
 * out with no person's chips down stops, and starts again when someone bets. The landing is drawn
 * as the shovel goes up and kept from every view until it comes down.
 *
 * Money: bets stay in your bankroll while you place them, leave it as the shovel goes up, and
 * come back with any winnings when it lands. A toss cut off by a restart is refunded (stakedFor).
 */

const SEATS = 6;
const RECENT = 50;
const HISTORY = 80;

export const TIMING = {
  betCountdown: 20_000, // from betting opening (or the first chips after a quiet clock) to the toss
  toss: TOSS_MS, // the shovel in the air, with nobody told how it'll land
  landed: 6_000, // the landing called and winnings paid, before betting opens again
};

export interface ShovelPlayer extends Seat {
  npc: ShovelNpc | null;
  /** Chips going down on the layout, while betting is open. */
  bets: Bets;
  /** Chips riding the toss, from the moment the shovel goes up until they're settled. */
  riding: Bets;
  ready: boolean;
  lastBets: Bets | null;
  lastNet: number | null;
  wins: ShovelPlayerView['wins'];
}

/** What survives a restart: who sat where, and the recent landings. Bets aren't kept. */
export interface ShoveltossSnapshot {
  game: 'shoveltoss';
  code: string;
  look?: string | null;
  public: boolean;
  toss: number;
  recent: Landing[];
  players: { token: string; id: string; name: string; seat: number | null }[];
}

export const shoveltossStats = (w: Wallet): ShoveltossStats => {
  w.games ??= {};
  return (w.games.shoveltoss ??= { tosses: 0, won: 0, sticks: 0, biggestWin: 0, net: 0 });
};

const isLanding = (l: unknown): l is Landing => LANDINGS.some((x) => x.landing === l);

export class ShoveltossRoom extends Table<ShovelPlayer, ShovelNpc> {
  readonly game = 'shoveltoss' as const;
  phase: ShovelPhase = 'betting';
  toss = 0;
  /** How the shovel will land, or has: drawn as it goes up, shown only once it's down. */
  private landing: Landing | null = null;
  private recent: Landing[] = [];
  /** The clock ran out with no person's chips down: it waits for some before starting again. */
  private quiet = false;

  constructor(
    code: string,
    private readonly onChange: (room: ShoveltossRoom) => void,
    wallets: Wallets,
    opts: { look?: string | null; npcs?: boolean } = {},
    /** Picks the toss: 0 to RESULTS - 1. Tests pass their own. */
    private readonly draw: () => number = () => randomInt(RESULTS),
  ) {
    super(code, wallets, { seats: SEATS, npcBankroll: NPC_BANKROLL, npcs: opts.npcs }, opts.look ?? null);
  }

  // ─── The shared table's hooks (server/table.ts) ────────────────────────

  protected get betweenHands() {
    return this.phase === 'betting';
  }

  protected newPlayer(seat: Seat & { npc: ShovelNpc | null }): ShovelPlayer {
    return { ...seat, bets: {}, riding: {}, ready: false, lastBets: null, lastNet: null, wins: [] };
  }

  protected newNpc(taken: Set<string>) {
    return { name: npcName(taken), npc: newShovelNpc() };
  }

  protected npcBankroll(npc: ShovelNpc) {
    return shovelNpcBankroll(npc);
  }

  protected vacate(p: ShovelPlayer, why: Vacate) {
    p.ready = false;
    // Someone bumped from their seat finds their chips where they left them when they're back.
    if (why !== 'bumped') p.bets = {};
  }

  protected leaveMidHand(p: ShovelPlayer) {
    // Their bets ride; they're paid when the shovel lands, and their seat frees after.
    p.leaving = true;
    p.ready = false;
  }

  protected onAway() {
    this.maybeToss();
  }

  // Someone back at the table: the clock starts if it was waiting for a person.
  protected onConnect() {
    this.maybeToss();
  }

  protected onSeated() {
    this.npcBets();
    this.maybeToss();
  }

  protected onSeatsChanged() {
    this.maybeToss();
  }

  protected changed() {
    this.onChange(this);
  }

  // ─── Betting ───────────────────────────────────────────────────────────

  /** Your chips on the layout, all of them, in place of what you had down. */
  setBets(token: string, bets: unknown) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('No more bets: the shovel is in the air.');
    const problem = betsProblem(bets, p.wallet.bankroll);
    if (problem) throw new GameError(problem);
    p.bets = { ...(bets as Bets) };
    if (betTotal(p.bets) === 0) p.ready = false;
    this.maybeToss();
    this.emit();
  }

  setReady(token: string, ready: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('The shovel is already in the air.');
    if (ready && betTotal(p.bets) === 0) throw new GameError('Put some chips on the layout first.');
    p.ready = ready;
    this.maybeToss();
    this.emit();
  }

  /** A ready player doesn't wait out the clock; everyone's chips on the layout go up with it. */
  tossNow(token: string) {
    const p = this.seated(token);
    if (this.phase !== 'betting' || !this.deadline) return;
    if (!p.ready) throw new GameError('Put your chips down and press Toss first.');
    this.startToss();
    this.emit();
  }

  private maybeToss() {
    if (this.phase !== 'betting') return;
    const people = this.seatedPlayers().filter((p) => !p.npc);
    // Everyone here has pressed Toss: no need to wait. (NPCs bet as soon as betting opens, but the
    // shovel only goes up for a person.)
    if (people.some((p) => p.ready) && people.every((p) => p.ready || p.sockets === 0)) return this.startToss();
    // Nobody here to bet: no clock.
    if (!people.some((p) => p.sockets > 0)) return this.clearTimer();
    const down = people.some((p) => betTotal(p.bets) > 0);
    if (down) this.quiet = false;
    if (!this.deadline && !this.quiet && !NO_TIMERS) this.setDeadline(TIMING.betCountdown, () => this.clockRanOut());
  }

  /** Time's up: up it goes with whatever's on the layout, or the clock waits for someone to bet. */
  private clockRanOut() {
    if (this.seatedPlayers().some((p) => !p.npc && betTotal(p.bets) > 0)) this.startToss();
    else this.quiet = true;
  }

  // ─── The toss ──────────────────────────────────────────────────────────

  private startToss() {
    if (this.phase !== 'betting') return;
    this.clearTimer();
    // Every chip on the layout rides, whether or not its owner pressed Toss.
    const players = this.seatedPlayers().filter((p) => betTotal(p.bets) > 0);
    if (players.length === 0) return;
    this.toss++;
    this.phase = 'tossing';
    for (const p of this.players.values()) {
      p.wins = [];
      p.inRound = false;
    }
    for (const p of players) {
      p.ready = false;
      // Their bankroll moved since they placed them (another table, say): those bets come off.
      if (betsProblem(p.bets, p.wallet.bankroll)) {
        p.bets = {};
        continue;
      }
      p.riding = p.bets;
      p.bets = {};
      p.wallet.bankroll -= betTotal(p.riding);
      p.lastBets = { ...p.riding };
      p.lastNet = null;
      p.inRound = true;
    }
    this.landing = landingOf(this.draw());
    this.setDeadline(TIMING.toss, () => this.land());
  }

  private land() {
    const landing = this.landing!;
    this.phase = 'landed';
    this.recent.unshift(landing);
    this.recent.length = Math.min(this.recent.length, RECENT);
    for (const p of this.seatedPlayers().filter((q) => q.inRound)) {
      const staked = betTotal(p.riding);
      const { back, wins } = payout(p.riding, landing);
      p.wallet.bankroll += back;
      p.wins = wins;
      const net = back - staked;
      p.lastNet = net;
      if (p.npc) p.npc.staying--;
      else {
        const s = shoveltossStats(p.wallet);
        s.tosses++;
        if (net > 0) s.won++;
        if (wins.some((w) => w.bet === 'stick' || w.bet === 'perfect')) s.sticks++;
        s.biggestWin = Math.max(s.biggestWin, net);
        s.net += net;
        noteObjectives(p.wallet, ['shoveltoss.toss', ...(wins.some((w) => w.bet === 'stick') ? (['shoveltoss.stick'] as const) : [])]);
      }
      p.wallet.lastSeen = Date.now();
      p.wallet.stats.peak = Math.max(p.wallet.stats.peak, p.wallet.bankroll);
      p.wallet.history.push(p.wallet.bankroll);
      if (p.wallet.history.length > HISTORY) p.wallet.history.splice(0, p.wallet.history.length - HISTORY);
    }
    this.setDeadline(TIMING.landed, () => this.openBetting());
  }

  private openBetting() {
    this.clearTimer();
    this.phase = 'betting';
    this.quiet = false;
    this.landing = null;
    for (const p of this.players.values()) {
      p.riding = {};
      p.inRound = false;
      p.ready = false;
      if (p.leaving) {
        p.seat = null;
        p.leaving = false;
        p.bets = {};
      }
      // Chips left down from before, that can't be covered now, come off.
      if (betsProblem(p.bets, p.wallet.bankroll)) p.bets = {};
    }
    this.seatWaiting();
    this.manageNpcs(!this.seatedPlayers().some((p) => p.npc));
    this.npcBets();
    this.maybeToss();
  }

  // ─── NPCs ──────────────────────────────────────────────────────────────

  /** Every seated NPC puts chips down for the coming toss (or sits it out), buying more if low. */
  private npcBets() {
    if (this.phase !== 'betting') return;
    for (const p of this.seatedPlayers()) {
      if (!p.npc || p.ready) continue;
      if (p.wallet.bankroll < p.npc.unit) {
        p.wallet.bankroll += shovelNpcBankroll(p.npc);
        p.wallet.history.push(p.wallet.bankroll);
      }
      p.bets = shovelNpcBets(p.npc, p.wallet.bankroll, this.recent[0] ?? null);
      p.ready = betTotal(p.bets) > 0;
      if (!p.ready) p.lastNet = null;
    }
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  // The same for everyone: every chip on the layout is in plain sight, and the landing in nobody's.
  view(_viewer?: string | null): ShoveltossView {
    return {
      game: 'shoveltoss',
      code: this.code,
      phase: this.phase,
      toss: this.toss,
      players: this.seatedPlayers().map((p) => this.playerView(p)),
      landing: this.phase === 'landed' ? this.landing : null,
      recent: [...this.recent],
      seats: SEATS,
      deadline: this.deadline,
      now: Date.now(),
      waiting: [...this.players.values()].filter((p) => p.waitingForSeat).map((p) => ({ id: p.id, name: p.name })),
      public: this.isPublic,
      theme: this.dressedIn,
      secret: !!this.theme,
      nets: this.sessionNets(),
    };
  }

  private playerView(p: ShovelPlayer): ShovelPlayerView {
    return {
      id: p.id,
      name: p.name,
      emoji: p.wallet.emoji ?? null,
      npc: !!p.npc,
      seat: p.seat!,
      connected: !!p.npc || p.sockets > 0,
      bank: p.wallet.bankroll,
      bets: this.phase === 'betting' ? { ...p.bets } : { ...p.riding },
      ready: p.ready,
      lastBets: p.lastBets,
      lastNet: p.lastNet,
      wins: p.wins,
    };
  }

  /** Money this token has on a toss still in the air: refunded if the server restarts. */
  stakedFor(token: string) {
    const p = this.players.get(token);
    if (!p || !p.inRound || this.phase !== 'tossing') return 0;
    return betTotal(p.riding);
  }

  snapshot(): ShoveltossSnapshot {
    return {
      game: 'shoveltoss',
      code: this.code,
      look: this.look,
      public: this.isPublic,
      toss: this.toss,
      recent: [...this.recent],
      // NPCs aren't saved: new ones wander in when people come back.
      players: [...this.players.values()].filter((p) => !p.npc).map((p) => ({ token: p.token, id: p.id, name: p.name, seat: p.seat })),
    };
  }

  static restore(s: ShoveltossSnapshot, onChange: (room: ShoveltossRoom) => void, wallets: Wallets): ShoveltossRoom {
    const room = new ShoveltossRoom(s.code, onChange, wallets, { look: s.look ?? null });
    room.toss = s.toss;
    room.isPublic = room.theme ? false : s.public;
    room.recent = (s.recent ?? []).filter(isLanding).slice(0, RECENT);
    for (const q of s.players) {
      const p = room.newPlayer({
        token: q.token,
        id: q.id,
        name: q.name,
        seat: q.seat,
        wallet: wallets.get(q.token),
        sockets: 0,
        inRound: false,
        leaving: false,
        npc: null,
        waitingForSeat: false,
        // Back after a restart: away until they reconnect, so an empty seat is freed in time.
        awaySince: Date.now(),
      });
      room.players.set(q.token, p);
    }
    return room;
  }
}
