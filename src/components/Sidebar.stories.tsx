import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { TableView } from '../../shared/types.ts';
import { BlackjackBank, BlackjackStackSetting } from '../games/blackjack.tsx';
import { HoldemBank, HoldemSeatSettings } from '../games/holdem.tsx';
import { CrapsBank, CrapsSeatSettings } from '../games/craps.tsx';
import { RouletteBank } from '../games/roulette.tsx';
import { sampleTable as sampleHoldem } from './holdem/samples.ts';
import { sampleCraps } from './craps/samples.ts';
import { sampleRoulette } from './roulette/samples.ts';
import { sampleRound } from './samples.ts';
import { Sidebar } from './Sidebar.tsx';

type Game = 'blackjack' | 'holdem' | 'roulette' | 'craps';

/** Each game's table as the menu and top bar see it, with its own parts in the menu's slots (as src/main.tsx does). */
function parts(game: Game) {
  if (game === 'blackjack') {
    const table = sampleRound('settling', 5);
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <BlackjackBank me={me} net={table.nets[me.id]} />, top: <BlackjackStackSetting table={table} me={me} send={() => {}} /> };
  }
  if (game === 'holdem') {
    const table = sampleHoldem('turn', 6, null);
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <HoldemBank me={me} net={table.nets[me.id]} />, top: <HoldemSeatSettings table={table} me={me} send={() => {}} /> };
  }
  if (game === 'craps') {
    const table = sampleCraps('result', 5);
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <CrapsBank me={me} net={table.nets[me.id]} />, top: <CrapsSeatSettings me={me} send={() => {}} /> };
  }
  const table = sampleRoulette('landed', 5);
  const me = table.players.find((p) => p.id === 'me')!;
  return { table: table as TableView, bank: <RouletteBank me={me} net={table.nets[me.id]} />, top: null };
}

/**
 * The table menu: the other games and the leaderboard; the table's code, invite link, the game's
 * own settings and the lobby listing, then this device's settings; and your profile. A side panel on a wide screen, a sheet from the bottom on a phone.
 */
const meta: Meta<{ game: Game }> = {
  title: 'Shared/Table menu',
  parameters: { layout: 'fullscreen' },
  args: { game: 'blackjack' },
  argTypes: { game: { control: 'inline-radio', options: ['blackjack', 'holdem', 'roulette', 'craps'] } },
};
export default meta;
type Story = StoryObj<{ game: Game }>;

export const Menu: Story = {
  render: ({ game }) => {
    const { table, top } = parts(game);
    return (
      <div class="room" style={{ height: '100dvh', minHeight: '700px', justifyContent: 'flex-end' }}>
        <Sidebar table={table} me="me" open onClose={() => {}} onGo={() => {}} send={() => {}} gameTop={top} />
      </div>
    );
  },
};

/** On a phone the menu is a sheet from the bottom. */
export const MenuOnAPhone: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  render: Menu.render,
};

/** Your money in the top bar: blackjack's bankroll (or stack), your Hold'em chips "of" everything, your roulette bankroll. (Blackjack's shows on phones; on a wide screen it's on your seat.) */
export const TopBarBankroll: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  parameters: { layout: 'centered' },
  render: ({ game }) => <div class="topbar" style={{ position: 'static' }}>{parts(game).bank}</div>,
};
