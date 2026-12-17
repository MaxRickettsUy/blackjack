import { type Rules, STARTING_BANKROLL } from '../shared/types.ts';

/**
 * Blackjack's house rules. In a module of their own so wallets can read the starting bankroll
 * without loading the blackjack table, which would make a loop of imports (wallets, the shared
 * table, blackjack).
 */
export const RULES: Rules = {
  decks: 6,
  minBet: 10,
  maxBet: 5000,
  startingBankroll: STARTING_BANKROLL,
  seats: 5,
};

/** What an NPC sits down with at any game, and tops up by when their money runs short (docs/npcs.md). */
export const NPC_BANKROLL = 1000;
