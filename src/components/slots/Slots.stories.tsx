import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { spin, symbol } from '../../../server/slots/spin.ts';
import { JACKPOT_CONTRIB_CENTS, JACKPOT_SEED, type JackpotView, type SlotPlayer, type SlotsView, type Tile } from '../../../shared/slots.ts';
import { Machine } from './Machine.tsx';
import { opening } from './reels.ts';

type Outcome = '' | 'ribs' | 'frenzy' | 'buffet' | 'jackpot';
type Args = { outcome: Outcome; jackpot: number; grandBonus: boolean };

export function sampleSlots(jackpot = 1_420): SlotsView {
  return {
    game: 'slots',
    code: 'SLOP',
    deadline: null,
    now: Date.now(),
    waiting: [],
    public: true,
    theme: null,
    secret: false,
    nets: { me: 145 },
    seats: 6,
    jackpot: { amount: jackpot, last: { name: 'Bea', amount: 1_640, at: Date.now() - 3_600_000 } },
    players: [
      { id: 'me', name: 'Max', emoji: '🦊', seat: 0, npc: false, connected: true, bank: 1_240, serial: 4, bonus: null, last: null },
      { id: 'p1', name: 'Jules', emoji: '🌵', seat: 1, npc: false, connected: true, bank: 740, serial: 2, bonus: null, last: null },
    ],
  };
}

function Stage({ outcome, jackpot, grandBonus, width, height }: Args & { width: string; height: string }) {
  const [potCents, setPotCents] = useState(jackpot * 100);
  const [lastWinner, setLastWinner] = useState<JackpotView['last']>({ name: 'Bea', amount: 1_640, at: Date.now() - 3_600_000 });
  const [player, setPlayer] = useState<SlotPlayer>({
    id: 'me',
    name: 'Max',
    emoji: '🦊',
    seat: 0,
    npc: false,
    connected: true,
    bank: 1_240,
    serial: 0,
    bonus: grandBonus ? { grand: true, left: 7, bet: 10, mult: 7, total: 240 } : null,
    last: null,
  });

  const play = (bet: number) => {
    const board: Tile[] = [];
    if (outcome && outcome !== 'jackpot' && !player.bonus) {
      board.push(...opening);
      board[1] = 'wild';
      if (outcome === 'buffet') board[3] = 'double';
      if (outcome === 'ribs') board[1] = 'ribs';
      for (const i of [0, 2, 4, 5, 7]) board[i] = 'ribs';
    }
    const result = spin(bet, player.bonus, (initial) => board.shift() ?? symbol(Math.floor(Math.random() * 10000), initial));
    if (!result.free) {
      const next = potCents + bet * JACKPOT_CONTRIB_CENTS;
      if (outcome === 'jackpot') {
        const won = Math.floor(next / 100);
        result.jackpot = won;
        result.paid += won;
        result.total += won;
        setPotCents(JACKPOT_SEED * 100);
        setLastWinner({ name: player.name, amount: won, at: Date.now() });
      } else {
        setPotCents(next);
      }
    }
    setPlayer({ ...player, serial: player.serial + 1, last: result, bonus: result.bonus, bank: player.bank + result.paid - (result.free ? 0 : bet) });
  };

  return (
    <div style={{ width, height, display: 'flex', flexDirection: 'column' }}>
      <Machine player={player} jackpot={{ amount: Math.floor(potCents / 100), last: lastWinner }} play={play} />
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Slots/Machine',
  excludeStories: /^sample/,
  parameters: { layout: 'fullscreen' },
  args: { outcome: '', jackpot: 1_420, grandBonus: false },
  argTypes: {
    outcome: { control: 'select', options: ['', 'ribs', 'frenzy', 'buffet', 'jackpot'], labels: { '': 'Random spin', ribs: 'Ribs match', frenzy: 'Feeding Frenzy', buffet: 'Le Grand Buffet', jackpot: 'Progressive Jackpot' } },
    jackpot: { control: { type: 'number', min: 500, max: 10_000, step: 50 } },
    grandBonus: { control: 'boolean', description: 'Start mid-way through Le Grand Buffet free spins' },
  },
  render: (args) => <Stage key={`${args.grandBonus}-${args.jackpot}`} {...args} width="1200px" height="800px" />,
};
export default meta;
type Story = StoryObj<Args>;

export const Wide: Story = {};
export const Phone: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  render: (args) => <Stage key={`${args.grandBonus}-${args.jackpot}`} {...args} width="100vw" height="100dvh" />,
};
export const GrandBuffet: Story = { args: { grandBonus: true } };
export const JackpotSpin: Story = { args: { outcome: 'jackpot', jackpot: 2_350 } };
