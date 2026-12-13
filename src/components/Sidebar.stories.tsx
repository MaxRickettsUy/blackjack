import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { TableView } from '../../shared/types.ts';
import { BlackjackBank, BlackjackBankrolls, BlackjackStackSetting } from '../games/blackjack.tsx';
import { HoldemBank, HoldemPlayers, HoldemSeatSettings } from '../games/holdem.tsx';
import { CrapsBank, CrapsPlayers, CrapsSeatSettings } from '../games/craps.tsx';
import { RouletteBank, RoulettePlayers } from '../games/roulette.tsx';
import { sampleTable as sampleHoldem } from './holdem/samples.ts';
import { sampleCraps } from './craps/samples.ts';
import { sampleRoulette } from './roulette/samples.ts';
import { sampleLeaderboard, sampleRound } from './samples.ts';
import { Sidebar } from './Sidebar.tsx';

type Game = 'blackjack' | 'holdem' | 'roulette' | 'craps';

/** Each game's table as the menu and top bar see it, with its own parts in the menu's slots (as src/main.tsx does). */
function parts(game: Game) {
  if (game === 'blackjack') {
    const table = sampleRound('settling', 5, { log: LOG });
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <BlackjackBank me={me} />, top: <BlackjackStackSetting table={table} me={me} send={() => {}} />, bottom: <BlackjackBankrolls table={table} me="me" /> };
  }
  if (game === 'holdem') {
    const table = { ...sampleHoldem('turn', 6, null), log: LOG };
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <HoldemBank me={me} />, top: <HoldemSeatSettings table={table} me={me} send={() => {}} />, bottom: <HoldemPlayers table={table} me="me" /> };
  }
  if (game === 'craps') {
    const table = { ...sampleCraps('result', 5), log: LOG };
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <CrapsBank me={me} />, top: <CrapsSeatSettings me={me} send={() => {}} />, bottom: <CrapsPlayers table={table} me="me" /> };
  }
  const table = { ...sampleRoulette('landed', 5), log: LOG };
  const me = table.players.find((p) => p.id === 'me')!;
  return { table: table as TableView, bank: <RouletteBank me={me} />, top: null, bottom: <RoulettePlayers table={table} me="me" /> };
}

const LOG = [
  { id: 1, at: Date.now() - 60_000, text: 'Max sat down', tone: 'info' as const },
  { id: 2, at: Date.now() - 40_000, text: 'Rosa won $25', tone: 'win' as const },
  { id: 3, at: Date.now() - 20_000, text: 'Jules lost $50', tone: 'lose' as const },
  { id: 4, at: Date.now() - 5_000, text: 'Max won $25', tone: 'win' as const },
];

/**
 * The table menu: the table's code and invite link, listing, the game's own settings and players,
 * the leaderboard and the log. A side panel on a wide screen, a sheet from the bottom on a phone.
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
    const { table, top, bottom } = parts(game);
    return (
      <div class="room" style={{ height: '100dvh', minHeight: '700px', justifyContent: 'flex-end' }}>
        <Sidebar table={table} me="me" open onClose={() => {}} leaderboard={sampleLeaderboard(game)} send={() => {}} gameTop={top} gameBottom={bottom} />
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
