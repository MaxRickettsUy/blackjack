import { advise } from '../shared/strategy.ts';
import type { Action, ActionOptions, Card } from '../shared/types.ts';
import { cardValue, handValue, isPair } from './cards.ts';
import { SIDE_BETS, type SideBets } from '../shared/sidebets.ts';

/**
 * Non-player characters: house regulars who drift in and out of tables between rounds, more of
 * them at night and on weekends, and who give up their seat when a real person needs it. Each has
 * a personality that shapes how they bet and play.
 */

export type NpcKind = 'book' | 'cautious' | 'gambler' | 'mimic' | 'streaky';

export interface Npc {
  kind: NpcKind;
  /** Their usual bet, in dollars. */
  unit: number;
  /** Rounds left before they get up and leave on their own. */
  staying: number;
  /** For the streaky player: wins in a row, which they bet up on. */
  streak: number;
  /** Finishing this hand, then giving their seat to someone waiting. */
  departing?: boolean;
}

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
/** A whole number from lo to hi, both included. */
export const randInt = (lo: number, hi: number) => Math.floor(rand(lo, hi + 1));
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const roundTo = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);

const NAMES = [
  'Rosa', 'Lou', 'Priya', 'Dmitri', 'June', 'Theo', 'Marisol', 'Gus', 'Hank', 'Ines',
  'Kenji', 'Bea', 'Otis', 'Nadia', 'Sal', 'Wren', 'Abe', 'Luz', 'Mo', 'Tilly',
  'Rafa', 'Edie', 'Cy', 'Noor', 'Vern', 'Lena', 'Ike', 'Pearl', 'Dex', 'Faye',
];

const KINDS: { kind: NpcKind; weight: number; unit: [number, number] }[] = [
  { kind: 'book', weight: 3, unit: [25, 50] }, // plays perfect basic strategy, steady bets
  { kind: 'cautious', weight: 2, unit: [10, 25] }, // never risks busting, small bets
  { kind: 'gambler', weight: 2, unit: [50, 150] }, // hits, doubles and splits far too much
  { kind: 'mimic', weight: 1, unit: [25, 25] }, // plays like the dealer: hit to 17, nothing fancy
  { kind: 'streaky', weight: 2, unit: [25, 25] }, // decent play, presses bets on a winning run
];

/**
 * Whether a name is, or could be, an NPC's: one of theirs, any case, or one with a number after it
 * ("Gus 3"), as npcName gives when every name is taken. People can't pick these as usernames.
 */
export function isNpcName(name: string): boolean {
  const base = name.trim().replace(/\s+\d$/, '').toLowerCase();
  return NAMES.some((n) => n.toLowerCase() === base);
}

/** A house regular's name nobody at the table has (shared by every game's NPCs). */
export function npcName(taken: Set<string>): string {
  const free = NAMES.filter((n) => !taken.has(n));
  return free.length ? pick(free) : `${pick(NAMES)} ${randInt(2, 9)}`;
}

export function newNpc(taken: Set<string>): { name: string; npc: Npc } {
  const name = npcName(taken);
  let r = Math.random() * KINDS.reduce((s, k) => s + k.weight, 0);
  const k = KINDS.find((x) => (r -= x.weight) < 0) ?? KINDS[0];
  return {
    name,
    npc: { kind: k.kind, unit: roundTo(rand(k.unit[0], k.unit[1]), 5), staying: randInt(6, 30), streak: 0 },
  };
}

/** What an NPC bets this round, or 0 to sit it out. */
/**
 * What a blackjack NPC brings, or buys more with: 12 to 60 times their usual bet (or the table's
 * minimum, if that's more), to the nearest $25. A cautious $10 bettor might sit down with $150, a
 * gambler at $150 a hand with several thousand.
 */
export function npcBankroll(npc: Npc, minBet: number): number {
  const unit = Math.max(npc.unit, minBet);
  return Math.max(unit * 4, roundTo(unit * randInt(12, 60), 25));
}

export function npcBet(npc: Npc, bankroll: number, lastNet: number | null, min: number, max: number): number {
  if (Math.random() < 0.08) return 0; // everyone sits one out now and then
  let bet = npc.unit;
  if (npc.kind === 'gambler') bet = npc.unit * pick([0.5, 1, 1, 1.5, 2, 3]) * (lastNet !== null && lastNet < 0 ? 1.5 : 1);
  if (npc.kind === 'streaky') {
    npc.streak = lastNet === null ? 0 : lastNet > 0 ? npc.streak + 1 : lastNet < 0 ? 0 : npc.streak;
    bet = npc.unit * 2 ** Math.min(npc.streak, 3);
  }
  if (npc.kind === 'book' && lastNet !== null && lastNet > 0 && Math.random() < 0.3) bet = npc.unit * 2;
  bet = roundTo(bet, 5);
  return Math.max(min, Math.min(bet, max, Math.floor(bankroll / 5) * 5));
}

/**
 * The side bets an NPC puts down for the coming round: gamblers often, streaky players now and
 * then, everyone else rarely, and always a small stake.
 */
export function npcSides(npc: Npc): SideBets {
  const chance = { gambler: 0.5, streaky: 0.2, mimic: 0.1, book: 0.05, cautious: 0.02 }[npc.kind];
  const sides: SideBets = {};
  for (const kind of SIDE_BETS) if (Math.random() < chance) sides[kind] = pick([5, 5, 10, 25]);
  return sides;
}

export function npcTakesInsurance(npc: Npc) {
  return npc.kind === 'gambler' ? Math.random() < 0.6 : npc.kind === 'mimic' ? Math.random() < 0.2 : false;
}

/** How long they think before acting, in ms, so the table moves at a human pace. */
export function npcThinkMs(npc: Npc) {
  const [lo, hi] = { book: [900, 1600], cautious: [1300, 2300], gambler: [500, 1100], mimic: [800, 1400], streaky: [800, 1500] }[
    npc.kind
  ];
  return rand(lo, hi);
}

/** Their move for a hand, always one the options allow. */
export function npcPlay(npc: Npc, cards: Card[], dealerUp: Card, can: ActionOptions): Action {
  const { total, soft } = handValue(cards);
  const d = cardValue(dealerUp.rank);
  const pair = isPair(cards);
  const book = () => advise({ cards, total, soft }, dealerUp, can) ?? (total < 17 ? 'hit' : 'stand');
  let move: Action;
  switch (npc.kind) {
    case 'book':
      move = book();
      break;
    case 'streaky':
      move = Math.random() < 0.1 ? (total < 15 ? 'hit' : 'stand') : book(); // the odd slip
      break;
    case 'cautious':
      if (pair && cards[0].rank === 'A') move = 'split';
      else if (total === 11 && d <= 9) move = 'double';
      else if (soft) move = total <= 17 ? 'hit' : 'stand';
      else move = total >= 12 ? 'stand' : 'hit'; // never risks a bust
      break;
    case 'mimic':
      move = total < 17 ? 'hit' : 'stand';
      break;
    case 'gambler':
      if (pair && (cards[0].rank !== '10' || Math.random() < 0.3) && cardValue(cards[0].rank) !== 5) move = 'split';
      else if (total >= 9 && total <= 11) move = 'double';
      else if (soft && total <= 18) move = Math.random() < 0.6 ? 'double' : 'hit';
      else move = total <= 16 || (total === 17 && Math.random() < 0.25) ? 'hit' : 'stand';
      break;
  }
  if (can[move]) return move;
  if (move === 'double' || move === 'split') return can.hit && total < 17 ? 'hit' : 'stand';
  if (move === 'surrender') return can.hit ? 'hit' : 'stand';
  return can.hit && move === 'hit' ? 'hit' : 'stand';
}

/**
 * How busy the casino is, 0 to 1, at the players' local time: quiet in the morning, filling up
 * through the evening, busiest late at night and on weekends.
 */
export function busyness(timeZone: string | null, now = new Date()) {
  let hour = now.getUTCHours();
  let day = now.getUTCDay();
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timeZone ?? 'UTC', hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(now);
    hour = Number(parts.find((p) => p.type === 'hour')?.value ?? hour) % 24;
    day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.find((p) => p.type === 'weekday')?.value ?? '');
  } catch {
    /* unknown time zone: fall back to UTC */
  }
  const byHour = hour < 3 ? 0.75 : hour < 6 ? 0.35 : hour < 11 ? 0.12 : hour < 17 ? 0.35 : hour < 20 ? 0.55 : 0.8;
  // Friday evening through Sunday, plus the small hours of Saturday and Sunday.
  const weekend = (day === 5 && hour >= 17) || day === 6 || day === 0 || (day === 1 && hour < 3);
  return Math.min(0.95, byHour + (weekend ? 0.2 : 0));
}

/** At or above this busyness NPCs may take every seat; below it, one is kept open for people. */
export const PEAK = 0.8;

/** A random head count for `seats` open NPC seats at this level of busyness. */
export function npcTarget(seats: number, busy: number) {
  let n = 0;
  for (let i = 0; i < seats; i++) if (Math.random() < busy) n++;
  return n;
}

/** Whether a time zone name is one the server understands. */
export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
