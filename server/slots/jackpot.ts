import { randomInt } from 'node:crypto';
import { JACKPOT_CONTRIB_CENTS, JACKPOT_ODDS, JACKPOT_SEED, type JackpotLast, type JackpotView } from '../../shared/slots.ts';

export interface JackpotSnapshot {
  cents: number;
  last?: JackpotLast;
}

/**
 * Casino-wide progressive jackpot for Le Shoppe De Sloppe. Every paid spin feeds 2% of its bet
 * into the pot (tracked in cents so whole-dollar bets add exact integers) and rolls with odds
 * strictly proportional to the bet (bet / JACKPOT_ODDS), so every stake has the same return per
 * dollar. Paid in whole dollars on top of the reel payout, then reseeded to $500.
 */
export class Jackpot {
  private cents: number;
  private last?: JackpotLast;

  constructor(
    saved?: JackpotSnapshot,
    private readonly roll: (odds: number) => number = (n) => randomInt(n),
  ) {
    this.cents = Jackpot.validCents(saved?.cents);
    this.last = Jackpot.validLast(saved?.last);
  }

  private static validCents(c: unknown): number {
    return typeof c === 'number' && Number.isFinite(c) && c >= JACKPOT_SEED * 100 ? Math.floor(c) : JACKPOT_SEED * 100;
  }

  private static validLast(l: unknown): JackpotLast | undefined {
    if (!l || typeof l !== 'object') return undefined;
    const { name, amount, at } = l as Partial<JackpotLast>;
    if (typeof name === 'string' && name && typeof amount === 'number' && Number.isFinite(amount) && amount >= JACKPOT_SEED && typeof at === 'number' && Number.isFinite(at)) {
      return { name, amount: Math.floor(amount), at };
    }
    return undefined;
  }

  /** Whole dollars currently in the pot. */
  get amount(): number {
    return Math.floor(this.cents / 100);
  }

  /** Contribute from a paid spin and roll for the jackpot; returns whole dollars won (or 0). */
  spin(bet: number, winner: string, now = Date.now()): number {
    this.cents += bet * JACKPOT_CONTRIB_CENTS;
    if (this.roll(JACKPOT_ODDS) >= bet) return 0;
    const won = this.amount;
    this.cents = JACKPOT_SEED * 100;
    this.last = { name: winner, amount: won, at: now };
    return won;
  }

  view(): JackpotView {
    return { amount: this.amount, last: this.last ? { ...this.last } : null };
  }

  snapshot(): JackpotSnapshot {
    return this.last ? { cents: this.cents, last: { ...this.last } } : { cents: this.cents };
  }

  restore(saved?: JackpotSnapshot) {
    this.cents = Jackpot.validCents(saved?.cents);
    this.last = Jackpot.validLast(saved?.last);
  }

  reset() {
    this.cents = JACKPOT_SEED * 100;
    this.last = undefined;
  }
}
