import { type Bets, LIMITS, type RoulettePhase, type RoulettePlayerView, type RouletteView, betTotal, payout } from '../../../shared/roulette.ts';

/**
 * Sample roulette tables for Storybook: the players from the /roulette-preview page, their chips
 * down, at a phase of the spin. You're in seat 2.
 */

const OTHERS: { seat: number; name: string; bets: Bets }[] = [
  { seat: 0, name: 'Rosa', bets: { red: 25 } },
  { seat: 1, name: 'Lou', bets: { n7: 5, n17: 5, n23: 5, n32: 5 } },
  { seat: 3, name: 'Priya', bets: { 'c13-17': 5, 'c20-24': 5, 's8-11': 5, st28: 5, 'c26-30': 5, 's17-20': 5 } },
  { seat: 4, name: 'Dmitri', bets: { d1: 25, d3: 25 } },
  { seat: 5, name: 'June', bets: { black: 10, n17: 1 } },
];

export const MY_BETS: Bets = { n17: 5, 's17-20': 5, odd: 25, col2: 10 };

/** A table at `phase` with `count` players (1 to 6), the ball in `result` once it has landed. */
export function sampleRoulette(phase: RoulettePhase, count = 4, result = 17, theme: string | null = null, mine: Bets = MY_BETS): RouletteView {
  const landed = phase === 'landed';
  const player = (seat: number, name: string, bets: Bets, you: boolean): RoulettePlayerView => ({
    id: you ? 'me' : `seat-${seat}`,
    name,
    emoji: you ? '🦊' : null,
    npc: !you,
    seat,
    connected: true,
    bank: you ? 1000 - (phase === 'betting' ? 0 : betTotal(bets)) + (landed ? payout(bets, result).back : 0) : 500,
    bets,
    ready: !you && phase === 'betting',
    sameBets: false,
    lastBets: you ? mine : null,
    lastNet: landed ? payout(bets, result).back - betTotal(bets) : null,
    wins: landed ? payout(bets, result).wins : [],
  });
  return {
    game: 'roulette',
    code: 'SPIN',
    phase,
    spin: 12,
    players: [...OTHERS.slice(0, Math.max(0, count - 1)).map((o) => player(o.seat, o.name, o.bets, false)), player(2, 'Max', mine, true)].sort((a, b) => a.seat - b.seat),
    result: landed ? result : null,
    recent: [...(landed ? [result] : []), 4, 0, 32, 21, 9, 26, 11, 30, 2, 35, 18, 7],
    seats: 6,
    limits: LIMITS,
    deadline: phase === 'betting' ? Date.now() + 14_000 : null,
    now: Date.now(),
    waiting: [],
    public: true,
    theme,
    secret: false,
    nets: { me: -25 },
  };
}
