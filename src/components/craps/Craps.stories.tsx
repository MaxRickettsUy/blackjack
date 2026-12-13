import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import type { Bets, CrapsPhase, Dice } from '../../../shared/craps.ts';
import { THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { type Placing, CrapsDock } from './CrapsDock.tsx';
import { CrapsTable } from './CrapsTable.tsx';
import { DicePair } from './Dice.tsx';
import { Felt } from './Felt.tsx';
import { MY_BETS, sampleCraps } from './samples.ts';
import { apply, tapChanges } from './tap.ts';

type Args = { phase: CrapsPhase; players: number; comingOut: boolean; theme: string };

/**
 * The craps table and its dock, from craps/samples.ts: everyone's chips on one felt in their
 * seat's colour, Rosa with the dice. The props are a drawer on a phone and beside the felt on a
 * wide screen. Chips you place here go down on the felt (nothing is sent anywhere).
 */
function Stage({ phase, players, comingOut, theme, width, height }: Args & { width: string; height: string }) {
  const [mine, setMine] = useState<Bets>(comingOut ? { pass: 25 } : MY_BETS);
  const [placing, setPlacing] = useState<Placing>(5);
  const point = comingOut ? null : 4;
  const view = sampleCraps(phase, players, point, [4, 4], theme || null, mine);
  const me = view.players.find((p) => p.id === 'me')!;
  const themed = theme && isThemeCode(theme) ? theme : null;
  return (
    <div
      class={`app${themed ? ' themed' : ''}`}
      data-theme={themed ?? undefined}
      style={{ width, height, minHeight: 0, ...(themed ? { '--back-img': `url(${themeBack(themed)})` } : {}) }}
    >
      <main class="rl-table">
        <CrapsTable
          view={view}
          me="me"
          mine={mine}
          onPlace={(t) => {
            const c = tapChanges(mine, t, placing, point);
            if (c) setMine(apply(mine, c));
          }}
          canBet={phase !== 'throwing'}
        />
        <CrapsDock view={view} me={me} skew={0} bets={mine} placing={placing} onPlacing={setPlacing} onChange={(c) => setMine(apply(mine, c))} onUndo={null} onMove={() => {}} onBuyback={() => {}} />
      </main>
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Craps/Table',
  parameters: { layout: 'fullscreen' },
  args: { phase: 'betting', players: 5, comingOut: false, theme: '' },
  argTypes: {
    phase: { control: 'inline-radio', options: ['betting', 'throwing', 'result'] },
    players: { control: { type: 'range', min: 1, max: 6, step: 1 } },
    comingOut: { control: 'boolean', description: 'A come-out (no point yet) rather than a point of 4' },
    theme: { control: 'select', options: ['', ...THEME_CODES], labels: { '': 'Classic' } },
  },
};
export default meta;
type Story = StoryObj<Args>;

export const Wide: Story = { render: (args) => <Stage {...args} width="1200px" height="820px" /> };
/** On a phone: the story fills a phone-sized frame, and the props become a drawer. */
export const Phone: Story = { globals: { viewport: { value: 'phone', isRotated: false } }, render: (args) => <Stage {...args} width="100vw" height="100dvh" /> };
/** A hard eight just landed: winning bets glow and the winnings fly to their owners. */
export const Result: Story = { args: { phase: 'result' }, render: (args) => <Stage {...args} width="1200px" height="820px" /> };
export const ComingOut: Story = { args: { comingOut: true }, render: (args) => <Stage {...args} width="1200px" height="820px" /> };

/** The felt alone: tap a bet to put a $5 chip on it (at its next step). */
export const TheFelt: StoryObj<{ wide: boolean; point: number }> = {
  parameters: { layout: 'centered' },
  args: { wide: false, point: 6 },
  argTypes: { point: { control: 'inline-radio', options: [0, 4, 5, 6, 8, 9, 10] } },
  render: ({ wide, point }) => {
    const [bets, setBets] = useState<Bets>(MY_BETS);
    const p = point ? (point as 4) : null;
    return (
      <div style={{ width: wide ? '960px' : '380px', height: wide ? '560px' : '520px' }}>
        <Felt seats={[{ seat: 2, mine: true, bets }]} mine={bets} point={p} onPlace={(t) => setBets(apply(bets, tapChanges(bets, t, 5, p) ?? {}))} disabled={false} won={new Set()} wide={wide} />
      </div>
    );
  },
};

/** The dice: tumbling while they're out, then settled on their faces. */
export const TheDice: StoryObj<{ rolling: boolean; a: number; b: number }> = {
  parameters: { layout: 'centered' },
  args: { rolling: false, a: 6, b: 1 },
  argTypes: { a: { control: { type: 'range', min: 1, max: 6, step: 1 } }, b: { control: { type: 'range', min: 1, max: 6, step: 1 } } },
  render: ({ rolling, a, b }) => <DicePair dice={[a, b] as Dice} rolling={rolling} size={56} throwKey={rolling ? 1 : 0} />,
};
