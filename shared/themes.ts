/**
 * Themed private tables: an easter egg for people who know the codes. Each always exists, is never
 * listed in the lobby, and dresses the table in its own theme:
 * - its card back, public/backs/<code in lower case>.jpg (full-size originals are kept out of the
 *   repo in design/card-backs/);
 * - its felt, rail and trim colours, in styles.css under [data-theme];
 * - `minBet`, a table minimum other than the usual $10;
 * - `print`, the two curved lines printed on the felt: a big headline, then the house rules in
 *   small type, set in a code font when `mono`. The top curve holds about 30 characters at full
 *   size and the bottom about 55; longer lines shrink to fit (see Table.tsx).
 */
const RULES_LINE = 'Blackjack pays 3 to 2 · Dealer stands on all 17s';

export const THEMES = {
  XMAS: { name: 'Holiday table', minBet: 25, print: ['Happy holidays', RULES_LINE] },
  MEOW: { name: 'Cat table', print: ['Purrfect hands only', RULES_LINE] },
  RIBS: { name: 'Barbecue table', print: ['Low and slow', RULES_LINE] },
  WEED: { name: 'Green table', minBet: 420, print: ["Relax, it's 4:20 somewhere", RULES_LINE] },
  WIFF: { name: 'Whiffle ball table', print: ['Swing for the fences', RULES_LINE] },
  CODE: { name: 'Developer table', print: ['blackjack.pays(3, 2)', 'while (dealer < 17) dealer.hit()'], mono: true },
  WOOF: { name: 'Dog table', print: ["Who's a good hand?", RULES_LINE] },
  BEER: { name: 'Beer hall table', print: ['Another round?', RULES_LINE] },
  YINZ: { name: 'Steel City table', print: ["Here we go, n'at", RULES_LINE] },
} as const satisfies Record<string, { name: string; minBet?: number; print: readonly [string, string]; mono?: boolean }>;

/** A themed table's own minimum bet, if it has one. */
export function themeMinBet(code: string): number | null {
  if (!isThemeCode(code)) return null;
  const t = THEMES[code];
  return 'minBet' in t ? t.minBet : null;
}

/** The felt printing on an ordinary table. */
export const DEFAULT_PRINT = ['Blackjack pays 3 to 2', 'Dealer stands on all 17s. Insurance pays 2 to 1'] as const;

/** The felt printing for a table, themed or not. */
export function feltPrint(theme: string | null): { lines: readonly [string, string]; mono: boolean } {
  if (theme && isThemeCode(theme)) {
    const t: { print: readonly [string, string]; mono?: boolean } = THEMES[theme];
    return { lines: t.print, mono: !!t.mono };
  }
  return { lines: DEFAULT_PRINT, mono: false };
}

export type ThemeCode = keyof typeof THEMES;

export const THEME_CODES = Object.keys(THEMES) as ThemeCode[];

export const isThemeCode = (code: string): code is ThemeCode => code in THEMES;

/** Where a theme's card back image is served from. */
export const themeBack = (code: ThemeCode) => `/backs/${code.toLowerCase()}.jpg`;
