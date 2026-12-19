import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { Lobby } from './Lobby.tsx';
import { sampleListings, sampleObjectives, sampleProfile } from './samples.ts';

/**
 * The way in: the entrance with a door per game (and the leaderboard's), each game's room with its
 * open tables and a panel to open your own, and an invite to one table. The tables and your profile
 * come from a pretend server (set by the controls); clicking a door moves between the rooms here.
 */
type Args = { path: string; tables: 'some' | 'none'; returning: boolean; error: string };

function Floor({ path: start, code, returning, error }: Args & { code?: string }) {
  const [path, setPath] = useState(start);
  const [emoji, setEmoji] = useState<string | null>(returning ? '🦊' : null);
  return (
    <Lobby
      path={path}
      code={code ?? null}
      initialName={returning ? 'Max' : ''}
      busy={false}
      error={error || null}
      go={setPath}
      onJoin={() => {}}
      emoji={emoji}
      onEmoji={setEmoji}
    />
  );
}

const meta: Meta<Args> = {
  title: 'Pages/Lobby',
  parameters: {
    layout: 'fullscreen',
    // The open tables, today's objectives, and your profile (none on a first visit).
    api: (args: Args) => ({
      '/api/tables': args.tables === 'some' ? sampleListings : [],
      '/api/jackpot': { amount: 1_420, last: { name: 'Bea', amount: 1_640, at: Date.now() - 3_600_000 } },
      '/api/objectives': sampleObjectives(args.returning ? 1 : 0),
      '/api/profile': args.returning ? sampleProfile() : null,
    }),
    // Greeted already, so the welcome stays shut (Pages/Welcome shows it).
    storage: { 'holecard.welcomed.1': '1' },
  },
  args: { path: '/', tables: 'some', returning: true, error: '' },
  argTypes: {
    path: { control: 'inline-radio', options: ['/', '/slots', '/shoveltoss', '/blackjack', '/poker', '/baccarat', '/roulette', '/craps'] },
    tables: { control: 'inline-radio', options: ['some', 'none'] },
    returning: { control: 'boolean', description: 'Someone with a bankroll and a name, or a first visit' },
  },
  // Start afresh (and fetch again) whenever a control changes.
  render: (args) => <Floor key={JSON.stringify(args)} {...args} />,
};
export default meta;
type Story = StoryObj<Args>;

export const Entrance: Story = {};
export const EntranceOnAPhone: Story = { globals: { viewport: { value: 'phone', isRotated: false } } };
export const RoomOnAPhone: Story = { args: { path: '/poker' }, globals: { viewport: { value: 'phone', isRotated: false } } };
export const SlotsRoom: Story = { args: { path: '/slots' } };
export const ShoveltossRoom: Story = { args: { path: '/shoveltoss' } };
export const BlackjackRoom: Story = { args: { path: '/blackjack' } };
export const PokerRoom: Story = { args: { path: '/poker' } };
export const BaccaratRoom: Story = { args: { path: '/baccarat' } };
export const RouletteRoom: Story = { args: { path: '/roulette' } };
export const CrapsRoom: Story = { args: { path: '/craps' } };
export const NoOpenTables: Story = { args: { path: '/blackjack', tables: 'none' } };
export const FirstVisit: Story = { args: { returning: false } };
export const WithAnError: Story = { args: { path: '/blackjack', error: "That table's gone. Pick another, or open your own." } };

/** An invite link (/t/MEOW): straight to its table, with your name. */
export const Invite: Story = { render: (args) => <Floor key={JSON.stringify(args)} {...args} path="/t/MEOW" code="MEOW" /> };
