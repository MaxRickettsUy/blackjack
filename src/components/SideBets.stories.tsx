import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { SIDE_BETS, type SideBet, type SideBets, type SideResult } from '../../shared/sidebets.ts';
import { ChipStack } from './Chip.tsx';
import { type BetTarget, SeatHint, SideCircle, SideCircles } from './Table.tsx';
import { samplePlayer, sampleTable } from './samples.ts';

/**
 * Blackjack's side bets: Perfect Pairs, Lucky Ladies and Bust It, as circles round your wager, and
 * the pay table that shows over your seat while you bet on one.
 */
const meta: Meta = {
  title: 'Blackjack/Side bets',
};
export default meta;

type Moment = 'betting' | 'riding' | 'settled';

/** Each circle at a moment of the round: chosen while betting, holding chips, then won or lost. */
export const Circles: StoryObj<{ moment: Moment; stake: number }> = {
  args: { moment: 'betting', stake: 25 },
  argTypes: { moment: { control: 'inline-radio', options: ['betting', 'riding', 'settled'] } },
  render: ({ moment, stake }) => {
    const sides: SideBets = { pairs: stake, ladies: stake, bust: 0 };
    const results: SideResult[] =
      moment === 'settled'
        ? [
            { kind: 'pairs', bet: stake, net: stake * 6, label: 'Mixed pair' },
            { kind: 'ladies', bet: stake, net: -stake, label: 'No 20' },
          ]
        : [];
    const p = samplePlayer({ sides, sideResults: results });
    const table = sampleTable({ phase: moment === 'betting' ? 'betting' : 'playing', players: [p] });
    const [target, setTarget] = useState<BetTarget>('ladies');
    return (
      <div style={{ display: 'flex', gap: '24px' }}>
        {SIDE_BETS.map((k) => (
          <SideCircle key={k} p={p} table={table} kind={k} target={target} onTarget={moment === 'betting' ? setTarget : undefined} size={22} />
        ))}
      </div>
    );
  },
};

/**
 * Round your wager on the wide table: Pairs above it on the left, Ladies below, Bust It on the
 * right (the end seats lay them out differently: see .side-circles in styles.css).
 */
export const AroundTheWager: StoryObj<{ wager: number; pairs: number; ladies: number; bust: number }> = {
  args: { wager: 50, pairs: 5, ladies: 0, bust: 25 },
  render: ({ wager, pairs, ladies, bust }) => {
    const p = samplePlayer({ bet: wager, sides: { pairs, ladies, bust } });
    const table = sampleTable({ phase: 'playing', players: [p] });
    return (
      <div style={{ position: 'relative', width: '320px', height: '170px' }}>
        <div style={{ position: 'absolute', left: '160px', top: '70px' }}>
          {/* The felt's printed ring (r = 40), as FeltSvg draws it. */}
          <div style={{ position: 'absolute', left: '-40px', top: '-40px', width: '80px', height: '80px', borderRadius: '50%', border: '1.5px solid rgb(201 164 92 / 0.5)' }} />
          <div class="seat-stake">
            <ChipStack amount={wager} />
            <SideCircles p={p} table={table} />
          </div>
        </div>
      </div>
    );
  },
};

/** What the dock's chips go on, over your circle on the wide table: a pay table once you pick a side bet. */
export const PayTable: StoryObj<{ target: BetTarget }> = {
  args: { target: 'bust' },
  argTypes: { target: { control: 'inline-radio', options: ['main', ...SIDE_BETS] satisfies (BetTarget | SideBet)[] } },
  render: ({ target }) => (
    <div style={{ position: 'relative', width: '420px', height: '260px' }}>
      <div class="seat" style={{ left: '210px', top: '250px' }}>
        <SeatHint target={target} />
      </div>
    </div>
  ),
};

/** On a phone the same pay table fills the space where your cards will land, the bet's name at the top. */
export const PayTableOnAPhone: StoryObj<{ target: BetTarget }> = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  args: { target: 'ladies' },
  argTypes: { target: { control: 'inline-radio', options: ['main', ...SIDE_BETS] } },
  render: ({ target }) => (
    <div class="c-hands n0" style={{ width: '340px', border: '1px dashed rgb(255 255 255 / 0.15)' }}>
      <SeatHint target={target} />
    </div>
  ),
};
