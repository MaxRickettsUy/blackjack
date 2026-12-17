import { dayOf, daysBetween } from './days.ts';
import { validTimeZone } from './npc.ts';
import { type Wallet, creditGift } from './wallets.ts';

/**
 * The weekly game: once a week, whatever your bankroll, one of the buyback mini games on the house
 * (server/buyback.ts decides it, as for a buyback). It comes back on the seventh calendar day
 * after your last, in your own time zone (played on a Tuesday evening, ready again from the next
 * Tuesday). Both days are read in the same zone, so games are never much under six days apart:
 * claiming another time zone can bring a game a day early at most.
 *
 * Starting the game uses up the week, so walking away from a wheel can't reroll it. Its winnings
 * count as money given, like a buyback's, so the leaderboard still ranks what people win at the
 * tables.
 */

const WEEKLY_EVERY_DAYS = 7;

/** Whether a wallet may start this week's game; `tz` is the player's time zone (UTC if not valid). */
export function weeklyAvailable(wallet: Wallet, tz: unknown, now = Date.now()): boolean {
  if (wallet.weeklyAt === undefined) return true;
  const zone = validTimeZone(tz) ? tz : 'UTC';
  return daysBetween(dayOf(wallet.weeklyAt, zone), dayOf(now, zone)) >= WEEKLY_EVERY_DAYS;
}

/** The week's winnings into the bankroll, counted as money given (like a buyback, but not one). */
export const creditWeekly = creditGift;
