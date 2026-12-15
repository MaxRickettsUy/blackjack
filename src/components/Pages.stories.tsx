import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { BuybackView } from '../../shared/buyback.ts';
import { Daily } from './Daily.tsx';
import { LeaderboardPage } from './LeaderboardPage.tsx';
import { BackTile, PlayerPage, ProfilePage, ProfileTab, UnlockPopup } from './Profile.tsx';
import { sampleLeaderboard, sampleProfile } from './samples.ts';
import { SecretsSteps } from './Secrets.tsx';
import { Welcome } from './Welcome.tsx';
import { FIND_REWARD, THEME_CODES, themeBack } from '../../shared/themes.ts';

/** The pages and popups beyond the tables, each against a pretend server. */
const meta: Meta = { title: 'Pages/Other', parameters: { layout: 'fullscreen' } };
export default meta;

/** The welcome: the first time someone comes to the casino, before they have a bankroll. */
export const Welcoming: StoryObj = {
  parameters: { api: { '/api/profile': null }, storage: { 'holecard.welcomed': null } },
  render: () => <Welcome />,
};

/**
 * The daily game's offer: once a day, one of the buyback games on the house. As on the site,
 * **Not now** hides it until the page is opened anew: reload the preview to see it again.
 */
export const DailyOffer: StoryObj = {
  parameters: {
    api: {
      // Offered; starting it spins the wheel (decided by the server), and collecting pays it.
      '/api/daily': { available: true },
      '/api/daily/start': { game: 'wheel', segments: [1000, 25, 50, 100, 25, 50, 250, 25, 50, 100, 25, 50], result: 3, payout: 100, done: true } satisfies BuybackView,
      '/api/daily/collect': { amount: 100 },
    },
    storage: { 'holecard.welcomed': '1' },
  },
  render: () => <Daily />,
};

/** /profile: who you are, your record at each game, and the card backs you've found. */
export const Profile: StoryObj<{ newcomer: boolean }> = {
  args: { newcomer: false },
  parameters: {
    api: (args: { newcomer: boolean }) => ({
      '/api/profile': args.newcomer ? sampleProfile({ name: null, emoji: null, total: 1000, bankroll: 1000, profit: 0, stats: { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: 1000, rebuys: 0 }, backs: [], holdem: null, roulette: null, craps: null }) : sampleProfile(),
    }),
  },
  render: (args) => <ProfilePage key={String(args.newcomer)} />,
};

/** /p/K7Q2-M9XD: someone else's profile, from the leaderboard, or for an ID nobody has. */
export const SomeoneElse: StoryObj<{ found: boolean }> = {
  args: { found: true },
  parameters: {
    api: (args: { found: boolean }) => {
      const { bankroll: _b, total: _t, backs: _k, ...record } = sampleProfile({ name: 'Rosa', emoji: '🎲' });
      return { '/api/players/K7Q2-M9XD': args.found ? record : { status: 404, body: { error: "There's no player with that ID." } } };
    },
  },
  render: (args) => <PlayerPage key={String(args.found)} id="K7Q2-M9XD" />,
};

/** The same, in the table menu's Profile tab. */
export const ProfileInTheMenu: StoryObj = {
  parameters: { layout: 'centered', api: { '/api/profile': sampleProfile() } },
  render: () => (
    <div class="sidebar" style={{ position: 'static', width: '380px', transform: 'none' }}>
      <ProfileTab />
    </div>
  ),
};

/** /leaderboard: everyone's all-time standings, overall or for one game. */
export const Leaderboard: StoryObj<{ yourRank: number }> = {
  args: { yourRank: 2 },
  argTypes: { yourRank: { control: { type: 'range', min: 1, max: 10, step: 1 } } },
  parameters: {
    api: (args: { yourRank: number }) => ({
      '/api/leaderboard': (url: URL) => sampleLeaderboard((url.searchParams.get('game') ?? 'all') as 'all', args.yourRank),
    }),
  },
  render: (args) => <LeaderboardPage key={args.yourRank} />,
};

/** Telling people about the secret tables, once on each device: what they are, the profile's hints, and the reward. */
export const SecretTablesIntro: StoryObj = {
  render: () => <SecretsSteps onClose={() => {}} />,
};

/** Finding a secret table: its card back joins your collection, and the reward goes in your bankroll. */
export const CardBackUnlocked: StoryObj<{ theme: string; gift: boolean }> = {
  args: { theme: 'MEOW', gift: false },
  argTypes: { theme: { control: 'select', options: THEME_CODES } },
  render: ({ theme, gift }) => (
    <UnlockPopup theme={theme} reward={FIND_REWARD} kicker={gift ? 'Merry Christmas' : undefined} onClose={() => {}} onViewCollection={() => {}} />
  ),
};

/** A card back in the collection, found or still locked. */
export const CardBackTile: StoryObj<{ theme: string; locked: boolean; size: number }> = {
  parameters: { layout: 'centered' },
  args: { theme: 'MEOW', locked: false, size: 96 },
  argTypes: { theme: { control: 'select', options: THEME_CODES } },
  render: ({ theme, locked, size }) => <BackTile src={themeBack(theme as (typeof THEME_CODES)[number])} locked={locked} size={size} />,
};
