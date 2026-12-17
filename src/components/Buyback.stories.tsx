import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { BuybackView } from '../../shared/buyback.ts';
import { card } from './samples.ts';
import { BuybackModal } from './Buyback.tsx';

/**
 * The buyback mini games, played when your whole bankroll is under $10 (and as the weekly game):
 * each as the server sends it. The wheel and the chip drop arrive decided and animate to their result.
 */
const VIEWS: Record<string, BuybackView> = {
  wheel: { game: 'wheel', segments: [1000, 25, 50, 100, 25, 50, 250, 25, 50, 100, 25, 50], result: 6, payout: 250, done: true },
  chipDrop: { game: 'plinko', rows: 8, slots: [1000, 500, 250, 100, 25, 100, 250, 500, 1000], path: [1, 0, 1, 1, 0, 1, 0, 0], payout: 25, done: true },
  scratchStart: { game: 'scratch', cells: [null, null, null, null, null, null, null, null, null], picks: [], picksLeft: 3, payout: null, done: false },
  scratchDone: { game: 'scratch', cells: [25, 100, 50, 25, 500, 25, 50, 100, 25], picks: [1, 4, 8], picksLeft: 0, payout: 500, done: true },
  highLowStart: { game: 'highlow', card: card('7H'), ladder: [10, 25, 50, 100, 250, 500, 1000], step: 0, last: null, payout: null, done: false },
  highLowClimbing: { game: 'highlow', card: card('JS'), ladder: [10, 25, 50, 100, 250, 500, 1000], step: 3, last: 'right', payout: null, done: false },
};

const meta: Meta<{ kicker: string }> = {
  title: 'Shared/Buyback games',
  parameters: { layout: 'fullscreen' },
  args: { kicker: 'Buyback' },
  argTypes: { kicker: { control: 'inline-radio', options: ['Buyback', 'Weekly bonus'] } },
};
export default meta;
type Story = StoryObj<{ kicker: string }>;

const story = (view: BuybackView): Story => ({
  render: ({ kicker }) => <BuybackModal key={JSON.stringify(view)} view={view} kicker={kicker} onMove={() => {}} onCollect={() => {}} />,
});

export const PrizeWheel = story(VIEWS.wheel);
export const ChipDrop = story(VIEWS.chipDrop);
export const ScratchCard = story(VIEWS.scratchStart);
export const ScratchCardScratched = story(VIEWS.scratchDone);
export const HighLow = story(VIEWS.highLowStart);
export const HighLowClimbing = story(VIEWS.highLowClimbing);
