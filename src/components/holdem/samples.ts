import type { HoldemPlayerView, HoldemView, LastAction, Street } from '../../../shared/holdem.ts';
import type { Card, PublicCard, Rank, Suit } from '../../../shared/types.ts';

/**
 * Sample Hold'em tables for the development-only /holdem preview: a hand at each stage, with two
 * to six players, so the table design can be judged before the engine exists.
 */

const card = (code: string): Card => {
  const suit = code.slice(-1) as Suit;
  const rank = code.slice(0, -1) as Rank;
  return { id: `c-${code}`, rank, suit };
};
/** A face-down card: the same id as the real one (as the server will send), so it turns over in place at showdown. */
const down = (code: string): PublicCard => ({ id: `c-${code}`, hidden: true });

export const SCENARIOS = {
  waiting: 'Between hands',
  preflop: 'Preflop, your turn',
  flop: 'Flop, facing a bet',
  turn: 'Turn, waiting on another player',
  river: 'River, someone all in',
  showdown: 'Showdown',
} as const;
export type Scenario = keyof typeof SCENARIOS;

/** Seats around the table (0 is on the dealer's left, as at blackjack) and who sits in each. */
const CAST: { id: string; name: string; emoji: string | null; npc: boolean; seat: number }[] = [
  { id: 'me', name: 'Max', emoji: '🦊', npc: false, seat: 2 },
  { id: 'sam', name: 'Sam', emoji: null, npc: false, seat: 0 },
  { id: 'ana', name: 'Ana', emoji: null, npc: true, seat: 4 },
  { id: 'theo', name: 'Theo', emoji: '🎩', npc: false, seat: 1 },
  { id: 'priya', name: 'Priya', emoji: null, npc: true, seat: 5 },
  { id: 'jules', name: 'Jules', emoji: '🌵', npc: false, seat: 3 },
];

/** Each player's hole cards, and what they'd hold by the river on the showdown board. */
const HOLE: Record<string, [string, string]> = {
  me: ['JH', 'JS'],
  sam: ['AD', 'KC'],
  ana: ['9C', '8C'],
  theo: ['QD', '10D'],
  priya: ['7S', '2H'],
  jules: ['AS', '5S'],
};
const BOARD = ['KH', 'JD', '4C', '9S', '2D'].map(card);
const BEST: Record<string, { name: string; cards: string[] }> = {
  me: { name: 'Three jacks', cards: ['c-JH', 'c-JS', 'c-JD', 'c-KH', 'c-9S'] },
  sam: { name: 'Pair of kings', cards: ['c-KC', 'c-KH', 'c-AD', 'c-JD', 'c-9S'] },
  theo: { name: 'Queen high', cards: ['c-QD', 'c-KH', 'c-JD', 'c-10D', 'c-9S'] },
  jules: { name: 'Ace high', cards: ['c-AS', 'c-KH', 'c-JD', 'c-9S', 'c-5S'] },
  ana: { name: 'Pair of nines', cards: ['c-9C', 'c-9S', 'c-KH', 'c-JD', 'c-8C'] },
  priya: { name: 'Pair of twos', cards: ['c-2H', 'c-2D', 'c-KH', 'c-JD', 'c-9S'] },
};
/** Your best hand as the board comes out. */
const MY_BEST: Partial<Record<Street, string>> = {
  preflop: 'Pair of jacks',
  flop: 'Three jacks',
  turn: 'Three jacks',
  river: 'Three jacks',
};

interface Plan {
  street: Street;
  board: number;
  pots: number[];
  /** Per player: their stack, bet this street, what they last did, and whether they're out of the hand. */
  seats: Record<string, { stack: number; bet?: number; last?: LastAction; folded?: boolean; allIn?: boolean }>;
  turn: string | null;
  toCall?: number;
  minTo?: number | null;
}

const PLANS: Record<Scenario, Plan> = {
  waiting: {
    street: 'waiting',
    board: 0,
    pots: [],
    seats: { me: { stack: 200 }, sam: { stack: 184 }, ana: { stack: 260 }, theo: { stack: 92 }, priya: { stack: 150 }, jules: { stack: 210 } },
    turn: null,
  },
  preflop: {
    street: 'preflop',
    board: 0,
    pots: [],
    seats: {
      sam: { stack: 183, bet: 1, last: { kind: 'smallBlind', amount: 1 } },
      theo: { stack: 90, bet: 2, last: { kind: 'bigBlind', amount: 2 } },
      me: { stack: 200 },
      jules: { stack: 204, bet: 6, last: { kind: 'raise', amount: 6 } },
      ana: { stack: 260, last: { kind: 'fold' }, folded: true },
      priya: { stack: 150 },
    },
    turn: 'me',
    toCall: 6,
    minTo: 10,
  },
  flop: {
    street: 'flop',
    board: 3,
    pots: [27],
    seats: {
      sam: { stack: 165, bet: 12, last: { kind: 'bet', amount: 12 } },
      theo: { stack: 84, last: { kind: 'check' } },
      me: { stack: 194 },
      jules: { stack: 204, last: { kind: 'fold' }, folded: true },
      ana: { stack: 260, last: { kind: 'fold' }, folded: true },
      priya: { stack: 144, last: { kind: 'fold' }, folded: true },
    },
    turn: 'me',
    toCall: 12,
    minTo: 24,
  },
  turn: {
    street: 'turn',
    board: 4,
    pots: [63],
    seats: {
      sam: { stack: 153, last: { kind: 'check' } },
      theo: { stack: 72, last: { kind: 'fold' }, folded: true },
      me: { stack: 182, bet: 30, last: { kind: 'bet', amount: 30 } },
      jules: { stack: 204, last: { kind: 'fold' }, folded: true },
      ana: { stack: 260, last: { kind: 'fold' }, folded: true },
      priya: { stack: 144, last: { kind: 'fold' }, folded: true },
    },
    turn: 'sam',
  },
  river: {
    street: 'river',
    board: 5,
    pots: [123, 60],
    seats: {
      sam: { stack: 0, bet: 40, last: { kind: 'allin' }, allIn: true },
      theo: { stack: 30, last: { kind: 'fold' }, folded: true },
      me: { stack: 152 },
      jules: { stack: 124, bet: 40, last: { kind: 'call', amount: 40 } },
      ana: { stack: 260, last: { kind: 'fold' }, folded: true },
      priya: { stack: 144, last: { kind: 'fold' }, folded: true },
    },
    turn: 'me',
    toCall: 40,
    minTo: null,
  },
  showdown: {
    street: 'showdown',
    board: 5,
    pots: [243, 60],
    seats: {
      sam: { stack: 0, allIn: true },
      theo: { stack: 30, folded: true },
      me: { stack: 112 },
      jules: { stack: 124 },
      ana: { stack: 260, folded: true },
      priya: { stack: 144, folded: true },
    },
    turn: null,
  },
};

/** A sample table at `scenario` with `count` players (2 to 6); you're always one of them. */
export function sampleTable(scenario: Scenario, count: number, theme: string | null): HoldemView {
  const plan = PLANS[scenario];
  const cast = CAST.slice(0, Math.max(2, Math.min(6, count)));
  const inHand = plan.street !== 'waiting';
  const players: HoldemPlayerView[] = cast.map((c) => {
    const s = plan.seats[c.id];
    const mine = c.id === 'me';
    const showdown = plan.street === 'showdown' && !s.folded;
    const cards: PublicCard[] = !inHand || s.folded ? [] : mine || showdown ? HOLE[c.id].map(card) : HOLE[c.id].map(down);
    const best = mine && inHand ? (plan.street === 'showdown' ? BEST.me : { name: MY_BEST[plan.street]!, cards: [] }) : showdown ? BEST[c.id] : null;
    return {
      id: c.id,
      name: c.name,
      emoji: c.emoji,
      npc: c.npc,
      seat: c.seat,
      connected: true,
      stack: s.stack,
      bet: s.bet ?? 0,
      cards,
      folded: !!s.folded,
      allIn: !!s.allIn,
      sittingOut: false,
      last: s.last ?? null,
      best,
      won: plan.street === 'showdown' && mine ? 303 : null,
      bank: mine ? 800 + s.stack : null,
      // A few hands already played, for the win/loss tracker over your seat.
      recent: mine ? [24, -12, 0, -6, 60, -2] : [],
    };
  });
  const seated = players.map((p) => p.seat).sort((a, b) => a - b);
  return {
    game: 'holdem',
    code: 'HOLD',
    theme,
    secret: false,
    nets: { me: -36 },
    public: true,
    street: plan.street,
    board: BOARD.slice(0, plan.board),
    pots: plan.pots.map((amount) => ({ amount, eligible: players.filter((p) => !p.folded).map((p) => p.id) })),
    blinds: { small: 1, big: 2 },
    buyIn: { min: 80, max: 200 },
    seats: 6,
    button: inHand ? seated[seated.length - 1] : null,
    smallBlind: inHand ? seated[0] : null,
    bigBlind: inHand ? seated[1] : null,
    turn: plan.turn && players.some((p) => p.id === plan.turn)
      ? {
          playerId: plan.turn,
          toCall: plan.toCall ?? 0,
          minTo: plan.minTo === undefined ? 4 : plan.minTo,
          maxTo: (players.find((p) => p.id === plan.turn)?.stack ?? 0) + (players.find((p) => p.id === plan.turn)?.bet ?? 0),
        }
      : null,
    deadline: plan.turn ? Date.now() + 20_000 : plan.street === 'waiting' ? Date.now() + 5_000 : null,
    now: Date.now(),
    waiting: [],
    players,
    hand: 42,
  };
}
