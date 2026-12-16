import type { Card, PublicCard, Rank, TableCommon } from './types.ts';

/**
 * Baccarat, punto banco (docs/baccarat-plan.md): the house deals a Player hand and a Banker hand
 * by fixed rules, and the table bets on which comes closer to 9, or on a tie. No commission: a
 * Banker win with three cards totalling 7 pushes instead. Shared so the browser shows exactly the
 * rules and payouts the server uses, and can explain a result without it.
 */

/** A card's points: aces 1, two to nine at face value, tens and faces nothing. */
export function pointOf(rank: Rank): number {
  if (rank === 'A') return 1;
  if (rank === '10' || rank === 'J' || rank === 'Q' || rank === 'K') return 0;
  return Number(rank);
}

/** A hand's total: the last digit of its points (7 + 8 counts 5). */
export const totalOf = (cards: readonly { rank: Rank }[]) => cards.reduce((n, c) => n + pointOf(c.rank), 0) % 10;

/** Player draws a third card on 0 to 5, and stands on 6 or 7 (8 and 9 are naturals, which end the round). */
export const playerDraws = (playerTotal: number) => playerTotal <= 5;

/**
 * Whether Banker draws a third card, on its two-card total and Player's third card (null if
 * Player stood). Standing, Player leaves Banker the same rule as Player's; drawing, Player's
 * third card decides it (6.2).
 */
export function bankerDraws(bankerTotal: number, playerThird: number | null): boolean {
  if (playerThird === null) return bankerTotal <= 5;
  if (bankerTotal <= 2) return true;
  if (bankerTotal === 3) return playerThird !== 8;
  if (bankerTotal === 4) return playerThird >= 2 && playerThird <= 7;
  if (bankerTotal === 5) return playerThird >= 4 && playerThird <= 7;
  if (bankerTotal === 6) return playerThird === 6 || playerThird === 7;
  return false;
}

/** Both hands as the rules deal them, from cards drawn one at a time off the shoe. */
export function dealRound<C extends { rank: Rank }>(draw: () => C): { player: C[]; banker: C[] } {
  const player = [draw()];
  const banker = [draw()];
  player.push(draw());
  banker.push(draw());
  const p = totalOf(player);
  const b = totalOf(banker);
  // A natural on either side: both stand.
  if (p >= 8 || b >= 8) return { player, banker };
  let third: number | null = null;
  if (playerDraws(p)) {
    const c = draw();
    player.push(c);
    third = pointOf(c.rank);
  }
  if (bankerDraws(b, third)) banker.push(draw());
  return { player, banker };
}

export type Winner = 'player' | 'banker' | 'tie';

/** How a round came out. */
export interface Outcome {
  winner: Winner;
  playerTotal: number;
  bankerTotal: number;
  /** Either hand made 8 or 9 on two cards. */
  natural: boolean;
  /** Banker won with three cards totalling 7: Banker bets push. */
  bankerSeven: boolean;
  playerPair: boolean;
  bankerPair: boolean;
}

const pairs = (cards: readonly { rank: Rank }[]) => cards.length >= 2 && cards[0].rank === cards[1].rank;

export function judge(player: readonly { rank: Rank }[], banker: readonly { rank: Rank }[]): Outcome {
  const playerTotal = totalOf(player);
  const bankerTotal = totalOf(banker);
  const winner: Winner = playerTotal > bankerTotal ? 'player' : bankerTotal > playerTotal ? 'banker' : 'tie';
  return {
    winner,
    playerTotal,
    bankerTotal,
    natural: totalOf(player.slice(0, 2)) >= 8 || totalOf(banker.slice(0, 2)) >= 8,
    bankerSeven: winner === 'banker' && banker.length === 3 && bankerTotal === 7,
    playerPair: pairs(player),
    bankerPair: pairs(banker),
  };
}

// ─── The bets ──────────────────────────────────────────────────────────────

export type BetId = 'player' | 'banker' | 'tie' | 'ppair' | 'bpair';

/** A bet on the layout: what it pays (`win` for every 1 staked), and its limits. */
export interface BaccaratBet {
  id: BetId;
  label: string;
  /** What it wins on, as the layout says it. */
  wins: string;
  win: number;
  min: number;
  max: number;
}

export const BETS: readonly BaccaratBet[] = [
  { id: 'player', label: 'Player', wins: "Player's total is higher. Pushes on a tie", win: 1, min: 5, max: 5_000 },
  { id: 'banker', label: 'Banker', wins: "Banker's total is higher. Pushes on a tie, or a three-card Banker 7", win: 1, min: 5, max: 5_000 },
  { id: 'tie', label: 'Tie', wins: 'The totals are equal', win: 8, min: 5, max: 500 },
  { id: 'ppair', label: 'Player Pair', wins: "Player's first two cards are the same rank", win: 11, min: 5, max: 500 },
  { id: 'bpair', label: 'Banker Pair', wins: "Banker's first two cards are the same rank", win: 11, min: 5, max: 500 },
];

export const BET_IDS = BETS.map((b) => b.id);

export const betOf = (id: string) => BETS.find((b) => b.id === id);

/** "1 to 1", "8 to 1". */
export const paysLabel = (b: BaccaratBet) => `${b.win} to 1`;

/** Chips on the layout: dollars by bet id. */
export type Bets = Partial<Record<BetId, number>>;

/** The most one person can have on one round. */
export const LIMITS = { maxRound: 5_000 } as const;

export const betTotal = (bets: Bets) => Object.values(bets).reduce<number>((sum, v) => sum + (v ?? 0), 0);

/** How a bet does on an outcome: won (with what it brings back, stake included), pushed (the stake back), or lost. */
export function settle(bet: BetId, stake: number, o: Outcome): { result: 'won' | 'push' | 'lost'; back: number } {
  const won = (b: BaccaratBet) => ({ result: 'won' as const, back: stake + stake * b.win });
  const push = { result: 'push' as const, back: stake };
  const lost = { result: 'lost' as const, back: 0 };
  const b = betOf(bet)!;
  switch (bet) {
    case 'player':
      return o.winner === 'player' ? won(b) : o.winner === 'tie' ? push : lost;
    case 'banker':
      return o.winner === 'banker' ? (o.bankerSeven ? push : won(b)) : o.winner === 'tie' ? push : lost;
    case 'tie':
      return o.winner === 'tie' ? won(b) : lost;
    case 'ppair':
      return o.playerPair ? won(b) : lost;
    case 'bpair':
      return o.bankerPair ? won(b) : lost;
  }
}

/** Everything `bets` brings back on an outcome, and each bet that won or pushed with what it brought back. */
export function payout(bets: Bets, o: Outcome): { back: number; wins: { bet: BetId; back: number; push: boolean }[] } {
  const wins: { bet: BetId; back: number; push: boolean }[] = [];
  let back = 0;
  for (const b of BETS) {
    const stake = bets[b.id] ?? 0;
    if (!stake) continue;
    const s = settle(b.id, stake, o);
    if (s.result === 'lost') continue;
    wins.push({ bet: b.id, back: s.back, push: s.result === 'push' });
    back += s.back;
  }
  return { back, wins };
}

/**
 * Why a set of bets can't go on the layout, or null if it can: every bet real, whole dollars and
 * within its limits, and the total within the round's limit and `funds`.
 */
export function betsProblem(bets: unknown, funds: number): string | null {
  if (!bets || typeof bets !== 'object' || Array.isArray(bets)) return "Those bets don't make sense.";
  let total = 0;
  for (const [id, amount] of Object.entries(bets)) {
    const b = betOf(id);
    if (!b) return "That isn't a bet on this layout.";
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) return 'Bets are whole dollars.';
    if (amount < b.min) return `${b.label} is at least $${b.min}.`;
    if (amount > b.max) return `${b.label} is at most $${b.max.toLocaleString('en-US')}.`;
    total += amount;
  }
  if (total > LIMITS.maxRound) return `The most you can have on one round is $${LIMITS.maxRound.toLocaleString('en-US')}.`;
  if (total > funds) return "You don't have that much in your bankroll.";
  return null;
}

/** Bets times `factor`, for ×2. */
export function scaleBets(bets: Bets, factor: number): Bets {
  return Object.fromEntries(Object.entries(bets).map(([id, v]) => [id, (v ?? 0) * factor]));
}

/** `bets` with `chip` dollars more on `id`, at least the bet's least and capped at its most. The same bets if nothing more fits. */
export function addChip(bets: Bets, id: BetId, chip: number): Bets {
  const b = betOf(id)!;
  const now = bets[id] ?? 0;
  const next = Math.min(b.max, Math.max(b.min, now + chip));
  return next === now ? bets : { ...bets, [id]: next };
}

// ─── The scoreboard ────────────────────────────────────────────────────────

/** One round on the scoreboard: who won, and whether either hand paired. */
export interface Bead {
  winner: Winner;
  playerPair: boolean;
  bankerPair: boolean;
  /** Either hand made a natural. */
  natural: boolean;
}

/** The bead road's columns are six beads tall, filled top to bottom, then left to right. */
export const ROAD_ROWS = 6;

/** Beads in columns of ROAD_ROWS, oldest first, for the bead road. */
export function beadColumns(beads: readonly Bead[]): Bead[][] {
  const cols: Bead[][] = [];
  beads.forEach((b, i) => {
    if (i % ROAD_ROWS === 0) cols.push([]);
    cols[cols.length - 1].push(b);
  });
  return cols;
}

export const WINNER_NAMES: Record<Winner, string> = { player: 'Player', banker: 'Banker', tie: 'Tie' };

// ─── What the browser is shown ─────────────────────────────────────────────

/**
 * Betting: chips going down. Dealing: no more bets, four cards going out face down. Revealing:
 * the cards turn one at a time, and third cards come out as the rules say. Result: the round is
 * decided, losing chips swept and winners paid.
 */
export type BaccaratPhase = 'betting' | 'dealing' | 'revealing' | 'result';

export interface BaccaratPlayerView {
  id: string;
  name: string;
  emoji: string | null;
  npc: boolean;
  /** Their seat, which also picks their chip colour. */
  seat: number;
  connected: boolean;
  bank: number;
  /** Their chips on the layout: being placed while betting, riding the round after. */
  bets: Bets;
  /** Pressed Deal, and in for the next round. */
  ready: boolean;
  /** What they had down on the last round they played, for Repeat. */
  lastBets: Bets | null;
  /** Their result on the round just decided (or the last one they played), until they bet again. */
  lastNet: number | null;
  /** The bets that won or pushed for them this round, with what each brought back. */
  wins: { bet: BetId; back: number; push: boolean }[];
}

export interface BaccaratView extends TableCommon {
  game: 'baccarat';
  phase: BaccaratPhase;
  round: number;
  players: BaccaratPlayerView[];
  /** The hands as they lie on the felt: a card still face down is only its id. */
  hands: { player: PublicCard[]; banker: PublicCard[] };
  /** How the round came out: only once it's decided, never while cards are face down. */
  outcome: Outcome | null;
  /** This shoe's results so far, oldest first. Cleared at the shuffle. */
  road: Bead[];
  /** Cards left in the shoe, and how many it holds. */
  shoe: { remaining: number; total: number };
  seats: number;
}

/** A move at a baccarat table, as the client sends it. */
export type BaccaratMove =
  /** Your chips on the layout, all of them: replaces what you had down. */
  | { kind: 'bets'; bets: Bets }
  /** In (or out) for the next round with what you have down. */
  | { kind: 'ready'; ready: boolean }
  /** You're ready: don't wait out the countdown. */
  | { kind: 'now' };

/** A face-up card or a face-down one, as the view has it. */
export const isUp = (c: PublicCard): c is Card => !('hidden' in c);
