import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { Rank, Suit } from '../../shared/types.ts';
import { PlayingCard } from './Card.tsx';

const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

/** Cards are placed absolutely by their table; here each sits in a box its size (`--cw` sets the width). */
function Slot({ width, children }: { width: number; children: preact.ComponentChildren }) {
  return <div style={{ position: 'relative', width: `${width}px`, height: `${width * 1.405}px`, '--cw': `${width}px` }}>{children}</div>;
}

const meta: Meta = {
  title: 'Cards',
};
export default meta;

export const FaceUp: StoryObj<{ rank: Rank; suit: Suit; width: number }> = {
  args: { rank: 'Q', suit: 'H', width: 84 },
  argTypes: {
    rank: { control: 'select', options: RANKS },
    suit: { control: 'inline-radio', options: SUITS },
    width: { control: { type: 'range', min: 28, max: 160, step: 2 } },
  },
  render: ({ rank, suit, width }) => (
    <Slot width={width}>
      <PlayingCard key={`${rank}${suit}`} card={{ id: `${rank}${suit}`, rank, suit }} style={{ left: 0, top: 0 }} />
    </Slot>
  ),
};

/** The back, in the table's look (the classic one here; a themed table sets its own). */
export const FaceDown: StoryObj<{ width: number }> = {
  args: { width: 84 },
  render: ({ width }) => (
    <Slot width={width}>
      <PlayingCard card={{ id: 'down', hidden: true }} style={{ left: 0, top: 0 }} />
    </Slot>
  ),
};

/** One of each rank in a suit, to check the pips and court cards. */
export const ASuit: StoryObj<{ suit: Suit; width: number }> = {
  args: { suit: 'S', width: 64 },
  argTypes: { suit: { control: 'inline-radio', options: SUITS } },
  render: ({ suit, width }) => (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(7, ${width}px)`, gap: '10px' }}>
      {RANKS.map((r) => (
        <Slot key={r} width={width}>
          <PlayingCard key={`${r}${suit}`} card={{ id: `${r}${suit}`, rank: r, suit }} style={{ left: 0, top: 0 }} />
        </Slot>
      ))}
    </div>
  ),
};
