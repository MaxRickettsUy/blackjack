/**
 * The looks the secret tables dress in: their card back, felt and printing. This is all the
 * browser knows of them. Which code opens which look is kept on the server (server/secrets.ts),
 * so nothing sent to the browser, this file included, gives a code away. Each look has:
 * - its card back, public/backs/<look>.jpg (full-size originals are kept out of the repo in
 *   design/card-backs/);
 * - its felt, rail and trim colours, in styles.css under [data-theme];
 * - `print`, the two curved lines printed on the felt: a big headline, then the house rules in
 *   small type, set in a code font when `mono`. The top curve holds about 30 characters at full
 *   size and the bottom about 55; longer lines shrink to fit (see Table.tsx).
 */
const RULES_LINE = 'Blackjack pays 3 to 2. Dealer stands on all 17s';

export const LOOKS = {
  barbecue: { name: 'Barbecue table', print: ['Low and slow', RULES_LINE] },
  beerhall: { name: 'Beer hall table', print: ['Another round?', RULES_LINE] },
  cat: { name: 'Cat table', print: ['Purrfect hands only', RULES_LINE] },
  dog: { name: 'Dog table', print: ["Who's a good hand?", RULES_LINE] },
  green: { name: 'Green table', print: ["Relax, it's 4:20 somewhere", RULES_LINE] },
  holiday: { name: 'Holiday table', print: ['Happy holidays', RULES_LINE] },
  steel: { name: 'Steel City table', print: ["Here we go, n'at", RULES_LINE] },
  whiffle: { name: 'Whiffle ball table', print: ['Swing for the fences', RULES_LINE] },
} as const satisfies Record<string, { name: string; print: readonly [string, string]; mono?: boolean }>;

export type LookId = keyof typeof LOOKS;

export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

export const isLookId = (id: unknown): id is LookId => typeof id === 'string' && Object.hasOwn(LOOKS, id);

/** Where a look's card back image is served from. */
export const lookBack = (look: LookId) => `/backs/${look}.jpg`;

/**
 * The hint for each secret table you haven't found: its code's first and last letters, the
 * middle starred (X**S). Sorted, so they can't be matched to the looks above; a test checks they
 * agree with the codes on the server.
 */
export const SECRET_HINTS: readonly string[] = ['B**R', 'M**W', 'R**S', 'W**D', 'W**F', 'W**F', 'X**S', 'Y**Z'];

/** A code's hint: its first and last letters, the middle starred. */
export const hintOf = (code: string) => `${code[0]}${'*'.repeat(code.length - 2)}${code[code.length - 1]}`;

/** What finding a secret table for the first time adds to your bankroll. */
export const FIND_REWARD = 1_000;

/** The felt printing on an ordinary table. */
export const DEFAULT_PRINT = ['Blackjack pays 3 to 2', 'Dealer stands on all 17s. Insurance pays 2 to 1'] as const;

/** The felt printing for a table, in a look or not. */
export function feltPrint(look: string | null): { lines: readonly [string, string]; mono: boolean } {
  if (isLookId(look)) {
    const t: { print: readonly [string, string]; mono?: boolean } = LOOKS[look];
    return { lines: t.print, mono: !!t.mono };
  }
  return { lines: DEFAULT_PRINT, mono: false };
}
