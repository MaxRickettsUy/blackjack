import type { LookId } from '../shared/looks.ts';

/**
 * The secret tables: an easter egg for people who know the codes. Each always exists, is never
 * listed in the lobby, and dresses the table in its look (shared/looks.ts). Only the server knows
 * which code is which look: the browser is told a table's look, and the codes of the secret
 * tables you've found, never the others. `minBet` is a table minimum other than the usual $10.
 */
export const SECRET_TABLES = {
  XMAS: { look: 'holiday', minBet: 25 },
  MEOW: { look: 'cat' },
  RIBS: { look: 'barbecue' },
  WEED: { look: 'green', minBet: 420 },
  WIFF: { look: 'whiffle' },
  WOOF: { look: 'dog' },
  BEER: { look: 'beerhall' },
  YINZ: { look: 'steel' },
} as const satisfies Record<string, { look: LookId; minBet?: number }>;

export type ThemeCode = keyof typeof SECRET_TABLES;

export const THEME_CODES = Object.keys(SECRET_TABLES) as ThemeCode[];

export const isThemeCode = (code: unknown): code is ThemeCode => typeof code === 'string' && Object.hasOwn(SECRET_TABLES, code);

/** The look a secret table dresses in. */
export const lookOf = (code: ThemeCode): LookId => SECRET_TABLES[code].look;

/** The secret table a look belongs to. */
export const codeOfLook = (look: string): ThemeCode | null => THEME_CODES.find((c) => SECRET_TABLES[c].look === look) ?? null;

/** A secret table's own minimum bet, if it has one. */
export function themeMinBet(code: string): number | null {
  if (!isThemeCode(code)) return null;
  const t = SECRET_TABLES[code];
  return 'minBet' in t ? t.minBet : null;
}
