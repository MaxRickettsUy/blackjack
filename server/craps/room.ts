import { randomInt } from 'node:crypto';
import {
  type Bets,
  type CrapsPhase,
  type CrapsPlayerView,
  type CrapsView,
  type Dice,
  LIMITS,
  type Outcome,
  type Point,
  type Throw,
  betTotal,
  betsProblem,
  canTakeDown,
  contractBets,
  isPoint,
  judge,
  nextPoint,
  stickmanCall,
  tidy,
} from '../../shared/craps.ts';
import type { CrapsStats } from '../../shared/types.ts';
import { npcName, randInt } from '../npc.ts';
import { RULES } from '../rules.ts';
import { GameError, NO_TIMERS, type Seat, Table, type Vacate } from '../table.ts';
import type { Wallet, Wallets } from '../wallets.ts';
import { type CrapsNpc, crapsNpcBankroll, crapsNpcBets, crapsNpcLow, newCrapsNpc } from './npc.ts';

/**
 * A craps table (docs/craps-plan.md, part 5): six seats round one layout, and the dice going round
 * them. The shooter throws when they're ready, after a short pause for everyone to bet; the dice
 * are drawn as they leave the shooter's hand and kept from every view until they land. Then every
 * bet on the felt is settled, and betting opens again for the next throw.
 *
 * Money: a bet leaves your bankroll the moment it goes down and sits on the table, counted in your
 * wallet's `onTables` (as Hold'em chips are) so profit and buybacks see it, until it's taken down,
 * lost, or comes back with its winnings. Bets aren't saved: after a restart, reconcileChips
 * (server/games.ts) hands back everything that was on the felt.
 *
 * There are no rounds. A shooter's hand runs from their first come-out to their seven-out, and
 * seats, NPCs and the shooting order change between throws.
 */

const SEATS = 6;
const RECENT = 20;
const HISTORY = 80;

export const TIMING = {
  rollWakes: 3_000, // from betting opening to the shooter's Roll button waking
  shooterClock: 20_000, // from then until the stickman throws for them (or the dice pass, on a come-out)
  throw: 1_500, // the dice tumbling, with nobody told how they'll land
  result: 3_000, // the throw called and the felt settled, before betting opens again
  npcThrow: [1_000, 5_000], // an NPC shooter's wait after Roll wakes: 4 to 8 seconds after betting opens
};

/** Missed throws in a row before the dice pass to the next shooter. */
const MISSES_TO_PASS = 2;

export interface CrapsPlayer extends Seat {
  npc: CrapsNpc | null;
  /** Chips on the felt, by bet: already out of the bankroll. */
  bets: Bets;
  /** Takes the dice when they come round. */
  shoots: boolean;
  /** Done betting for this throw: when every person here is, an NPC shooter throws at once. */
  ready: boolean;
  outcomes: Outcome[];
  lastNet: number | null;
  /** Winnings less losses in this shooter's hand, and whether they've had money on a throw of it. */
  handNet: number;
  inHand: boolean;
}

/** What survives a restart: who sat where, the recent throws and the table's record. Bets are refunded (5.4). */
export interface CrapsSnapshot {
  game: 'craps';
  code: string;
  look?: string | null;
  public: boolean;
  throws: number;
  recent: Throw[];
  longest: { name: string; throws: number } | null;
  /** The seat the dice were last with, so the next shooter is the one after. */
  lastShooterSeat: number | null;
  players: { token: string; id: string; name: string; seat: number | null; shoots: boolean }[];
}

export const crapsStats = (w: Wallet): CrapsStats => {
  w.games ??= {};
  return (w.games.craps ??= { hands: 0, won: 0, pointsMade: 0, longestHand: 0, biggestWin: 0, net: 0 });
};

const fmt = (n: number) => n.toLocaleString('en-US');

const validDice = (d: unknown): d is Dice =>
  Array.isArray(d) && d.length === 2 && d.every((n) => Number.isInteger(n) && n >= 1 && n <= 6);

export class CrapsRoom extends Table<CrapsPlayer, CrapsNpc> {
  readonly game = 'craps' as const;
  phase: CrapsPhase = 'betting';
  point: Point | null = null;
  throws = 0;
  /** The token holding the dice, or null if nobody can shoot. */
  private shooter: string | null = null;
  private lastShooterSeat: number | null = null;
  /** Throws in the shooter's hand so far. */
  private handThrows = 0;
  /** Points the shooter has made this hand. */
  private handPoints = 0;
  /** The stickman threw for the shooter this many times running. */
  private misses = 0;
  /** Who last let the dice pass them by, so they aren't handed straight back. */
  private declined: string | null = null;
  /** How long an NPC shooter waits once Roll wakes, unless everyone's ready sooner. */
  private npcWait = 0;
  /** A shooter's hand ended since NPCs last came and went. */
  private handEnded = false;
  /** NPC bets the checks refused: none, if their personalities are right (test/craps.test.ts). */
  npcRefused = 0;
  /** When the shooter may throw. */
  private rollFrom: number | null = null;
  /** The dice in the air, or on the felt: drawn as they're thrown, shown only once they've landed. */
  private dice: Dice | null = null;
  private call: string | null = null;
  private recent: Throw[] = [];
  /** Two fair dice. Tests swap this for dice they choose. */
  rollDice: () => Dice = () => [randomInt(1, 7), randomInt(1, 7)];
  private longest: { name: string; throws: number } | null = null;

  constructor(
    code: string,
    private readonly onChange: (room: CrapsRoom) => void,
    wallets: Wallets,
    opts: { look?: string | null; npcs?: boolean } = {},
  ) {
    super(code, wallets, { seats: SEATS, startingBankroll: RULES.startingBankroll, npcs: opts.npcs }, opts.look ?? null);
  }

  // ─── The shared table's hooks (server/table.ts) ────────────────────────

  /** Between throws, seats can change. A seat with bets that can't come down is held (inRound). */
  protected get betweenHands() {
    return this.phase !== 'throwing';
  }

  protected newPlayer(seat: Seat & { npc: CrapsNpc | null }): CrapsPlayer {
    return { ...seat, bets: {}, shoots: true, ready: false, outcomes: [], lastNet: null, handNet: 0, inHand: false };
  }

  protected newNpc(taken: Set<string>) {
    return { name: npcName(taken), npc: newCrapsNpc() };
  }

  protected npcBankroll(npc: CrapsNpc) {
    return crapsNpcBankroll(npc);
  }

  /** An NPC leaving with the dice passes them first. Their chips on the felt go with them (NPC money isn't anyone's). */
  protected npcLeaves(p: CrapsPlayer, why: string) {
    if (this.shooter === p.token) {
      p.seat = null;
      this.passDice(null);
    }
    super.npcLeaves(p, why);
  }

  protected vacate(p: CrapsPlayer, _why: Vacate) {
    // Nothing left on the felt can be a contract here (the seat would be held), so it all comes back.
    this.takeDown(p, Object.keys(p.bets));
    if (this.shooter === p.token && this.phase === 'betting') this.passDice(`${p.name} left, so the dice pass`);
  }

  protected leaveMidHand(p: CrapsPlayer) {
    // What can come down does; a Pass or Come bet on a number rides and pays their wallet, and their
    // seat frees once it's decided.
    p.leaving = true;
    if (this.phase !== 'throwing') this.takeDown(p, Object.keys(p.bets).filter((id) => canTakeDown(id, this.point)));
    if (this.shooter === p.token && this.phase === 'betting') this.passDice(`${p.name} left, so the dice pass`);
    this.afterChange();
  }

  protected onAway() {
    this.offerDice();
  }

  protected onConnect() {
    this.offerDice();
  }

  protected onSeated() {
    this.npcBets();
    this.offerDice();
  }

  protected onSeatsChanged() {
    this.clearOutNpcs();
    this.offerDice();
  }

  protected changed() {
    this.onChange(this);
  }

  // ─── Money on the felt ─────────────────────────────────────────────────

  /** Moves `amount` from the bankroll onto the table (or back, when negative). */
  private move(p: CrapsPlayer, amount: number) {
    p.wallet.bankroll -= amount;
    this.onFelt(p, amount);
  }

  /** Keeps a person's `onTables` in step with what they have on this felt. */
  private onFelt(p: CrapsPlayer, change: number) {
    if (p.npc || change === 0) return;
    const on = (p.wallet.onTables ?? 0) + change;
    if (on > 0) p.wallet.onTables = on;
    else delete p.wallet.onTables;
  }

  /** Takes these bets off the felt and back to the bankroll. */
  private takeDown(p: CrapsPlayer, ids: string[]) {
    let back = 0;
    for (const id of ids) {
      back += p.bets[id] ?? 0;
      delete p.bets[id];
    }
    if (back) this.move(p, -back);
  }

  chipsHeld(token: string) {
    const p = this.players.get(token);
    return p ? betTotal(p.bets) : 0;
  }

  /** Craps bets live on the table (chipsHeld), so nothing is "riding" in the sense the save refunds. */
  stakedFor(_token: string) {
    return 0;
  }

  // ─── Betting ───────────────────────────────────────────────────────────

  /** Sets some of your bets to the amounts given (0 takes one down), leaving the rest as they are. */
  setBets(token: string, changes: unknown) {
    const p = this.seated(token);
    if (this.phase === 'throwing') throw new GameError('Dice are out: no more bets.');
    if (p.leaving) throw new GameError("You've left this table.");
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new GameError("Those bets don't make sense.");
    const next = tidy({ ...p.bets, ...(changes as Bets) });
    // Validated before tidying too, so a bad amount is named rather than dropped.
    const problem = betsProblem(p.bets, { ...p.bets, ...(changes as object) }, this.point, p.wallet.bankroll);
    if (problem) throw new GameError(problem);
    this.move(p, betTotal(next) - betTotal(p.bets));
    p.bets = next;
    this.afterChange();
    // Nobody holding the dice: the first person to put down a line bet takes them.
    if (!this.shooter && this.point === null && this.hasLineBet(p) && this.canShoot(p)) this.giveDice(p);
    this.emit();
  }

  /** Takes down everything that can come down. */
  clearBets(token: string) {
    const p = this.seated(token);
    if (this.phase === 'throwing') throw new GameError('Dice are out: no more bets.');
    this.takeDown(p, Object.keys(p.bets).filter((id) => canTakeDown(id, this.point)));
    this.afterChange();
    this.emit();
  }

  setShoots(token: string, on: boolean) {
    const p = this.seated(token);
    p.shoots = on;
    if (!on && this.shooter === token && this.phase === 'betting') this.passDice(`${p.name} passed the dice`);
    else if (on) this.offerDice();
    this.emit();
  }

  /** Done betting (or not) for this throw. An NPC shooter throws as soon as every person here is. */
  setReady(token: string, ready: boolean) {
    const p = this.seated(token);
    // Only while betting is open: pressed while the last throw is being settled, it would carry into
    // the next betting round and send an NPC's throw off before anyone had time to bet.
    if (this.phase !== 'betting') throw new GameError('Wait for betting to open.');
    p.ready = ready;
    this.startClock();
    this.emit();
  }

  /** The shooter throws. */
  roll(token: string) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('The dice are already out.');
    // Dice nobody holds (everyone let them pass): whoever wants them takes them, with no pause, as
    // everyone has had time to bet.
    if (!this.shooter && this.canShoot(p)) {
      this.giveDice(p);
      this.rollFrom = Date.now();
    }
    if (this.shooter !== token) throw new GameError("You don't have the dice.");
    if (this.rollFrom !== null && Date.now() < this.rollFrom) throw new GameError('Give everyone a moment to bet.');
    if (this.point === null && !this.hasLineBet(p)) throw new GameError("Bet the Pass Line or Don't Pass to shoot.");
    this.misses = 0;
    this.startThrow();
    this.emit();
  }

  private hasLineBet(p: CrapsPlayer) {
    return (p.bets.pass ?? 0) > 0 || (p.bets.dont ?? 0) > 0;
  }

  /**
   * A seat with bets that can't come down, or chips in the air, is in play and can't be freed. So is
   * an NPC with the dice: they never leave while they're shooting.
   */
  private afterChange() {
    for (const p of this.players.values()) {
      p.inRound =
        betTotal(contractBets(p.bets, this.point)) > 0 ||
        (this.phase === 'throwing' && betTotal(p.bets) > 0) ||
        (!!p.npc && p.token === this.shooter);
    }
  }

  // ─── The dice going round ──────────────────────────────────────────────

  private canShoot(p: CrapsPlayer) {
    return p.seat !== null && p.shoots && !p.leaving && (!!p.npc || p.sockets > 0);
  }

  /** Someone at the table connected and seated: throws only happen while a person is watching. */
  private anyoneHere() {
    return this.seatedPlayers().some((p) => !p.npc && p.sockets > 0);
  }

  /** Gives the dice to the next shooter if nobody has them, and keeps the shooter's clock right. */
  private offerDice() {
    if (this.phase !== 'betting') return;
    const holder = this.shooter ? this.players.get(this.shooter) : undefined;
    // An away shooter on a come-out: the dice go on without them. (With a point on, the stickman
    // throws for them, until they've missed enough to pass.)
    if (holder && this.point === null && !holder.npc && holder.sockets === 0) return this.passDice(`${holder.name} is away, so the dice pass`);
    if (!holder) {
      const next = this.nextShooter(this.lastShooterSeat, this.declined);
      if (next) this.giveDice(next);
      else this.clearTimer();
      return;
    }
    this.startClock();
  }

  /** The next seat round from `after` that can shoot, other than `skip`. */
  private nextShooter(after: number | null, skip: string | null = null): CrapsPlayer | undefined {
    const seated = this.seatedPlayers().filter((p) => this.canShoot(p) && p.token !== skip);
    if (!seated.length) return undefined;
    if (after === null) return seated[0];
    return seated.find((p) => p.seat! > after) ?? seated[0];
  }

  private giveDice(p: CrapsPlayer) {
    if (this.shooter !== p.token) {
      this.shooter = p.token;
      this.lastShooterSeat = p.seat;
      this.handThrows = 0;
      this.handPoints = 0;
      this.misses = 0;
      this.rollFrom = null;
      this.addLog(`${p.name} has the dice`, 'info');
    }
    this.declined = null;
    this.npcWait = randInt(TIMING.npcThrow[0], TIMING.npcThrow[1]);
    // An NPC handed the dice on a come-out bets the line so they can shoot.
    if (p.npc && this.phase === 'betting') this.npcBet(p);
    this.afterChange();
    this.startClock();
  }

  /**
   * The dice go to the next shooter. After a seven-out (`why` null) that may be the same person, if
   * nobody else can shoot; when a shooter leaves, stops shooting, misses their throws or has no
   * line bet, it's someone else, and if there's nobody, nobody holds the dice until a person picks
   * them up (a line bet on a come-out, or Roll). With a point on, the next shooter carries on with it.
   */
  private passDice(why: string | null) {
    const from = this.shooter ? this.players.get(this.shooter) : undefined;
    if (why) this.addLog(why, 'info');
    this.endHand();
    this.shooter = null;
    this.rollFrom = null;
    this.declined = why && from ? from.token : null;
    this.afterChange();
    const next = this.nextShooter(from?.seat ?? this.lastShooterSeat, this.declined);
    if (next) this.giveDice(next);
    else if (this.phase === 'betting') this.clearTimer();
  }

  /** The shooter's clock: a pause for bets, then a while to throw before the stickman steps in. */
  private startClock() {
    if (this.phase !== 'betting') return;
    if (!this.shooter || !this.anyoneHere()) return this.clearTimer();
    if (this.rollFrom === null) this.rollFrom = Date.now() + TIMING.rollWakes;
    const holder = this.players.get(this.shooter);
    if (holder?.npc) {
      // An NPC shooter takes their time, but goes at once when every person here says they're ready.
      const everyone = this.seatedPlayers().every((q) => q.npc || q.sockets === 0 || q.ready);
      const at = everyone ? Date.now() : this.rollFrom + this.npcWait;
      this.setDeadline(Math.max(0, at - Date.now()), () => this.npcThrows());
      return;
    }
    if (NO_TIMERS) return this.clearTimer();
    this.setDeadline(Math.max(0, this.rollFrom + TIMING.shooterClock - Date.now()), () => this.shooterTimedOut());
  }

  /** The NPC with the dice throws, if they can: on a come-out they need a line bet, or the dice pass. */
  private npcThrows() {
    const p = this.shooter ? this.players.get(this.shooter) : undefined;
    if (!p?.npc || this.phase !== 'betting') return;
    if (this.point === null && !this.hasLineBet(p)) return this.passDice(`${p.name} passed the dice`);
    this.startThrow();
  }

  /** The shooter's clock ran out: the stickman throws for them, or on a come-out without a line bet, the dice pass. */
  private shooterTimedOut() {
    const p = this.shooter ? this.players.get(this.shooter) : undefined;
    if (!p || this.phase !== 'betting') return;
    if (this.point === null && !this.hasLineBet(p)) {
      this.passDice(`${p.name} didn't bet the line, so the dice pass`);
      return;
    }
    this.misses++;
    this.addLog(`The stickman throws for ${p.name}`, 'info');
    this.startThrow();
  }

  // ─── A throw ───────────────────────────────────────────────────────────

  private startThrow() {
    if (this.phase !== 'betting') return;
    this.clearTimer();
    this.phase = 'throwing';
    this.rollFrom = null;
    this.dice = this.rollDice();
    this.call = null;
    for (const p of this.players.values()) {
      p.outcomes = [];
      p.ready = false;
      if (betTotal(p.bets) > 0) p.inHand = true;
    }
    this.afterChange();
    this.setDeadline(TIMING.throw, () => this.land());
  }

  private land() {
    const dice = this.dice!;
    const total = dice[0] + dice[1];
    const before = this.point;
    this.phase = 'result';
    this.throws++;
    this.handThrows++;
    this.call = stickmanCall(before, dice);
    this.recent.unshift({ dice, point: before });
    this.recent.length = Math.min(this.recent.length, RECENT);
    this.addLog(this.call, 'info');

    for (const p of this.players.values()) {
      if (betTotal(p.bets) === 0) {
        p.lastNet = null;
        continue;
      }
      const { left, back, net, outcomes } = judge(p.bets, before, dice);
      // What's swept leaves the table, what comes back goes to the bankroll, and the rest stays on the felt.
      this.onFelt(p, betTotal(left) - betTotal(p.bets));
      p.bets = left;
      p.wallet.bankroll += back;
      p.outcomes = outcomes;
      p.lastNet = net;
      p.handNet += net;
      if (!p.npc) {
        const s = crapsStats(p.wallet);
        s.net += net;
        s.biggestWin = Math.max(s.biggestWin, net);
        p.wallet.lastSeen = Date.now();
        p.wallet.stats.peak = Math.max(p.wallet.stats.peak, p.wallet.bankroll + (p.wallet.onTables ?? 0));
      }
      // People's results go in the log; with NPCs too, a busy table would fill it every throw.
      if (p.npc) continue;
      if (net > 0) this.addLog(`${p.name} won $${fmt(net)}`, 'win');
      else if (net < 0) this.addLog(`${p.name} lost $${fmt(-net)}`, 'lose');
    }

    this.point = nextPoint(before, total);
    const shooter = this.shooter ? this.players.get(this.shooter) : undefined;
    const sevenOut = before !== null && total === 7;
    if (before !== null && total === before) {
      this.handPoints++;
      if (shooter && !shooter.npc) crapsStats(shooter.wallet).pointsMade++;
    }
    this.afterChange();
    this.setDeadline(TIMING.result, () => this.openBetting(sevenOut));
  }

  private openBetting(sevenOut: boolean) {
    this.clearTimer();
    this.phase = 'betting';
    // People who left with a bet riding: once nothing of theirs is a contract, their seat frees.
    for (const p of this.players.values()) {
      if (!p.leaving) continue;
      this.takeDown(p, Object.keys(p.bets).filter((id) => canTakeDown(id, this.point)));
      if (betTotal(p.bets) === 0) {
        p.leaving = false;
        p.seat = null;
        p.inRound = false;
      }
    }
    this.afterChange();
    const shooter = this.shooter ? this.players.get(this.shooter) : undefined;
    if (sevenOut) this.passDice(null);
    else if (shooter && (shooter.seat === null || shooter.leaving)) this.passDice(`${shooter.name} left, so the dice pass`);
    else if (shooter && !shooter.shoots) this.passDice(`${shooter.name} passed the dice`);
    else if (shooter && this.misses >= MISSES_TO_PASS) this.passDice(`${shooter.name} missed their throws, so the dice pass`);
    this.seatWaiting();
    // NPCs come and go between shooters' hands, not between throws.
    if (this.handEnded) {
      this.handEnded = false;
      this.manageNpcs();
    }
    this.clearOutNpcs();
    this.npcBets();
    this.offerDice();
  }

  /** A shooter's hand is over: everyone who had money on it has played a hand. */
  private endHand() {
    const shooter = this.shooter ? this.players.get(this.shooter) : undefined;
    if (shooter && this.handThrows > 0) {
      if (!shooter.npc) {
        const s = crapsStats(shooter.wallet);
        s.longestHand = Math.max(s.longestHand, this.handThrows);
      }
      if (!this.longest || this.handThrows > this.longest.throws) this.longest = { name: shooter.name, throws: this.handThrows };
      if (this.handThrows >= 2) this.addLog(`${shooter.name}'s hand: ${this.handThrows} throws, ${this.handPoints} ${this.handPoints === 1 ? 'point' : 'points'} made`, 'info');
    }
    for (const p of this.players.values()) {
      if (p.inHand && !p.npc) {
        const s = crapsStats(p.wallet);
        s.hands++;
        if (p.handNet > 0) s.won++;
        p.wallet.history.push(p.wallet.bankroll + (p.wallet.onTables ?? 0));
        if (p.wallet.history.length > HISTORY) p.wallet.history.splice(0, p.wallet.history.length - HISTORY);
      }
      if (p.npc && p.seat !== null) p.npc.staying--;
      p.inHand = false;
      p.handNet = 0;
    }
    this.handThrows = 0;
    this.handPoints = 0;
    this.misses = 0;
    this.handEnded = true;
  }

  // ─── NPCs ──────────────────────────────────────────────────────────────

  /** Every seated NPC makes their bets for the coming throw. */
  private npcBets() {
    if (this.phase !== 'betting') return;
    for (const p of this.seatedPlayers()) if (p.npc) this.npcBet(p);
    this.afterChange();
  }

  /**
   * One NPC's bets, each change put through a person's checks in turn (a refusal is counted, and
   * skipped). Low on chips with nothing on the felt, they buy more first.
   */
  private npcBet(p: CrapsPlayer) {
    const npc = p.npc!;
    if (p.wallet.bankroll < crapsNpcLow(npc) && betTotal(p.bets) === 0) {
      p.wallet.bankroll += crapsNpcBankroll(npc);
      p.wallet.history.push(p.wallet.bankroll);
      this.addLog(`${p.name} bought more chips`, 'info');
    }
    const wants = crapsNpcBets(npc, p.bets, this.point, p.outcomes, this.shooter === p.token);
    for (const [id, amount] of Object.entries(wants)) {
      const next = { ...p.bets, [id]: amount };
      const problem = betsProblem(p.bets, next, this.point, p.wallet.bankroll);
      if (problem) {
        // Not enough chips is their bankroll's doing, not their personality's.
        if (!/bankroll/.test(problem)) this.npcRefused++;
        continue;
      }
      this.move(p, amount - (p.bets[id] ?? 0));
      p.bets = tidy(next);
    }
  }

  /** With no person seated, every NPC goes, whatever they have down (NPC money is nobody's). */
  private clearOutNpcs() {
    if (this.seatedPlayers().some((p) => !p.npc)) return;
    for (const p of this.seatedPlayers()) this.players.delete(p.token);
    if (this.shooter && !this.players.has(this.shooter)) {
      this.shooter = null;
      this.rollFrom = null;
      this.endHand();
      this.clearTimer();
    }
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  // The same for everyone: every chip on the felt is in plain sight, and dice in the air in nobody's.
  view(_viewer?: string | null): CrapsView {
    const shooter = this.shooter ? this.players.get(this.shooter) : undefined;
    return {
      game: 'craps',
      code: this.code,
      phase: this.phase,
      point: this.point,
      shooter: shooter?.id ?? null,
      rollFrom: this.phase === 'betting' ? this.rollFrom : null,
      dice: this.phase === 'throwing' ? null : this.dice,
      call: this.phase === 'throwing' ? null : this.call,
      handThrows: this.handThrows,
      throws: this.throws,
      recent: this.recent.map((t) => ({ dice: [t.dice[0], t.dice[1]], point: t.point })),
      longest: this.longest,
      players: this.seatedPlayers().map((p) => this.playerView(p)),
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

  private playerView(p: CrapsPlayer): CrapsPlayerView {
    return {
      id: p.id,
      name: p.name,
      emoji: p.wallet.emoji ?? null,
      npc: !!p.npc,
      seat: p.seat!,
      connected: !!p.npc || p.sockets > 0,
      bank: p.wallet.bankroll,
      bets: { ...p.bets },
      shoots: p.shoots,
      ready: p.ready,
      outcomes: this.phase === 'throwing' ? [] : p.outcomes,
      lastNet: this.phase === 'throwing' ? null : p.lastNet,
      handNet: p.handNet,
    };
  }

  snapshot(): CrapsSnapshot {
    return {
      game: 'craps',
      code: this.code,
      look: this.look,
      public: this.isPublic,
      throws: this.throws,
      recent: this.recent.map((t) => ({ dice: [t.dice[0], t.dice[1]], point: t.point })),
      longest: this.longest,
      lastShooterSeat: this.lastShooterSeat,
      // NPCs aren't saved: new ones wander in when people come back.
      players: [...this.players.values()]
        .filter((p) => !p.npc)
        .map((p) => ({ token: p.token, id: p.id, name: p.name, seat: p.seat, shoots: p.shoots })),
    };
  }

  /** Back after a restart: a new come-out, with the dice going to the seat after the last shooter. */
  static restore(s: CrapsSnapshot, onChange: (room: CrapsRoom) => void, wallets: Wallets): CrapsRoom {
    const room = new CrapsRoom(s.code, onChange, wallets, { look: s.look ?? null });
    room.throws = Number.isInteger(s.throws) ? s.throws : 0;
    room.isPublic = room.theme ? false : s.public;
    room.recent = (s.recent ?? []).filter((t) => validDice(t?.dice) && (t.point === null || isPoint(t.point))).slice(0, RECENT);
    room.longest = s.longest && typeof s.longest.name === 'string' && Number.isInteger(s.longest.throws) ? s.longest : null;
    room.lastShooterSeat = Number.isInteger(s.lastShooterSeat) ? s.lastShooterSeat : null;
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
      p.shoots = q.shoots !== false;
      room.players.set(q.token, p);
    }
    return room;
  }

  /** A table closing for good hands back everything on its felt. */
  destroy() {
    for (const p of this.players.values()) this.takeDown(p, Object.keys(p.bets));
    super.destroy();
  }
}
