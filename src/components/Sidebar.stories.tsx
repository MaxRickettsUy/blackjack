import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import type { ChatMessage, GameKind, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { BaccaratBank } from '../games/baccarat.tsx';
import { BlackjackBank, BlackjackStackSetting } from '../games/blackjack.tsx';
import { CrapsBank, CrapsSeatSettings } from '../games/craps.tsx';
import { HoldemBank, HoldemSeatSettings } from '../games/holdem.tsx';
import { RouletteBank } from '../games/roulette.tsx';
import { ShoveltossBank } from '../games/shoveltoss.tsx';
import { sampleBaccarat } from './baccarat/Baccarat.stories.tsx';
import { sampleCraps } from './craps/samples.ts';
import { GlobalChat } from './GlobalChat.tsx';
import { sampleTable as sampleHoldem } from './holdem/samples.ts';
import { sampleRoulette } from './roulette/samples.ts';
import { sampleObjectives, sampleRound } from './samples.ts';
import { sampleShoveltoss } from './shoveltoss/Shoveltoss.stories.tsx';
import { type MenuTab, Sidebar } from './Sidebar.tsx';
import { sampleSlots } from './slots/Slots.stories.tsx';
import { TopbarBank } from './TopbarBank.tsx';

type Game = GameKind;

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
  if (game === 'baccarat') {
    const table = sampleBaccarat('result', 4);
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <BaccaratBank me={me} net={table.nets[me.id]} />, top: null };
  }
  if (game === 'shoveltoss') {
    const table = sampleShoveltoss('landed', 4);
    const me = table.players.find((p) => p.id === 'me')!;
    return { table: table as TableView, bank: <ShoveltossBank me={me} net={table.nets[me.id]} />, top: null };
  }
  if (game === 'slots') {
    const table = sampleSlots();
    const me = table.players.find((p) => p.id === 'me')!;
    return {
      table: table as TableView,
      bank: (
        <TopbarBank net={table.nets[me.id]}>
          <span class="topbar-label">Bankroll</span>
          <span class="topbar-value">{money(me.bank)}</span>
        </TopbarBank>
      ),
      top: null,
    };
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
  parameters: { layout: 'fullscreen', api: { '/api/objectives': sampleObjectives(1) } },
  args: { game: 'blackjack' },
  argTypes: { game: { control: 'inline-radio', options: ['slots', 'shoveltoss', 'blackjack', 'holdem', 'baccarat', 'roulette', 'craps'] } },
};
export default meta;
type Story = StoryObj<{ game: Game }>;

function SampleMenu({ game, initial }: { game: Game; initial: MenuTab }) {
  const { table, top } = parts(game);
  const [tab, setTab] = useState<MenuTab>(initial);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: '1', publicId: 'ana', name: 'Ana', emoji: '🍀', at: Date.now(), text: 'Anyone up for poker?' },
  ]);
  const chat = <GlobalChat conn={{
    status: 'open', publicId: 'me', messages, unread: false, markChatRead: () => {},
    sendChat: async (text) => {
      setMessages((list) => [...list, { id: String(list.length + 1), publicId: 'me', name: 'Max', emoji: '🦊', at: Date.now(), text }]);
      return null;
    },
  }} />;
  return (
    <div class="room" style={{ height: '100dvh' }}>
      <div />
      <Sidebar table={table} me="me" open onClose={() => {}} onGo={() => {}} send={() => {}} gameTop={top}
        tab={tab} setTab={setTab} chat={chat} unread={false} />
    </div>
  );
}

export const Menu: Story = {
  render: ({ game }) => <SampleMenu game={game} initial="games" />,
};

export const Chat: Story = {
  render: ({ game }) => <SampleMenu game={game} initial="chat" />,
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
