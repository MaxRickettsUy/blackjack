import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { Action, BlackjackView } from '../../shared/types.ts';
import { ActionButtons, Dock, HintButton } from './Dock.tsx';
import type { BetTarget } from './Table.tsx';
import { ROUNDS, type Round, samplePlayer, sampleRound } from './samples.ts';

/** Blackjack's dock under the table: chips and your bet while betting, your moves on your turn, insurance, and the result. */
type Args = { round: Round; target: BetTarget; width: number };

function DockAt({ table, target, width }: { table: BlackjackView; target: BetTarget; width: number | string }) {
  const me = table.players.find((p) => p.id === 'me')!;
  return (
    <div style={{ width: typeof width === 'number' ? `${width}px` : width }}>
      <Dock table={table} me={me} send={() => {}} skew={0} onLeave={() => {}} target={target} />
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Blackjack/Dock',
  args: { round: 'betting', target: 'main', width: 1000 },
  argTypes: {
    round: { control: 'select', options: Object.keys(ROUNDS), labels: ROUNDS },
    target: { control: 'inline-radio', options: ['main', 'pairs', 'ladies', 'bust'] },
    width: { control: { type: 'range', min: 320, max: 1200, step: 10 } },
  },
};
export default meta;
type Story = StoryObj<Args>;

export const AtAMoment: Story = { render: ({ round, target, width }) => <DockAt table={sampleRound(round)} target={target} width={width} /> };
export const OnAPhone: Story = { globals: { viewport: { value: 'phone', isRotated: false } }, parameters: { layout: 'fullscreen' }, render: ({ round, target }) => <DockAt table={sampleRound(round)} target={target} width="100vw" /> };

/** Ready, waiting for the others (or the countdown) to deal. */
export const Ready: Story = {
  render: ({ target, width }) => {
    const t = sampleRound('betting');
    return <DockAt table={{ ...t, players: t.players.map((p) => (p.id === 'me' ? { ...p, ready: true } : p)) }} target={target} width={width} />;
  },
};

/** Under the table's minimum with nothing left: the buyback offer. */
export const Broke: Story = {
  render: ({ target, width }) => {
    const t = sampleRound('betting');
    return <DockAt table={{ ...t, players: t.players.map((p) => (p.id === 'me' ? samplePlayer({ bankroll: 4, bank: 4, bet: 0 }) : p)) }} target={target} width={width} />;
  },
};

/** Your moves, as the dock and the table's crescent draw them; only some are open at a time. */
export const Moves: StoryObj<{ only: Action[]; double: boolean; split: boolean; surrender: boolean }> = {
  args: { only: ['hit', 'stand', 'double', 'split', 'surrender'], double: true, split: true, surrender: true },
  argTypes: { only: { control: 'check', options: ['hit', 'stand', 'double', 'split', 'surrender'] } },
  render: ({ only, double, split, surrender }) => {
    const t = sampleRound('yourTurn');
    const table = { ...t, turn: { ...t.turn!, options: { hit: true, stand: true, double, split, surrender } } };
    return (
      <div class="dock-buttons actions" style={{ width: '560px' }}>
        <ActionButtons table={table} me={table.players.find((p) => p.id === 'me')!} send={() => {}} only={only} />
      </div>
    );
  },
};

/** The hints toggle by quick chat; lit while hints are on (it remembers, in this browser). */
export const HintsToggle: StoryObj = {
  render: () => (
    <div style={{ position: 'relative', width: '140px', height: '80px' }}>
      <HintButton />
    </div>
  ),
};
