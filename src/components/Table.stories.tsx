import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useEffect, useState } from 'preact/hooks';
import { THEME_CODES, isThemeCode, themeBack } from '../../shared/themes.ts';
import { settleCardsNow } from './Card.tsx';
import { Dock } from './Dock.tsx';
import { type BetTarget, DealerHand, Hand, Message, NetBadge, NpcTag, Table } from './Table.tsx';
import { ROUNDS, type Round, hand, sampleRound } from './samples.ts';

type Args = { round: Round; players: number; theme: string; dock: boolean };

/**
 * The blackjack table at a moment of a round, from samples.ts. It lays itself out for its box: the
 * half-moon when wide, the phone layout (CompactTable) under 760 pixels.
 */
function Stage({ round, players, theme, dock, width, height }: Args & { width: string; height: string }) {
  const table = sampleRound(round, players, { theme: theme || null });
  const me = table.players.find((p) => p.id === 'me')!;
  const [target, setTarget] = useState<BetTarget>('main');
  // Cards appear in place rather than being dealt each time a control changes.
  useEffect(() => settleCardsNow(), [round, players]);
  const themed = theme && isThemeCode(theme) ? theme : null;
  return (
    <div
      // .app, as on the site: a look's felt, rail and trim are set on .app[data-theme].
      class={`app${themed ? ' themed' : ''}`}
      data-theme={themed ?? undefined}
      style={{ width, height, display: 'flex', flexDirection: 'column', ...(themed ? { '--back-img': `url(${themeBack(themed)})` } : {}) }}
    >
      <div class="table-col" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <Table table={table} me="me" skew={0} send={() => {}} reactions={[]} betTarget={target} onBetTarget={setTarget} />
        {dock && <Dock table={table} me={me} send={() => {}} skew={0} onLeave={() => {}} target={target} />}
      </div>
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Blackjack/Table',
  parameters: { layout: 'fullscreen' },
  args: { round: 'yourTurn', players: 5, theme: '', dock: true },
  argTypes: {
    round: { control: 'select', options: Object.keys(ROUNDS), labels: ROUNDS },
    players: { control: { type: 'range', min: 1, max: 5, step: 1 } },
    theme: { control: 'select', options: ['', ...THEME_CODES], labels: { '': 'Classic' } },
  },
};
export default meta;
type Story = StoryObj<Args>;

const wide = (args: Args) => <Stage {...args} width="1200px" height="860px" />;
/** On a phone: the story fills a phone-sized frame. */
const phone = (args: Args) => <Stage {...args} width="100vw" height="100dvh" />;

export const Wide: Story = { render: wide };
export const Phone: Story = { globals: { viewport: { value: 'phone', isRotated: false } }, render: phone };
export const Betting: Story = { args: { round: 'betting' }, render: wide };
export const Settled: Story = { args: { round: 'settling' }, render: wide };
export const SplitOnAPhone: Story = { args: { round: 'split' }, globals: { viewport: { value: 'phone', isRotated: false } }, render: phone };
export const SmallPhone: Story = { args: { round: 'betting' }, globals: { viewport: { value: 'smallPhone', isRotated: false } }, render: phone };

// ─── The table's pieces ─────────────────────────────────────────────────

/** A player's hand: its cards fanned up and across, its total in a pill (lit on your turn). */
export const OneHand: StoryObj<{ cards: string; active: boolean; dim: boolean; width: number }> = {
  parameters: { layout: 'centered' },
  args: { cards: 'AS, 6D, 3C', active: true, dim: false, width: 84 },
  argTypes: { cards: { control: 'text', description: "Card codes, rank then suit: 'AS', '10H', 'QD'" } },
  render: ({ cards, active, dim, width }) => {
    useEffect(() => settleCardsNow(), [cards]);
    return (
      <div style={{ position: 'relative', width: '260px', height: '240px', display: 'grid', placeItems: 'end center' }}>
        <Hand hand={hand(cards.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean))} active={active} dim={dim} cw={width} />
      </div>
    );
  },
};

/** The dealer's cards along the top: the hole card down until the dealer plays, then the total. */
export const DealersHand: StoryObj<{ round: Round }> = {
  parameters: { layout: 'centered' },
  args: { round: 'yourTurn' },
  argTypes: { round: { control: 'inline-radio', options: ['insurance', 'yourTurn', 'settling'] } },
  render: ({ round }) => {
    useEffect(() => settleCardsNow(), [round]);
    return (
      <div style={{ position: 'relative', width: '320px', height: '200px', display: 'grid', placeItems: 'center' }}>
        <DealerHand table={sampleRound(round)} />
      </div>
    );
  },
};

/** The line on the felt: what the table is waiting for, or how the round went. */
export const FeltMessage: StoryObj<{ round: Round }> = {
  parameters: { layout: 'centered' },
  args: { round: 'settling' },
  argTypes: { round: { control: 'select', options: Object.keys(ROUNDS), labels: ROUNDS } },
  render: ({ round }) => (
    <div class="felt-message" style={{ position: 'static', transform: 'none' }}>
      <Message table={sampleRound(round)} skew={0} />
    </div>
  ),
};

/** A round's result as chips: a win's rise into place, a loss's fade up and away. */
export const Result: StoryObj<{ net: number }> = {
  parameters: { layout: 'centered' },
  args: { net: 40 },
  render: ({ net }) => (
    <div style={{ position: 'relative', width: '200px', height: '200px' }}>
      <NetBadge key={net} net={net} style={{ left: '100px', bottom: '40px' }} />
    </div>
  ),
};

export const NpcMarker: StoryObj = {
  parameters: { layout: 'centered' },
  render: () => (
    <span class="plate-name" style={{ fontSize: '16px' }}>
      Rosa
      <NpcTag />
    </span>
  ),
};
