import { validTimeZone } from './npc.ts';
import { type Wallet } from './wallets.ts';
import { RULES } from './rules.ts';

/**
 * The daily game: once a day, whatever your bankroll, one of the buyback mini games on the house
 * (server/buyback.ts decides it, as for a buyback). A day is a calendar day in your own time zone,
 * and games are at least MIN_GAP apart, so changing time zones can't fit in an extra one.
 *
 * Starting the game uses up the day, so walking away from a wheel can't reroll it. Its winnings
 * count as money given, like a buyback's, so the leaderboard still ranks what people win at the
 * tables.
 */

const MIN_GAP = 12 * 60 * 60 * 1000;

/** The calendar day of `at` in a time zone, like 2026-12-10. */
function dayOf(at: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Whether a wallet may start today's game; `tz` is the player's time zone (UTC if not valid). */
export function dailyAvailable(wallet: Wallet, tz: unknown, now = Date.now()): boolean {
  if (wallet.dailyAt === undefined) return true;
  if (now - wallet.dailyAt < MIN_GAP) return false;
  const zone = validTimeZone(tz) ? tz : 'UTC';
  return dayOf(wallet.dailyAt, zone) !== dayOf(now, zone);
}

/** The day's winnings into the bankroll, counted as money given (like a buyback, but not one). */
export function creditDaily(wallet: Wallet, amount: number) {
  wallet.stats.granted = (wallet.stats.granted ?? wallet.stats.rebuys * RULES.startingBankroll) + amount;
  wallet.bankroll += amount;
  wallet.history.push(wallet.bankroll);
}
