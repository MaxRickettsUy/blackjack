import type { Meta, StoryObj } from '@storybook/preact-vite';
import { RecentResults } from './Table.tsx';

/**
 * The win/loss tracker: your latest rounds (blackjack) or hands (Hold'em) since you sat down,
 * oldest first: green a win, red a loss, an empty ring a push or a hand that broke even.
 */
const meta: Meta<{ results: string; poker: boolean }> = {
  title: 'Win-loss tracker',
  args: { results: '25, -10, 0, 40, -10, -25, 10', poker: false },
  argTypes: { results: { control: 'text', description: "Each round's net, oldest first, comma-separated" } },
};
export default meta;
type Story = StoryObj<{ results: string; poker: boolean }>;

const parse = (s: string) =>
  s
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n))
    .slice(-10);

export const Dots: Story = {
  render: ({ results, poker }) => <RecentResults list={parse(results)} poker={poker} />,
};

/** On a phone, on your seat's top border (the seat's status steps down under it). */
export const OnAPhoneSeat: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  render: ({ results, poker }) => (
    <section class="c-me" style={{ width: '340px', height: '110px', marginTop: '16px' }}>
      <RecentResults list={parse(results)} poker={poker} />
      <span class="c-me-state">Betting</span>
    </section>
  ),
};

/** On the wide table, along the foot of your name plate. */
export const OnANamePlate: Story = {
  render: ({ results, poker }) => (
    <div class="seat mine" style={{ position: 'relative' }}>
      <div class="plate" style={{ position: 'relative', left: 0, top: 0, transform: 'none' }}>
        <span class="plate-dot" />
        <span class="plate-name">
          Max<span class="plate-you"> (you)</span>
        </span>
        <span class="plate-bank">$1,000</span>
        <RecentResults list={parse(results)} poker={poker} />
      </div>
    </div>
  ),
};

/** Nothing until the first round is played. */
export const Empty: Story = {
  args: { results: '' },
  render: ({ results, poker }) => (
    <div style={{ color: 'var(--faint)', fontSize: '13px' }}>
      (renders nothing) <RecentResults list={parse(results)} poker={poker} />
    </div>
  ),
};
