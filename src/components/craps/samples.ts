import { type Bets, type CrapsPhase, type CrapsPlayerView, type CrapsView, type Dice, LIMITS, type Point, judge } from '../../../shared/craps.ts';

/**
 * Sample craps tables for Storybook: the players from the /craps-preview page with their chips
 * down, at a phase of a throw. You're in seat 2, and Rosa, in seat 0, has the dice.
 */

const OTHERS: { seat: number; name: string; bets: Bets }[] = [
  { seat: 0, name: 'Rosa', bets: { pass: 10, 'odds-pass': 30 } },
  { seat: 1, name: 'Lou', bets: { place6: 12, place8: 12 } },
  { seat: 3, name: 'Priya', bets: { pass: 10, come9: 10, 'odds-come9': 40 } },
  { seat: 4, name: 'Dmitri', bets: { dont: 10, 'odds-dont': 60 } },
  { seat: 5, name: 'June', bets: { field: 5, hard8: 2 } },
];

export const MY_BETS: Bets = { pass: 25, 'odds-pass': 75, place6: 18, come5: 10, 'odds-come5': 20, hard4: 5 };

/** A table at `phase` with `count` players (1 to 6), the point on `point`, and `dice` thrown once they've landed. */
export function sampleCraps(phase: CrapsPhase, count = 5, point: Point | null = 4, dice: Dice = [4, 4], theme: string | null = null, mine: Bets = MY_BETS): CrapsView {
  const result = phase === 'result';
  const player = (seat: number, name: string, bets: Bets, you: boolean): CrapsPlayerView => {
    const judged = judge(bets, point, dice);
    return {
      id: you ? 'me' : `seat-${seat}`,
      name,
      emoji: you ? '🦊' : null,
      npc: !you && seat !== 0,
      seat,
      connected: true,
      bank: you ? 840 : 600,
      bets: result ? judged.left : bets,
      shoots: true,
      ready: false,
      outcomes: result ? judged.outcomes : [],
      lastNet: result ? judged.net : null,
      handNet: 0,
    };
  };
  return {
    game: 'craps',
    code: 'DICE',
    phase,
    point: result ? (dice[0] + dice[1] === point || dice[0] + dice[1] === 7 ? null : point) : point,
    shooter: 'seat-0',
    rollFrom: phase === 'betting' ? Date.now() - 1 : null,
    dice: phase === 'throwing' ? null : dice,
    call: result ? 'Eight, the hard way.' : null,
    handThrows: 6,
    throws: 48,
    recent: [{ dice: [5, 6], point: null }, { dice: [2, 2], point: null }, { dice: [3, 4], point: 9 }, { dice: [4, 5], point: 9 }, { dice: [6, 3], point: null }],
    longest: { name: 'Rosa', throws: 23 },
    players: [...OTHERS.slice(0, Math.max(0, count - 1)).map((o) => player(o.seat, o.name, o.bets, false)), player(2, 'Max', mine, true)].sort((a, b) => a.seat - b.seat),
    seats: 6,
    limits: LIMITS,
    deadline: phase === 'betting' ? Date.now() + 18_000 : null,
    now: Date.now(),
    waiting: [],
    public: true,
    theme,
    secret: false,
    nets: { me: 45 },
  };
}
