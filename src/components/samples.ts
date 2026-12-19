import type { ObjectivesView } from '../../shared/objectives.ts';
import type { BlackjackView, Card, HandView, Leaderboard, LeaderGame, LeaderRow, PlayerView, Profile, Rank, Suit, TableListing } from '../../shared/types.ts';

/**
 * Sample data for Storybook: blackjack players, tables and rounds, and what the server's API
 * answers (a profile, a leaderboard, the lobby's tables). Each is complete, so components read
 * them as they would the server's, and overridable. Hold'em's are in holdem/samples.ts, roulette's
 * in roulette/samples.ts.
 */

let ids = 0;
/** A card from its code: rank then suit, as 'QH' or '10S'. */
export const card = (code: string): Card => ({ id: `s${ids++}-${code}`, rank: code.slice(0, -1) as Rank, suit: code.slice(-1) as Suit });

const VALUE: Record<string, number> = { A: 11, J: 10, Q: 10, K: 10 };
/** A hand from its cards, with its total worked out (aces soft while they can be). */
export function hand(codes: string[], over: Partial<HandView> = {}): HandView {
  const cards = codes.map(card);
  let total = cards.reduce((s, c) => s + (VALUE[c.rank] ?? Number(c.rank)), 0);
  let aces = cards.filter((c) => c.rank === 'A').length;
  while (total > 21 && aces) {
    total -= 10;
    aces--;
  }
  const blackjack = cards.length === 2 && total === 21;
  return {
    id: `h${ids++}`,
    cards,
    bet: 25,
    total,
    soft: aces > 0 && total <= 21,
    status: blackjack ? 'blackjack' : total > 21 ? 'bust' : 'playing',
    outcome: null,
    net: null,
    ...over,
  };
}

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
    emoji: '🦊',
    lastNet: null,
    lastBet: null,
    rebet: false,
    rebetSize: 'same',
    history: [1000, 1025, 990, 1040, 1015, 1065, 1040],
    stats: { hands: 6, won: 3, lost: 2, pushed: 1, blackjacks: 1, peak: 1065, rebuys: 0 },
    sides: {},
    sideResults: [],
    recent: [25, -10, 0, 40, -25],
    ...over,
  };
}

export function sampleTable(over: Partial<BlackjackView> = {}): BlackjackView {
  return {
    game: 'blackjack',
    code: 'DEMO',
    deadline: null,
    now: Date.now(),
    waiting: [],
    public: true,
    theme: null,
    secret: false,
    nets: { me: 120 },
    phase: 'betting',
    round: 12,
    players: [samplePlayer()],
    dealer: { cards: [], total: null, soft: false, blackjack: false },
    turn: null,
    shoe: { remaining: 250, total: 312, shuffledRound: 1 },
    rules: { decks: 6, minBet: 10, maxBet: 5000, startingBankroll: 500, seats: 5 },
    ...over,
  };
}

/** The other people at the sample table, by seat: NPCs and one friend. */
const OTHERS: { seat: number; name: string; emoji: string | null; npc: boolean; bank: number }[] = [
  { seat: 0, name: 'Rosa', emoji: null, npc: true, bank: 1325 },
  { seat: 1, name: 'Jules', emoji: '🌵', npc: false, bank: 740 },
  { seat: 3, name: 'Theo', emoji: '🎩', npc: true, bank: 2210 },
  { seat: 4, name: 'Priya', emoji: null, npc: true, bank: 455 },
];

export const ROUNDS = {
  betting: 'Betting open',
  insurance: 'Dealer shows an ace',
  yourTurn: 'Your turn',
  split: 'Your turn, split hands',
  settling: 'Round settled',
} as const;
export type Round = keyof typeof ROUNDS;

/**
 * A blackjack table at a moment of a round, with `count` players (1 to 5; you're always one), as
 * the server would send it: hands, the dealer's cards (the hole card hidden until the dealer plays),
 * whose turn it is, and the results once settled.
 */
export function sampleRound(round: Round, count = 5, over: Partial<BlackjackView> = {}): BlackjackView {
  const inRound = round !== 'betting';
  const others = OTHERS.slice(0, Math.max(0, Math.min(4, count - 1)));
  const othersHands: Record<number, string[]> = { 0: ['10S', '7D'], 1: ['9C', '9H'], 3: ['AS', 'KD'], 4: ['5H', '6C', '8S'] };
  const settled = round === 'settling';
  const players = others.map((o, i) =>
    samplePlayer({
      id: `p${o.seat}`,
      name: o.name,
      emoji: o.emoji,
      npc: o.npc,
      seat: o.seat,
      bank: o.bank,
      bankroll: o.bank,
      bet: [25, 50, 10, 100][i],
      ready: true,
      hands: inRound ? [hand(othersHands[o.seat], { bet: [25, 50, 10, 100][i], status: settled ? 'stood' : 'playing', outcome: settled ? (['win', 'lose', 'blackjack', 'win'] as const)[i] : null })] : [],
      lastNet: settled ? [25, -50, 15, 100][i] : null,
      recent: [],
      sides: o.seat === 3 && inRound ? { bust: 5 } : {},
    }),
  );
  const mine = (() => {
    switch (round) {
      case 'betting':
        return samplePlayer({ bet: 25, sides: { pairs: 5 } });
      case 'insurance':
        return samplePlayer({ hands: [hand(['10H', '9D'])], insurance: null });
      case 'yourTurn':
        return samplePlayer({ hands: [hand(['5D', '6S'])], sides: { pairs: 5 }, sideResults: [{ kind: 'pairs', bet: 5, net: -5, label: 'No pair' }] });
      case 'split':
        return samplePlayer({ bet: 50, hands: [hand(['8S', '3D', '9C'], { status: 'stood' }), hand(['8H', '2C'])] });
      case 'settling':
        return samplePlayer({ hands: [hand(['KH', 'QD'], { status: 'stood', outcome: 'win', net: 25 })], lastNet: 25 });
    }
  })();
  const dealer: BlackjackView['dealer'] = !inRound
    ? { cards: [], total: null, soft: false, blackjack: false }
    : settled
      ? { cards: ['6C', 'JD', 'KS'].map(card), total: 26, soft: false, blackjack: false }
      : { cards: [card(round === 'insurance' ? 'AH' : '6C'), { id: 'hole', hidden: true }], total: null, soft: false, blackjack: false };
  const all = [...players, mine].sort((a, b) => a.seat! - b.seat!);
  const yourTurn = round === 'yourTurn' || round === 'split';
  return sampleTable({
    phase: settled ? 'settling' : round === 'insurance' ? 'insurance' : yourTurn ? 'playing' : 'betting',
    players: all,
    dealer,
    turn: yourTurn ? { playerId: 'me', hand: round === 'split' ? 1 : 0, options: { hit: true, stand: true, double: true, split: false, surrender: round === 'yourTurn' } } : null,
    deadline: Date.now() + 18_000,
    ...over,
  });
}

// ─── What the server's API answers ─────────────────────────────────────

export function sampleProfile(over: Partial<Profile> = {}): Profile {
  return {
    id: 'K7Q2-M9XD',
    name: 'Max',
    emoji: '🦊',
    username: 'Max',
    hasPassword: false,
    bankroll: 1240,
    total: 1440,
    profit: 440,
    stats: { hands: 212, won: 98, lost: 101, pushed: 13, blackjacks: 11, peak: 1810, rebuys: 1, granted: 1000 },
    backs: [
      { look: 'cat', code: 'MEOW' },
      { look: 'green', code: 'WEED' },
    ],
    holdem: { hands: 86, won: 21, showdowns: 30, biggestPot: 412, net: 136 },
    roulette: { spins: 40, won: 15, biggestWin: 175, net: -60 },
    craps: { hands: 18, won: 7, pointsMade: 3, longestHand: 14, biggestWin: 120, net: 45 },
    slots: { spins: 72, freeSpins: 10, bonuses: 1, won: 9, biggestWin: 125, net: 30 },
    shoveltoss: { tosses: 30, won: 16, sticks: 2, biggestWin: 110, net: 25 },
    baccarat: { rounds: 24, won: 11, naturals: 5, biggestWin: 90, net: -20 },
    // What's left of the profit once the other games' nets are taken out.
    blackjackNet: 440 - 136 + 60 - 45 - 25 + 20,
    found: 2,
    objectives: 7,
    ...over,
  };
}

const NAMES: [string, string | null][] = [
  ['Edie', '🎲'],
  ['Max', '🦊'],
  ['Jules', '🌵'],
  ['Bea', null],
  ['Ike', '🐙'],
  ['Lena', null],
  ['Otis', '🎩'],
  ['Wren', null],
  ['Sal', '🍀'],
  ['June', null],
];

export function sampleLeaderboard(game: LeaderGame = 'all', youRank = 2): Leaderboard {
  const top: LeaderRow[] = NAMES.map(([name, emoji], i) => ({
    rank: i + 1,
    id: `ID${i}-${name.toUpperCase()}`,
    name,
    emoji,
    profit: Math.round(2400 / (i + 1) - 180),
    hands: 40 + ((i * 37) % 300),
    you: i + 1 === youRank,
  }));
  return { game, top, you: top[youRank - 1] ?? null, yourHands: 212, minHands: 20 };
}

export function sampleObjectives(done = 1): ObjectivesView {
  return {
    day: '2026-12-18',
    objectives: [
      { id: 'bj-hands', tier: 'easy', game: 'blackjack', label: 'Play 20 hands of blackjack', target: 20, progress: done >= 1 ? 20 : 12, done: done >= 1, reward: 25 },
      { id: 'sl-ahead', tier: 'medium', game: 'slots', label: 'Come out ahead on 5 spins at slots', target: 5, progress: done >= 2 ? 5 : 3, done: done >= 2, reward: 100 },
      { id: 'rl-straight', tier: 'hard', game: 'roulette', label: 'Hit a single number at roulette', target: 1, progress: done >= 3 ? 1 : 0, done: done >= 3, reward: 250 },
    ],
  };
}

export const sampleListings: TableListing[] = [
  { game: 'slots', code: 'SLOP', people: [{ name: 'Edie', emoji: '🎲' }], npcs: 0, open: 5, playing: false, private: false, theme: null },
  { game: 'shoveltoss', code: 'DIRT', people: [{ name: 'Rosa', emoji: null }], npcs: 2, open: 3, playing: true, private: false, theme: null },
  { game: 'blackjack', code: 'MEOW', people: [{ name: 'Jules', emoji: '🌵' }], npcs: 2, open: 3, playing: true, private: false, theme: 'cat' },
  { game: 'blackjack', code: 'RKTQ', people: [], npcs: 0, open: 5, playing: false, private: false, theme: null },
  { game: 'holdem', code: 'PKRX', people: [{ name: 'Bea', emoji: null }, { name: 'Ike', emoji: '🐙' }], npcs: 2, open: 2, playing: true, private: false, theme: null, stakes: '$1/$2' },
  { game: 'baccarat', code: 'PUNT', people: [{ name: 'Priya', emoji: null }], npcs: 3, open: 2, playing: true, private: false, theme: null },
  { game: 'roulette', code: 'SPIN', people: [], npcs: 3, open: 6, playing: false, private: false, theme: null },
  { game: 'craps', code: 'DICE', people: [{ name: 'Otis', emoji: '🎩' }], npcs: 2, open: 3, playing: true, private: false, theme: null },
];
