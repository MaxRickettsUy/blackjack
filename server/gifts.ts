import type { ThemeCode } from './secrets.ts';
import { validTimeZone } from './npc.ts';
import { dayOf } from './daily.ts';
import { type Wallet, findSecretTable } from './wallets.ts';

/**
 * Gifts from the house: a secret table unlocked for everyone, from a day on, in each player's own
 * time zone. A gift is given the next time you sit down at any table on or after that day, as if
 * you'd found the table: its card back and FIND_REWARD, once. Someone who found it already gets
 * nothing more.
 */
export const GIFTS: readonly { theme: ThemeCode; from: string; kicker: string }[] = [{ theme: 'XMAS', from: '2026-12-25', kicker: 'Merry Christmas' }];

/** Gives `wallet` any gifts due by `now` where they are; returns the ones it just got. */
export function giveGifts(wallet: Wallet, tz: unknown, now = Date.now()): { theme: ThemeCode; kicker: string }[] {
  const today = dayOf(now, validTimeZone(tz) ? tz : 'UTC');
  return GIFTS.filter((g) => today >= g.from && findSecretTable(wallet, g.theme)).map(({ theme, kicker }) => ({ theme, kicker }));
}
