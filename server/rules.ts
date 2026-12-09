import type { Rules } from '../shared/types.ts';

/**
 * Blackjack's house rules. In a module of their own so wallets can read the starting bankroll
 * without loading the blackjack table, which would make a loop of imports (wallets, the shared
 * table, blackjack).
 */
export const RULES: Rules = {
  decks: 6,
  minBet: 10,
  maxBet: 5000,
  startingBankroll: 1000,
  seats: 5,
};
