import { randomInt } from 'node:crypto';
import {
  type Bets,
  LIMITS,
  POCKETS,
  type RoulettePhase,
  type RoulettePlayerView,
  type RouletteView,
  betTotal,
  betsProblem,
  colourOf,
  payout,
} from '../../shared/roulette.ts';
import type { RouletteStats } from '../../shared/types.ts';
import { npcName } from '../npc.ts';
import { RULES } from '../rules.ts';
import { GameError, NO_TIMERS, type Seat, Table, type Vacate } from '../table.ts';
import type { Wallet, Wallets } from '../wallets.ts';
import { type RouletteNpc, newRouletteNpc, rouletteNpcBankroll, rouletteNpcBets } from './npc.ts';

/**
 * A roulette table (docs/casino-plan.md, part 4): six seats around one single-zero wheel and one
 * shared layout. Everyone's chips go down while betting is open; the wheel goes once every
 * connected person has pressed Spin, or when the countdown from the first one runs out. The result
 * is drawn as it starts and kept from every view until the ball lands.
 *
 * Money: bets stay in your bankroll while you place them, leave it as the wheel starts, and come
 * back with any winnings when the ball lands. A spin cut off by a restart is refunded (stakedFor).
 */

const SEATS = 6;
const RECENT = 20;
const HISTORY = 80;

export const TIMING = {
  betCountdown: 20_000, // after the first person presses Spin
  spin: 5_000, // the ball rolling, with nobody told where it'll stop
  landed: 6_000, // the number up and winnings paid, before betting opens again
};

export interface RoulettePlayer extends Seat {
  npc: RouletteNpc | null;
  /** Chips going down on the layout, while betting is open. */
  bets: Bets;
  /** Chips riding the wheel, from the moment it starts until they're settled. */
  riding: Bets;
  ready: boolean;
  sameBets: boolean;
  lastBets: Bets | null;
  lastNet: number | null;
  wins: { spot: string; back: number }[];
}

/** What survives a restart: who sat where, and the recent numbers. Bets aren't kept (4.8). */
export interface RouletteSnapshot {
  game: 'roulette';
  code: string;
  look?: string | null;
  public: boolean;
  spin: number;
  recent: number[];
  players: { token: string; id: string; name: string; seat: number | null }[];
}

export const rouletteStats = (w: Wallet): RouletteStats => {
  w.games ??= {};
  return (w.games.roulette ??= { spins: 0, won: 0, biggestWin: 0, net: 0 });
};

const fmt = (n: number) => n.toLocaleString('en-US');

export class RouletteRoom extends Table<RoulettePlayer, RouletteNpc> {
  readonly game = 'roulette' as const;
  phase: RoulettePhase = 'betting';
  spin = 0;
  /** Where the ball will land, or has: drawn as the wheel starts, shown only once it's landed. */
  private result: number | null = null;
  private recent: number[] = [];

  constructor(
    code: string,
    private readonly onChange: (room: RouletteRoom) => void,
    wallets: Wallets,
    opts: { look?: string | null; npcs?: boolean } = {},
  ) {
    super(code, wallets, { seats: SEATS, startingBankroll: RULES.startingBankroll, npcs: opts.npcs }, opts.look ?? null);
  }

  // ─── The shared table's hooks (server/table.ts) ────────────────────────

  protected get betweenHands() {
    return this.phase === 'betting';
  }

  protected newPlayer(seat: Seat & { npc: RouletteNpc | null }): RoulettePlayer {
    return { ...seat, bets: {}, riding: {}, ready: false, sameBets: false, lastBets: null, lastNet: null, wins: [] };
  }

  protected newNpc(taken: Set<string>) {
    return { name: npcName(taken), npc: newRouletteNpc() };
  }

  protected npcBankroll(npc: RouletteNpc) {
    return rouletteNpcBankroll(npc);
  }

  protected vacate(p: RoulettePlayer, why: Vacate) {
    p.ready = false;
    p.sameBets = false;
    // Someone bumped from their seat finds their chips where they left them when they're back.
    if (why !== 'bumped') p.bets = {};
  }

  protected leaveMidHand(p: RoulettePlayer) {
    // Their bets ride; they're paid when the ball lands, and their seat frees after.
    p.leaving = true;
    p.ready = false;
    p.sameBets = false;
  }

  protected onAway() {
    this.maybeSpin();
  }

  protected onSeated() {
    this.npcBets();
    this.maybeSpin();
  }

  protected onSeatsChanged() {
    this.maybeSpin();
  }

  protected changed() {
    this.onChange(this);
  }

  // ─── Betting ───────────────────────────────────────────────────────────

  /** Your chips on the layout, all of them, in place of what you had down. */
  setBets(token: string, bets: unknown) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('No more bets: the wheel is spinning.');
    const problem = betsProblem(bets, p.wallet.bankroll);
    if (problem) throw new GameError(problem);
    p.bets = { ...(bets as Bets) };
    if (betTotal(p.bets) === 0) p.ready = false;
    this.maybeSpin();
    this.emit();
  }

  setReady(token: string, ready: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('The wheel is already spinning.');
    if (ready && betTotal(p.bets) === 0) throw new GameError('Put some chips on the layout first.');
    p.ready = ready;
    this.maybeSpin();
    this.emit();
  }

  /** A ready player doesn't wait out the countdown; anyone still betting sits this spin out. */
  spinNow(token: string) {
    const p = this.seated(token);
    if (this.phase !== 'betting' || !this.deadline) return;
    if (!p.ready) throw new GameError('Put your chips down and press Spin first.');
    this.addLog(`${p.name} spun without waiting`, 'info');
    this.startSpin();
    this.emit();
  }

  /** While a spin lands: go again with the same bets as soon as betting opens. */
  setSameBets(token: string, on: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'landed') throw new GameError('You can only choose that while the ball lands.');
    if (on && !this.canRepeat(p)) throw new GameError("You can't cover the same bets again.");
    p.sameBets = on;
    this.emit();
  }

  private canRepeat(p: RoulettePlayer) {
    return !!p.lastBets && betsProblem(p.lastBets, p.wallet.bankroll) === null && betTotal(p.lastBets) > 0;
  }

  private maybeSpin() {
    if (this.phase !== 'betting') return;
    const seated = this.seatedPlayers();
    // NPCs bet as soon as betting opens, but the wheel only goes for a person.
    if (!seated.some((p) => p.ready && !p.npc)) {
      this.clearTimer();
      return;
    }
    if (seated.every((p) => p.ready || p.npc || p.sockets === 0)) this.startSpin();
    else if (!this.deadline && !NO_TIMERS) this.setDeadline(TIMING.betCountdown, () => this.startSpin());
  }

  // ─── The spin ──────────────────────────────────────────────────────────

  private startSpin() {
    if (this.phase !== 'betting') return;
    this.clearTimer();
    const players = this.seatedPlayers().filter((p) => p.ready && betTotal(p.bets) > 0);
    if (players.length === 0) return;
    this.spin++;
    this.phase = 'spinning';
    for (const p of this.players.values()) {
      p.wins = [];
      p.sameBets = false;
      p.inRound = false;
    }
    for (const p of players) {
      p.ready = false;
      // Their bankroll moved since they placed them (another table, say): those bets come off.
      if (betsProblem(p.bets, p.wallet.bankroll)) {
        this.addLog(`${p.name}'s bets came off: not enough in the bankroll`, 'info');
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
    // Anyone seated who wasn't ready keeps their chips on the layout for the next spin.
    this.result = randomInt(POCKETS);
    this.addLog('No more bets', 'info');
    this.setDeadline(TIMING.spin, () => this.land());
  }

  private land() {
    const n = this.result!;
    this.phase = 'landed';
    this.recent.unshift(n);
    this.recent.length = Math.min(this.recent.length, RECENT);
    this.addLog(`${n} ${colourOf(n)}`, 'info');
    for (const p of this.seatedPlayers().filter((q) => q.inRound)) {
      const staked = betTotal(p.riding);
      const { back, wins } = payout(p.riding, n);
      p.wallet.bankroll += back;
      p.wins = wins;
      const net = back - staked;
      p.lastNet = net;
      if (p.npc) p.npc.staying--;
      else {
        const s = rouletteStats(p.wallet);
        s.spins++;
        if (net > 0) s.won++;
        s.biggestWin = Math.max(s.biggestWin, net);
        s.net += net;
      }
      p.wallet.lastSeen = Date.now();
      p.wallet.stats.peak = Math.max(p.wallet.stats.peak, p.wallet.bankroll);
      p.wallet.history.push(p.wallet.bankroll);
      if (p.wallet.history.length > HISTORY) p.wallet.history.splice(0, p.wallet.history.length - HISTORY);
      // Go again with the same bets unless they choose otherwise, or seem to have walked away.
      p.sameBets = p.sockets > 0 && !p.leaving && this.canRepeat(p);
      if (net > 0) this.addLog(`${p.name} won $${fmt(net)}`, 'win');
      else if (net < 0) this.addLog(`${p.name} lost $${fmt(-net)}`, 'lose');
      else this.addLog(`${p.name} broke even`, 'push');
    }
    this.setDeadline(TIMING.landed, () => this.openBetting());
  }

  private openBetting() {
    this.clearTimer();
    this.phase = 'betting';
    this.result = null;
    for (const p of this.players.values()) {
      p.riding = {};
      p.inRound = false;
      p.ready = false;
      if (p.leaving) {
        p.seat = null;
        p.leaving = false;
        p.bets = {};
        p.sameBets = false;
      }
      if (p.sameBets && p.seat !== null && p.sockets > 0 && this.canRepeat(p)) {
        p.bets = { ...p.lastBets! };
        p.ready = true;
      }
      p.sameBets = false;
      // Chips left down from before, that can't be covered now, come off.
      if (betsProblem(p.bets, p.wallet.bankroll)) p.bets = {};
    }
    this.seatWaiting();
    this.manageNpcs(!this.seatedPlayers().some((p) => p.npc));
    this.npcBets();
    this.maybeSpin();
  }

  // ─── NPCs ──────────────────────────────────────────────────────────────

  /** Every seated NPC puts chips down for the coming spin (or sits it out), buying more if low. */
  private npcBets() {
    if (this.phase !== 'betting') return;
    for (const p of this.seatedPlayers()) {
      if (!p.npc || p.ready) continue;
      if (p.wallet.bankroll < p.npc.unit) {
        p.wallet.bankroll += rouletteNpcBankroll(p.npc);
        p.wallet.history.push(p.wallet.bankroll);
        this.addLog(`${p.name} bought more chips`, 'info');
      }
      p.bets = rouletteNpcBets(p.npc, p.wallet.bankroll, p.lastNet);
      p.ready = betTotal(p.bets) > 0;
      if (!p.ready) p.lastNet = null;
    }
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  // The same for everyone: every chip on the layout is in plain sight, and the result in nobody's.
  view(_viewer?: string | null): RouletteView {
    return {
      game: 'roulette',
      code: this.code,
      phase: this.phase,
      spin: this.spin,
      players: this.seatedPlayers().map((p) => this.playerView(p)),
      result: this.phase === 'landed' ? this.result : null,
      recent: [...this.recent],
      seats: SEATS,
      limits: LIMITS,
      deadline: this.deadline,
      log: this.log,
      now: Date.now(),
      waiting: [...this.players.values()].filter((p) => p.waitingForSeat).map((p) => ({ id: p.id, name: p.name })),
      public: this.isPublic,
      theme: this.dressedIn,
      secret: !!this.theme,
    };
  }

  private playerView(p: RoulettePlayer): RoulettePlayerView {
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
      sameBets: p.sameBets,
      lastBets: p.lastBets,
      lastNet: p.lastNet,
      wins: p.wins,
    };
  }

  /** Money this token has on a wheel still spinning: refunded if the server restarts. */
  stakedFor(token: string) {
    const p = this.players.get(token);
    if (!p || !p.inRound || this.phase !== 'spinning') return 0;
    return betTotal(p.riding);
  }

  snapshot(): RouletteSnapshot {
    return {
      game: 'roulette',
      code: this.code,
      look: this.look,
      public: this.isPublic,
      spin: this.spin,
      recent: [...this.recent],
      // NPCs aren't saved: new ones wander in when people come back.
      players: [...this.players.values()].filter((p) => !p.npc).map((p) => ({ token: p.token, id: p.id, name: p.name, seat: p.seat })),
    };
  }

  static restore(s: RouletteSnapshot, onChange: (room: RouletteRoom) => void, wallets: Wallets): RouletteRoom {
    const room = new RouletteRoom(s.code, onChange, wallets, { look: s.look ?? null });
    room.spin = s.spin;
    room.isPublic = room.theme ? false : s.public;
    room.recent = s.recent.filter((n) => Number.isInteger(n) && n >= 0 && n < POCKETS).slice(0, RECENT);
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
