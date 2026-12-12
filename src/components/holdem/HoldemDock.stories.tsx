import type { Meta, StoryObj } from '@storybook/preact-vite';
import { HoldemDock, TurnButtons, useRaiseTo } from './HoldemDock.tsx';
import { SCENARIOS, type Scenario, sampleTable } from './samples.ts';

/**
 * Hold'em's dock: on your turn, quick bet sizes, fold, and (on a wide screen) check or call and bet
 * or raise; off your turn, a line on what's happening. With hints on, the advice sits on top.
 */
type Args = { hand: Scenario; width: number | string };

function DockAt({ hand, width }: Args) {
  const view = sampleTable(hand, 6, null);
  const raise = useRaiseTo(view, 'me');
  return (
    <div style={{ width: typeof width === 'number' ? `${width}px` : width }}>
      <HoldemDock view={view} me="me" skew={0} onAct={() => {}} raise={raise} onSeat={() => {}} onBuyback={() => {}} onLeave={() => {}} />
    </div>
  );
}

const meta: Meta<Args> = {
  title: "Hold'em/Dock",
  args: { hand: 'flop', width: 1000 },
  argTypes: {
    hand: { control: 'select', options: Object.keys(SCENARIOS), labels: SCENARIOS },
    width: { control: { type: 'range', min: 320, max: 1200, step: 10 } },
  },
  render: (args) => <DockAt key={args.hand} {...args} />,
};
export default meta;
type Story = StoryObj<Args>;

export const YourTurn: Story = {};
export const FirstToAct: Story = { args: { hand: 'preflop' } };
export const WaitingOnAnother: Story = { args: { hand: 'turn' } };
export const OnAPhone: Story = { args: { width: '100vw' }, globals: { viewport: { value: 'phone', isRotated: false } }, parameters: { layout: 'fullscreen' } };

/** The two main moves: check or call, and bet or raise to the amount set (all in at the most). */
export const CallAndRaise: StoryObj<{ hand: Scenario; to: number }> = {
  args: { hand: 'flop', to: 24 },
  render: ({ hand, to }) => {
    const view = sampleTable(hand, 6, null);
    return (
      <div style={{ display: 'flex', gap: '12px' }}>
        <TurnButtons view={view} me="me" to={to} onAct={() => {}} advice={null} />
      </div>
    );
  },
};
