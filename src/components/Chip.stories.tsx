import type { Meta, StoryObj } from '@storybook/preact-vite';
import { BankStacks, Chip, ChipStack, DENOMINATIONS, POKER_DENOMINATIONS } from './Chip.tsx';

/** Chips: one chip, a stack as a bet is pushed out, and a bankroll as a dealer would hand it over. */
const meta: Meta = {
  title: 'Chips',
};
export default meta;

export const OneChip: StoryObj<{ value: (typeof POKER_DENOMINATIONS)[number]; size: number }> = {
  args: { value: 25, size: 56 },
  argTypes: {
    value: { control: 'select', options: POKER_DENOMINATIONS },
    size: { control: { type: 'range', min: 18, max: 96, step: 2 } },
  },
  render: ({ value, size }) => <Chip value={value} size={size} />,
};

export const EveryDenomination: StoryObj<{ size: number }> = {
  args: { size: 56 },
  render: ({ size }) => (
    <div style={{ display: 'flex', gap: '12px' }}>
      {POKER_DENOMINATIONS.map((v) => (
        <Chip key={v} value={v} size={size} />
      ))}
    </div>
  ),
};

/** A bet in its circle: the fewest chips that make the amount, biggest at the bottom, at most `max` high. */
export const Stack: StoryObj<{ amount: number; size: number; max: number; poker: boolean }> = {
  args: { amount: 135, size: 40, max: 6, poker: false },
  argTypes: { amount: { control: { type: 'number', min: 0, step: 5 } } },
  render: ({ amount, size, max, poker }) => (
    <div style={{ position: 'relative', height: `${size * 2.5}px`, display: 'flex', alignItems: 'flex-end' }}>
      <ChipStack amount={amount} size={size} max={max} denominations={poker ? POKER_DENOMINATIONS : DENOMINATIONS} />
    </div>
  ),
};

/** A bankroll beside a seat: a few stacks, one per size, largest on the left. */
export const Bankroll: StoryObj<{ amount: number; size: number; kinds: number }> = {
  args: { amount: 1340, size: 20, kinds: 3 },
  render: ({ amount, size, kinds }) => <BankStacks amount={amount} size={size} max={8} kinds={kinds} label={`Chips: $${amount}`} />,
};
