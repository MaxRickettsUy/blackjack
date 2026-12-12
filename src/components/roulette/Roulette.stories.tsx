import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import type { Bets, RoulettePhase } from '../../../shared/roulette.ts';
import { THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { Layout } from './Layout.tsx';
import { type Placing, RouletteDock } from './RouletteDock.tsx';
import { RouletteTable } from './RouletteTable.tsx';
import { Wheel } from './Wheel.tsx';
import { MY_BETS, sampleRoulette } from './samples.ts';

type Args = { phase: RoulettePhase; players: number; result: number; theme: string };

/**
 * The roulette table and its dock, from roulette/samples.ts: everyone's chips on one layout in
 * their seat's colour. Upright on a phone, lying across a wide screen with the wheel at its end.
 * Chips you place here go down on the layout (nothing is sent anywhere).
 */
function Stage({ phase, players, result, theme, width, height }: Args & { width: string; height: string }) {
  const [mine, setMine] = useState<Bets>(MY_BETS);
  const [placing, setPlacing] = useState<Placing>(5);
  const view = sampleRoulette(phase, players, result, theme || null, mine);
  const me = view.players.find((p) => p.id === 'me')!;
  const place = (spot: string) => {
    if (placing === 'eraser') {
      const { [spot]: _, ...rest } = mine;
      setMine(rest);
    } else setMine({ ...mine, [spot]: (mine[spot] ?? 0) + placing });
  };
  const themed = theme && isThemeCode(theme) ? theme : null;
  return (
    <div
      class={`app${themed ? ' themed' : ''}`}
      data-theme={themed ?? undefined}
      style={{ width, height, minHeight: 0, ...(themed ? { '--back-img': `url(${themeBack(themed)})` } : {}) }}
    >
      <main class="rl-table">
        <RouletteTable view={view} me="me" mine={mine} onPlace={place} canBet={phase === 'betting'} />
        <RouletteDock view={view} me={me} skew={0} bets={mine} placing={placing} onPlacing={setPlacing} onBets={setMine} onUndo={null} onMove={() => {}} onBuyback={() => {}} />
      </main>
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Roulette/Table',
  parameters: { layout: 'fullscreen' },
  args: { phase: 'betting', players: 4, result: 17, theme: '' },
  argTypes: {
    phase: { control: 'inline-radio', options: ['betting', 'spinning', 'landed'] },
    players: { control: { type: 'range', min: 1, max: 6, step: 1 } },
    result: { control: { type: 'range', min: 0, max: 36, step: 1 } },
    theme: { control: 'select', options: ['', ...THEME_CODES], labels: { '': 'Classic' } },
  },
};
export default meta;
type Story = StoryObj<Args>;

export const Wide: Story = { render: (args) => <Stage {...args} width="1200px" height="800px" /> };
/** On a phone: the story fills a phone-sized frame, and the layout stands upright. */
export const Phone: Story = { globals: { viewport: { value: 'phone', isRotated: false } }, render: (args) => <Stage {...args} width="100vw" height="100dvh" /> };
export const Landed: Story = { args: { phase: 'landed' }, render: (args) => <Stage {...args} width="1200px" height="800px" /> };

/** The betting layout alone: tap a spot to put a $5 chip on it; the won spots glow once the ball lands. */
export const BettingLayout: StoryObj<{ wide: boolean; result: number; landed: boolean }> = {
  parameters: { layout: 'centered' },
  args: { wide: false, result: 17, landed: false },
  render: ({ wide, result, landed }) => {
    const [bets, setBets] = useState<Bets>(MY_BETS);
    const won = landed ? new Set(sampleRoulette('landed', 1, result, null, bets).players[0].wins.map((w) => w.spot)) : new Set<string>();
    return (
      <div style={{ width: wide ? '900px' : '360px' }}>
        <Layout
          seats={[{ seat: 2, mine: true, bets }]}
          onPlace={(spot) => setBets({ ...bets, [spot]: (bets[spot] ?? 0) + 5 })}
          disabled={landed}
          result={landed ? result : null}
          wonSpots={won}
          wide={wide}
        />
      </div>
    );
  },
};

/** The wheel: spinning with no destination while the ball rolls, then easing the ball into its pocket. */
export const TheWheel: StoryObj<{ spinning: boolean; result: number; size: number }> = {
  parameters: { layout: 'centered' },
  args: { spinning: true, result: 17, size: 300 },
  argTypes: { result: { control: { type: 'range', min: 0, max: 36, step: 1 } } },
  render: ({ spinning, result, size }) => <Wheel spinning={spinning} result={spinning ? null : result} size={size} />,
};
