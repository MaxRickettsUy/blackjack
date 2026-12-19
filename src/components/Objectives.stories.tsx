import type { Meta, StoryObj } from '@storybook/preact-vite';
import { REWARDS, type Tier } from '../../shared/objectives.ts';
import { MenuObjectives, ObjectiveDoneNote, TodayCard } from './Objectives.tsx';
import { sampleObjectives } from './samples.ts';

/** Daily objectives: the lobby's card, the table menu's list, and the toast when one completes. */
const meta: Meta = { title: 'Shared/Daily objectives' };
export default meta;

export const LobbyCard: StoryObj<{ done: number }> = {
  args: { done: 1 },
  argTypes: { done: { control: { type: 'range', min: 0, max: 3, step: 1 } } },
  parameters: {
    api: (args: { done: number }) => ({ '/api/objectives': sampleObjectives(args.done) }),
  },
  render: ({ done }) => (
    <div style={{ width: 'min(960px, 92vw)' }}>
      <TodayCard key={done} />
    </div>
  ),
};

export const InTheMenu: StoryObj<{ done: number }> = {
  args: { done: 1 },
  argTypes: { done: { control: { type: 'range', min: 0, max: 3, step: 1 } } },
  parameters: {
    api: (args: { done: number }) => ({ '/api/objectives': sampleObjectives(args.done) }),
  },
  render: ({ done }) => (
    <div class="sidebar" style={{ position: 'static', width: '360px', padding: '16px', transform: 'none' }}>
      <MenuObjectives key={done} />
    </div>
  ),
};

export const CompletedNote: StoryObj<{ tier: Tier }> = {
  args: { tier: 'hard' },
  argTypes: { tier: { control: 'inline-radio', options: ['easy', 'medium', 'hard'] } },
  render: ({ tier }) => (
    <div style={{ position: 'relative', width: '360px', height: '140px' }}>
      <ObjectiveDoneNote
        note={{
          id: 1,
          tier,
          reward: REWARDS[tier],
          label: tier === 'easy' ? 'Play 20 hands of blackjack' : tier === 'medium' ? 'Come out ahead on 5 spins at slots' : 'Trigger a free-spin bonus at slots',
        }}
        onDone={() => {}}
      />
    </div>
  ),
};
