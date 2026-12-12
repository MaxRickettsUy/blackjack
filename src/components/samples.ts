import type { BlackjackView, PlayerView } from '../../shared/types.ts';

/**
 * Sample blackjack views for Storybook: a player and a table with everything a component reads,
 * each overridable. Hold'em's equivalents are in holdem/samples.ts.
 */

export function samplePlayer(over: Partial<PlayerView> = {}): PlayerView {
  return {
    id: 'me',
    name: 'Max',
    seat: 2,
    bankroll: 1000,
    bank: 1000,
    stackLimit: null,
    connected: true,
    bet: 25,
    ready: false,
    insurance: null,
    insuranceDecided: false,
    hands: [],
    npc: false,
    emoji: null,
    lastNet: null,
    lastBet: null,
    rebet: false,
    rebetSize: 'same',
    history: [1000],
    stats: { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: 1000, rebuys: 0 },
    sides: {},
    sideResults: [],
    recent: [],
    ...over,
  };
}

export function sampleTable(over: Partial<BlackjackView> = {}): BlackjackView {
  return {
    game: 'blackjack',
    code: 'DEMO',
    deadline: null,
    log: [],
    now: Date.now(),
    waiting: [],
    public: true,
    theme: null,
    secret: false,
    phase: 'betting',
    round: 1,
    players: [samplePlayer()],
    dealer: { cards: [], total: null, soft: false, blackjack: false },
    turn: null,
    shoe: { remaining: 250, total: 312, shuffledRound: 1 },
    rules: { decks: 6, minBet: 10, maxBet: 5000, startingBankroll: 1000, seats: 5 },
    ...over,
  };
}
