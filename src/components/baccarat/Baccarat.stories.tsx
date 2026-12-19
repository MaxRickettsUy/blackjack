import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { type BaccaratPhase, type BaccaratView, type Bead, type BetId, type Bets, addChip, betTotal, judge, payout } from '../../../shared/baccarat.ts';
import { LOOK_IDS, isLookId, lookBack } from '../../../shared/looks.ts';
import type { Card } from '../../../shared/types.ts';
import { BaccaratDock, type Placing } from './BaccaratDock.tsx';
import { BaccaratTable } from './BaccaratTable.tsx';

type Winner = 'player' | 'banker' | 'tie';
type Args = { phase: BaccaratPhase; players: number; winner: Winner; theme: string };

const OTHERS: { seat: number; name: string; emoji: string | null; bets: Bets }[] = [
  { seat: 0, name: 'Rosa', emoji: null, bets: { banker: 25 } },
  { seat: 1, name: 'Lou', emoji: '🌵', bets: { player: 50 } },
  { seat: 3, name: 'Priya', emoji: null, bets: { banker: 10, tie: 5 } },
  { seat: 4, name: 'Dmitri', emoji: '🎩', bets: { player: 25, ppair: 5 } },
  { seat: 5, name: 'June', emoji: '🍀', bets: { banker: 100 } },
];

const HANDS: Record<Winner, { player: Card[]; banker: Card[] }> = {
  player: {
    player: [{ id: 'p1', rank: '9', suit: 'D' }, { id: 'p2', rank: 'K', suit: 'C' }],
    banker: [{ id: 'b1', rank: '4', suit: 'S' }, { id: 'b2', rank: '3', suit: 'H' }],
  },
  banker: {
    player: [{ id: 'p1', rank: '2', suit: 'S' }, { id: 'p2', rank: '3', suit: 'D' }, { id: 'p3', rank: 'A', suit: 'C' }],
    banker: [{ id: 'b1', rank: '5', suit: 'H' }, { id: 'b2', rank: '3', suit: 'S' }],
  },
  tie: {
    player: [{ id: 'p1', rank: '4', suit: 'H' }, { id: 'p2', rank: '4', suit: 'S' }],
    banker: [{ id: 'b1', rank: '8', suit: 'D' }, { id: 'b2', rank: '10', suit: 'C' }],
  },
};

const ROAD: Bead[] = [...'BBPBTPPBBBPBPPTBBPB'].map((c, i) => ({
  winner: c === 'B' ? 'banker' : c === 'P' ? 'player' : 'tie',
  playerPair: i === 4,
  bankerPair: i === 9,
  natural: i % 5 === 0,
}));

export function sampleBaccarat(phase: BaccaratPhase, players = 4, winner: Winner = 'player', theme: string | null = null, mine: Bets = { player: 25, tie: 5 }): BaccaratView {
  const dealt = phase !== 'betting';
  const hands = dealt ? HANDS[winner] : { player: [], banker: [] };
  const outcome = phase === 'result' ? judge(hands.player, hands.banker) : null;
  const shownHands =
    phase === 'dealing'
      ? { player: [hands.player[0], { id: 'ph', hidden: true as const }], banker: [hands.banker[0], { id: 'bh', hidden: true as const }] }
      : hands;
  const others = OTHERS.slice(0, Math.max(0, Math.min(5, players - 1))).map((o) => {
    const res = outcome ? payout(o.bets, outcome) : null;
    return {
      id: `p${o.seat}`,
      name: o.name,
      emoji: o.emoji,
      seat: o.seat,
      npc: true,
      connected: true,
      bank: 1_200,
      bets: o.bets,
      ready: true,
      lastBets: o.bets,
      lastNet: res ? res.back - betTotal(o.bets) : null,
      wins: res?.wins ?? [],
    };
  });
  const myRes = outcome ? payout(mine, outcome) : null;
  const me = {
    id: 'me',
    name: 'Max',
    emoji: '🦊',
    seat: 2,
    npc: false,
    connected: true,
    bank: 1_240,
    bets: mine,
    ready: false,
    lastBets: mine,
    lastNet: myRes ? myRes.back - betTotal(mine) : null,
    wins: myRes?.wins ?? [],
  };
  return {
    game: 'baccarat',
    code: 'PUNT',
    deadline: phase === 'betting' ? Date.now() + 18_000 : null,
    now: Date.now(),
    waiting: [],
    public: true,
    theme,
    secret: false,
    nets: { me: 85 },
    phase,
    round: 20,
    hands: shownHands,
    outcome,
    road: outcome ? [...ROAD, { winner: outcome.winner, playerPair: outcome.playerPair, bankerPair: outcome.bankerPair, natural: outcome.natural }] : ROAD,
    shoe: { remaining: 290, total: 416 },
    players: [...others, me].sort((a, b) => a.seat - b.seat),
    seats: 6,
  };
}

function Stage({ phase, players, winner, theme, width, height }: Args & { width: string; height: string }) {
  const [mine, setMine] = useState<Bets>({ player: 25, tie: 5 });
  const [placing, setPlacing] = useState<Placing>(25);
  const view = sampleBaccarat(phase, players, winner, theme || null, mine);
  const me = view.players.find((p) => p.id === 'me')!;
  const place = (bet: BetId) => {
    if (placing === 'eraser') {
      const { [bet]: _, ...rest } = mine;
      setMine(rest);
    } else setMine(addChip(mine, bet, placing));
  };
  const themed = theme && isLookId(theme) ? theme : null;
  return (
    <div
      class={`app${themed ? ' themed' : ''}`}
      data-theme={themed ?? undefined}
      style={{ width, height, minHeight: 0, ...(themed ? { '--back-img': `url(${lookBack(themed)})` } : {}) }}
    >
      <main class="rl-table">
        <BaccaratTable view={view} me="me" mine={mine} onPlace={place} canBet={phase === 'betting'} />
        <BaccaratDock view={view} me={me} skew={0} bets={mine} placing={placing} onPlacing={setPlacing} onBets={setMine} onUndo={null} onMove={() => {}} onBuyback={() => {}} />
      </main>
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Baccarat/Table',
  excludeStories: /^sample/,
  parameters: { layout: 'fullscreen' },
  args: { phase: 'betting', players: 4, winner: 'player', theme: '' },
  argTypes: {
    phase: { control: 'inline-radio', options: ['betting', 'dealing', 'result'] },
    players: { control: { type: 'range', min: 1, max: 6, step: 1 } },
    winner: { control: 'inline-radio', options: ['player', 'banker', 'tie'] },
    theme: { control: 'select', options: ['', ...LOOK_IDS], labels: { '': 'Classic' } },
  },
};
export default meta;
type Story = StoryObj<Args>;

export const Wide: Story = { render: (args) => <Stage {...args} width="1200px" height="800px" /> };
export const Phone: Story = { globals: { viewport: { value: 'phone', isRotated: false } }, render: (args) => <Stage {...args} width="100vw" height="100dvh" /> };
export const Result: Story = { args: { phase: 'result', winner: 'player' }, render: (args) => <Stage {...args} width="1200px" height="800px" /> };
export const TieResult: Story = { args: { phase: 'result', winner: 'tie' }, render: (args) => <Stage {...args} width="1200px" height="800px" /> };
