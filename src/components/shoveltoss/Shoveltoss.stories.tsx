import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { LOOK_IDS, isLookId, lookBack } from '../../../shared/looks.ts';
import { type BetId, type Bets, type Landing, type ShovelPhase, type ShoveltossView, addChip, betTotal, payout } from '../../../shared/shoveltoss.ts';
import { type Placing, ShoveltossDock } from './ShoveltossDock.tsx';
import { ShoveltossTable } from './ShoveltossTable.tsx';

type Args = { phase: ShovelPhase; players: number; landing: Landing; three: boolean; theme: string };

const OTHERS: { seat: number; name: string; emoji: string | null; bets: Bets }[] = [
  { seat: 0, name: 'Rosa', emoji: null, bets: { in: 25 } },
  { seat: 1, name: 'Lou', emoji: '🌵', bets: { out: 50 } },
  { seat: 3, name: 'Priya', emoji: null, bets: { stick: 3, in: 5 } },
  { seat: 4, name: 'Dmitri', emoji: '🎩', bets: { perfect: 1, out: 25 } },
  { seat: 5, name: 'June', emoji: '🍀', bets: { in: 50 } },
];

const RECENT: Landing[] = ['in', 'out', 'in', 'stick', 'out', 'out', 'in', 'in', 'out', 'in', 'perfect', 'out'];

export function sampleShoveltoss(phase: ShovelPhase, players = 4, landing: Landing = 'stick', theme: string | null = null, mine: Bets = { in: 10, stick: 2 }): ShoveltossView {
  const landed = phase === 'landed' ? landing : null;
  const others = OTHERS.slice(0, Math.max(0, Math.min(5, players - 1))).map((o) => {
    const res = landed ? payout(o.bets, landed) : null;
    return {
      id: `p${o.seat}`,
      name: o.name,
      emoji: o.emoji,
      seat: o.seat,
      npc: true,
      connected: true,
      bank: 980,
      bets: o.bets,
      ready: true,
      lastBets: o.bets,
      lastNet: res ? res.back - betTotal(o.bets) : null,
      wins: res?.wins ?? [],
    };
  });
  const myRes = landed ? payout(mine, landed) : null;
  const me = {
    id: 'me',
    name: 'Max',
    emoji: '🦊',
    seat: 2,
    npc: false,
    connected: true,
    bank: 1_120,
    bets: mine,
    ready: false,
    lastBets: mine,
    lastNet: myRes ? myRes.back - betTotal(mine) : null,
    wins: myRes?.wins ?? [],
  };
  return {
    game: 'shoveltoss',
    code: 'DIRT',
    deadline: phase === 'betting' ? Date.now() + 18_000 : null,
    now: Date.now(),
    waiting: [],
    public: true,
    theme,
    secret: false,
    nets: { me: 65 },
    phase,
    toss: 15,
    landing: landed,
    recent: landed ? [landed, ...RECENT] : RECENT,
    players: [...others, me].sort((a, b) => a.seat - b.seat),
    seats: 6,
  };
}

function Stage({ phase, players, landing, three, theme, width, height }: Args & { width: string; height: string }) {
  const [mine, setMine] = useState<Bets>({ in: 10, stick: 2 });
  const [placing, setPlacing] = useState<Placing>(5);
  const view = sampleShoveltoss(phase, players, landing, theme || null, mine);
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
        <ShoveltossTable view={view} me="me" mine={mine} onPlace={place} canBet={phase === 'betting'} three={three} />
        <ShoveltossDock view={view} me={me} skew={0} bets={mine} placing={placing} onPlacing={setPlacing} onBets={setMine} onUndo={null} onMove={() => {}} onBuyback={() => {}} />
      </main>
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Shoveltoss/Table',
  excludeStories: /^sample/,
  parameters: { layout: 'fullscreen' },
  args: { phase: 'betting', players: 4, landing: 'stick', three: true, theme: '' },
  argTypes: {
    phase: { control: 'inline-radio', options: ['betting', 'tossing', 'landed'] },
    players: { control: { type: 'range', min: 1, max: 6, step: 1 } },
    landing: { control: 'inline-radio', options: ['out', 'in', 'stick', 'perfect'] },
    three: { control: 'boolean', description: '3D pit (WebGL) or flat SVG pit' },
    theme: { control: 'select', options: ['', ...LOOK_IDS], labels: { '': 'Classic' } },
  },
};
export default meta;
type Story = StoryObj<Args>;

export const Wide: Story = { render: (args) => <Stage {...args} width="1200px" height="800px" /> };
export const Phone: Story = { globals: { viewport: { value: 'phone', isRotated: false } }, render: (args) => <Stage {...args} width="100vw" height="100dvh" /> };
export const Stick: Story = { args: { phase: 'landed', landing: 'stick' }, render: (args) => <Stage {...args} width="1200px" height="800px" /> };
export const PerfectStick: Story = { args: { phase: 'landed', landing: 'perfect' }, render: (args) => <Stage {...args} width="1200px" height="800px" /> };
