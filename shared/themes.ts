/**
 * Themed private tables: an easter egg for people who know the codes. Each always exists, is never
 * listed in the lobby, and dresses its cards (and later its table) in its own theme. The card
 * backs live in public/backs/<code in lower case>.jpg; the full-size originals are kept out of
 * the repo in design/card-backs/.
 */
export const THEMES = {
  XMAS: { name: 'Holiday table' },
  MEOW: { name: 'Cat table' },
  RIBS: { name: 'Barbecue table' },
  WEED: { name: 'Green table' },
  WIFF: { name: 'Whiffle ball table' },
  CODE: { name: 'Developer table' },
} as const;

export type ThemeCode = keyof typeof THEMES;

export const THEME_CODES = Object.keys(THEMES) as ThemeCode[];

export const isThemeCode = (code: string): code is ThemeCode => code in THEMES;

/** Where a theme's card back image is served from. */
export const themeBack = (code: ThemeCode) => `/backs/${code.toLowerCase()}.jpg`;
