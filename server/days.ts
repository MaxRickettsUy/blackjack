/** The calendar day of `at` in a time zone, like 2026-12-10: for the weekly game, buybacks and gifts. */
export function dayOf(at: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

const DAY = 24 * 60 * 60 * 1000;

/** Whole calendar days from `from` to `to` (two dayOf dates). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
