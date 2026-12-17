import {
  type BaccaratPhase,
  type BaccaratPlayerView,
  type BaccaratView,
  type Bead,
  type Bets,
  type Outcome,
  betTotal,
  betsProblem,
  dealRound,
  judge,
  payout,
} from '../../shared/baccarat.ts';
import type { BaccaratStats, Card, PublicCard } from '../../shared/types.ts';
import { Shoe } from '../cards.ts';
import { npcName } from '../npc.ts';
import { NPC_BANKROLL } from '../rules.ts';
import { GameError, NO_TIMERS, type Seat, Table, type Vacate } from '../table.ts';
import { noteObjectives } from '../objectives.ts';
import type { Wallet, Wallets } from '../wallets.ts';
import { type BaccaratNpc, baccaratNpcBankroll, baccaratNpcBets, newBaccaratNpc } from './npc.ts';

/**
 * A baccarat table (docs/baccarat-plan.md): six seats and one shared layout, played like
 * Shoveltoss. Chips go down against a clock that starts as betting opens; the dealer deals once
 * every connected person has pressed Deal, or when the clock runs out, and every chip on the
 * layout plays. A clock that runs out with no person's chips down stops, and starts again when
 * someone bets.
 *
 * The whole round is drawn off the shoe at the deal, but each card stays face down in every view
 * until its turn: Player's two, then Banker's, then any third cards, one at a time.
 *
 * Money: bets stay in your bankroll while you place them, leave it at the deal, and come back
 * with any winnings at the result. A round cut off by a restart is refunded (stakedFor).
 */

const SEATS = 6;
const DECKS = 8;
const HISTORY = 80;
/** The most beads a shoe's scoreboard keeps; an eight-deck shoe deals about 80 rounds. */
const ROAD = 120;

export const TIMING = {
  betCountdown: 20_000, // from betting opening (or the first chips after a quiet clock) to the deal
  deal: 1_600, // "no more bets", and four cards out face down
  turn: 650, // between a hand's two cards turning
  hands: 1_000, // from Player's hand to Banker's
  third: 1_300, // the pause before a third card comes out
  thirdTurn: 1_000, // a third card face down before it turns
  decide: 900, // the last card turned, before the result
  result: 5_000, // the result called and winnings paid, before betting opens again
};

export interface BaccaratPlayer extends Seat {
  npc: BaccaratNpc | null;
  /** Chips going down on the layout, while betting is open. */
  bets: Bets;
  /** Chips riding the round, from the deal until they're settled. */
  riding: Bets;
  ready: boolean;
  lastBets: Bets | null;
  lastNet: number | null;
  wins: BaccaratPlayerView['wins'];
}

/** What survives a restart: who sat where, and the round count. Bets and the shoe aren't kept. */
export interface BaccaratSnapshot {
  game: 'baccarat';
  code: string;
  look?: string | null;
  public: boolean;
  round: number;
  players: { token: string; id: string; name: string; seat: number | null }[];
}

export const baccaratStats = (w: Wallet): BaccaratStats => {
  w.games ??= {};
  return (w.games.baccarat ??= { rounds: 0, won: 0, naturals: 0, biggestWin: 0, net: 0 });
};

/** What the table deals from: blackjack's shoe, or a test's stacked one. */
export type BaccaratShoe = Pick<Shoe, 'draw' | 'remaining' | 'total' | 'pastCut'>;

/** One step of the reveal: a card coming out face down, or one turning over. */
type Step = { after: number; deal?: string; turn?: string };

export class BaccaratRoom extends Table<BaccaratPlayer, BaccaratNpc> {
  readonly game = 'baccarat' as const;
  phase: BaccaratPhase = 'betting';
  round = 0;
  private shoe: BaccaratShoe;
  /** This round's hands, every card drawn at the deal. */
  private hands: { player: Card[]; banker: Card[] } = { player: [], banker: [] };
  /** The cards out on the felt, and those of them turned face up. */
  private onFelt = new Set<string>();
  private faceUp = new Set<string>();
  private steps: Step[] = [];
  private outcome: Outcome | null = null;
  private road: Bead[] = [];
  /** The clock ran out with no person's chips down: it waits for some before starting again. */
  private quiet = false;

  constructor(
    code: string,
    private readonly onChange: (room: BaccaratRoom) => void,
    wallets: Wallets,
    opts: { look?: string | null; npcs?: boolean } = {},
    /** Makes the shoe. Tests pass one that deals the cards they want. */
    private readonly newShoe: () => BaccaratShoe = () => new Shoe(DECKS, 0.85),
  ) {
    super(code, wallets, { seats: SEATS, npcBankroll: NPC_BANKROLL, npcs: opts.npcs }, opts.look ?? null);
    this.shoe = this.newShoe();
  }

  // ─── The shared table's hooks (server/table.ts) ────────────────────────

  protected get betweenHands() {
    return this.phase === 'betting';
  }

  protected newPlayer(seat: Seat & { npc: BaccaratNpc | null }): BaccaratPlayer {
    return { ...seat, bets: {}, riding: {}, ready: false, lastBets: null, lastNet: null, wins: [] };
  }

  protected newNpc(taken: Set<string>) {
    return { name: npcName(taken), npc: newBaccaratNpc() };
  }

  protected npcBankroll(npc: BaccaratNpc) {
    return baccaratNpcBankroll(npc);
  }

  protected vacate(p: BaccaratPlayer, why: Vacate) {
    p.ready = false;
    // Someone bumped from their seat finds their chips where they left them when they're back.
    if (why !== 'bumped') p.bets = {};
  }

  protected leaveMidHand(p: BaccaratPlayer) {
    // Their bets ride; they're paid at the result, and their seat frees after.
    p.leaving = true;
    p.ready = false;
  }

  protected onAway() {
    this.maybeDeal();
  }

  // Someone back at the table: the clock starts if it was waiting for a person.
  protected onConnect() {
    this.maybeDeal();
  }

  protected onSeated() {
    this.npcBets();
    this.maybeDeal();
  }

  protected onSeatsChanged() {
    this.maybeDeal();
  }

  protected changed() {
    this.onChange(this);
  }

  // ─── Betting ───────────────────────────────────────────────────────────

  /** Your chips on the layout, all of them, in place of what you had down. */
  setBets(token: string, bets: unknown) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('No more bets: the cards are out.');
    const problem = betsProblem(bets, p.wallet.bankroll);
    if (problem) throw new GameError(problem);
    p.bets = { ...(bets as Bets) };
    if (betTotal(p.bets) === 0) p.ready = false;
    this.maybeDeal();
    this.emit();
  }

  setReady(token: string, ready: boolean) {
    const p = this.seated(token);
    if (this.phase !== 'betting') throw new GameError('The cards are already out.');
    if (ready && betTotal(p.bets) === 0) throw new GameError('Put some chips on the layout first.');
    p.ready = ready;
    this.maybeDeal();
    this.emit();
  }

  /** A ready player doesn't wait out the clock; everyone's chips on the layout play. */
  dealNow(token: string) {
    const p = this.seated(token);
    if (this.phase !== 'betting' || !this.deadline) return;
    if (!p.ready) throw new GameError('Put your chips down and press Deal first.');
    this.startDeal();
    this.emit();
  }

  private maybeDeal() {
    if (this.phase !== 'betting') return;
    const people = this.seatedPlayers().filter((p) => !p.npc);
    // Everyone here has pressed Deal: no need to wait. (NPCs bet as soon as betting opens, but
    // the cards only come out for a person.)
    if (people.some((p) => p.ready) && people.every((p) => p.ready || p.sockets === 0)) return this.startDeal();
    // Nobody here to bet: no clock.
    if (!people.some((p) => p.sockets > 0)) return this.clearTimer();
    const down = people.some((p) => betTotal(p.bets) > 0);
    if (down) this.quiet = false;
    if (!this.deadline && !this.quiet && !NO_TIMERS) this.setDeadline(TIMING.betCountdown, () => this.clockRanOut());
  }

  /** Time's up: the cards come out with whatever's on the layout, or the clock waits for someone to bet. */
  private clockRanOut() {
    if (this.seatedPlayers().some((p) => !p.npc && betTotal(p.bets) > 0)) this.startDeal();
    else this.quiet = true;
  }

  // ─── The deal and the reveal ───────────────────────────────────────────

  private startDeal() {
    if (this.phase !== 'betting') return;
    this.clearTimer();
    // Every chip on the layout plays, whether or not its owner pressed Deal.
    const players = this.seatedPlayers().filter((p) => betTotal(p.bets) > 0);
    if (players.length === 0) return;
    this.round++;
    this.phase = 'dealing';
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
    // The whole round comes off the shoe now; the views show each card only once it has turned.
    this.hands = dealRound(() => this.shoe.draw());
    this.outcome = null;
    this.faceUp.clear();
    const [p, b] = [this.hands.player, this.hands.banker];
    this.onFelt = new Set([p[0], b[0], p[1], b[1]].map((c) => c.id));
    this.steps = [
      { after: 0, turn: p[0].id },
      { after: TIMING.turn, turn: p[1].id },
      { after: TIMING.hands, turn: b[0].id },
      { after: TIMING.turn, turn: b[1].id },
    ];
    for (const third of [p[2], b[2]]) {
      if (third) this.steps.push({ after: TIMING.third, deal: third.id }, { after: TIMING.thirdTurn, turn: third.id });
    }
    this.setDeadline(TIMING.deal, () => {
      this.phase = 'revealing';
      this.nextStep();
    });
  }

  /** The next card out or over, then the one after it, and the result once they're all up. */
  private nextStep() {
    const step = this.steps.shift();
    if (!step) {
      this.setDeadline(TIMING.decide, () => this.decide());
      return;
    }
    const run = () => {
      if (step.deal) this.onFelt.add(step.deal);
      if (step.turn) this.faceUp.add(step.turn);
      this.nextStep();
    };
    if (step.after === 0) run();
    else this.setDeadline(step.after, run);
  }

  private decide() {
    const o = judge(this.hands.player, this.hands.banker);
    this.outcome = o;
    this.phase = 'result';
    this.road.push({ winner: o.winner, playerPair: o.playerPair, bankerPair: o.bankerPair, natural: o.natural });
    if (this.road.length > ROAD) this.road.splice(0, this.road.length - ROAD);
    for (const p of this.seatedPlayers().filter((q) => q.inRound)) {
      const staked = betTotal(p.riding);
      const { back, wins } = payout(p.riding, o);
      p.wallet.bankroll += back;
      p.wins = wins;
      const net = back - staked;
      p.lastNet = net;
      if (p.npc) {
        p.npc.staying--;
      } else {
        const s = baccaratStats(p.wallet);
        s.rounds++;
        if (net > 0) s.won++;
        if (o.natural) s.naturals++;
        s.biggestWin = Math.max(s.biggestWin, net);
        s.net += net;
        const won = (bet: string) => wins.some((w) => w.bet === bet && !w.push);
        noteObjectives(p.wallet, ['baccarat.hand', ...(won('banker') ? (['baccarat.banker'] as const) : []), ...(won('tie') ? (['baccarat.tie'] as const) : [])]);
      }
      p.wallet.lastSeen = Date.now();
      p.wallet.stats.peak = Math.max(p.wallet.stats.peak, p.wallet.bankroll);
      p.wallet.history.push(p.wallet.bankroll);
      if (p.wallet.history.length > HISTORY) p.wallet.history.splice(0, p.wallet.history.length - HISTORY);
    }
    this.setDeadline(TIMING.result, () => this.openBetting());
  }

  private openBetting() {
    this.clearTimer();
    this.phase = 'betting';
    this.quiet = false;
    this.hands = { player: [], banker: [] };
    this.onFelt.clear();
    this.faceUp.clear();
    this.outcome = null;
    // The cut card has come out: a fresh shoe, and a fresh scoreboard with it.
    if (this.shoe.pastCut) {
      this.shoe = this.newShoe();
      this.road = [];
    }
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
    this.maybeDeal();
  }

  // ─── NPCs ──────────────────────────────────────────────────────────────

  /** Every seated NPC puts chips down for the coming round (or sits it out), buying more if low. */
  private npcBets() {
    if (this.phase !== 'betting') return;
    for (const p of this.seatedPlayers()) {
      if (!p.npc || p.ready) continue;
      if (p.wallet.bankroll < p.npc.unit) {
        p.wallet.bankroll += baccaratNpcBankroll(p.npc);
        p.wallet.history.push(p.wallet.bankroll);
      }
      p.bets = baccaratNpcBets(p.npc, p.wallet.bankroll, this.road);
      p.ready = betTotal(p.bets) > 0;
      if (!p.ready) p.lastNet = null;
    }
  }

  // ─── Views ─────────────────────────────────────────────────────────────

  /** A hand as it lies on the felt: the cards out, face up only once they've turned. */
  private shown(cards: Card[]): PublicCard[] {
    return cards.filter((c) => this.onFelt.has(c.id)).map((c) => (this.faceUp.has(c.id) ? c : { id: c.id, hidden: true as const }));
  }

  // The same for everyone: every chip on the layout is in plain sight, and no card before it turns.
  view(_viewer?: string | null): BaccaratView {
    return {
      game: 'baccarat',
      code: this.code,
      phase: this.phase,
      round: this.round,
      players: this.seatedPlayers().map((p) => this.playerView(p)),
      hands: { player: this.shown(this.hands.player), banker: this.shown(this.hands.banker) },
      outcome: this.phase === 'result' ? this.outcome : null,
      road: [...this.road],
      shoe: { remaining: this.shoe.remaining, total: this.shoe.total },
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

  private playerView(p: BaccaratPlayer): BaccaratPlayerView {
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

  /** Money this token has on a round not yet decided: refunded if the server restarts. */
  stakedFor(token: string) {
    const p = this.players.get(token);
    if (!p || !p.inRound || (this.phase !== 'dealing' && this.phase !== 'revealing')) return 0;
    return betTotal(p.riding);
  }

  snapshot(): BaccaratSnapshot {
    return {
      game: 'baccarat',
      code: this.code,
      look: this.look,
      public: this.isPublic,
      round: this.round,
      // NPCs aren't saved: new ones wander in when people come back.
      players: [...this.players.values()].filter((p) => !p.npc).map((p) => ({ token: p.token, id: p.id, name: p.name, seat: p.seat })),
    };
  }

  static restore(s: BaccaratSnapshot, onChange: (room: BaccaratRoom) => void, wallets: Wallets): BaccaratRoom {
    const room = new BaccaratRoom(s.code, onChange, wallets, { look: s.look ?? null });
    room.round = s.round;
    room.isPublic = room.theme ? false : s.public;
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
