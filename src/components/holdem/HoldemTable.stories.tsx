import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useEffect } from 'preact/hooks';
import { THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { settleCardsNow } from '../Card.tsx';
import { HoldemDock, useRaiseTo } from './HoldemDock.tsx';
import { HoldemTable } from './HoldemTable.tsx';
import { SCENARIOS, type Scenario, sampleTable } from './samples.ts';

type Args = { hand: Scenario; players: number; theme: string; dock: boolean };

/**
 * The Hold'em table from the sample hands in samples.ts (the same ones as the /holdem preview),
 * at any stage of a hand, with two to six players and any table look. It lays itself out for its
 * box: the oval when wide, the phone layout under 760 pixels.
 */
function Stage({ hand, players, theme, dock, width, height }: Args & { width: number; height: number }) {
  const view = sampleTable(hand, players, theme || null);
  const raise = useRaiseTo(view, 'me');
  // Cards appear in place rather than being dealt each time a control changes.
  useEffect(() => settleCardsNow(), [hand, players]);
  const themed = theme && isThemeCode(theme) ? theme : null;
  const act = () => {};
  return (
    <div
      class={themed ? 'themed' : undefined}
      data-theme={themed ?? undefined}
      style={{ width: `${width}px`, height: `${height}px`, display: 'flex', flexDirection: 'column', ...(themed ? { '--back-img': `url(${themeBack(themed)})` } : {}) }}
    >
      <div class="table-col" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <HoldemTable view={view} me="me" skew={0} reactions={[]} onReact={() => {}} onAct={act} raise={raise} />
        {dock && <HoldemDock view={view} me="me" skew={0} onAct={act} raise={raise} />}
      </div>
    </div>
  );
}

const meta: Meta<Args> = {
  title: "Hold'em/Table",
  parameters: { layout: 'fullscreen' },
  args: { hand: 'flop', players: 6, theme: '', dock: true },
  argTypes: {
    hand: { control: 'select', options: Object.keys(SCENARIOS), labels: SCENARIOS },
    players: { control: { type: 'range', min: 2, max: 6, step: 1 } },
    theme: { control: 'select', options: ['', ...THEME_CODES], labels: { '': 'Classic' } },
  },
};
export default meta;
type Story = StoryObj<Args>;

export const Wide: Story = {
  render: (args) => <Stage {...args} width={1200} height={820} />,
};

export const Phone: Story = {
  render: (args) => <Stage {...args} width={390} height={844} />,
};

export const Showdown: Story = {
  args: { hand: 'showdown' },
  render: (args) => <Stage {...args} width={1200} height={820} />,
};
