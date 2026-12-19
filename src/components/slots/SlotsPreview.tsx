import { useState } from 'preact/hooks';
import { spin, symbol } from '../../../server/slots/spin.ts';
import type { SlotPlayer, Tile } from '../../../shared/slots.ts';
import { Machine } from './Machine.tsx';
import { opening } from './reels.ts';

/** Development only. Run the same resolver locally with optional scripted opening boards. */
export function SlotsPreview() {
  const [choice, setChoice] = useState(new URLSearchParams(location.search).get('show') ?? '');
  const [player, setPlayer] = useState<SlotPlayer>({
    name: 'Chef', id: 'preview', bank: 500, bonus: null, serial: 0, last: null,
    npc: false, emoji: null, seat: 0, connected: true,
  });
  const play = (bet: number) => {
    const board: Tile[] = [];
    if (choice && !player.bonus) {
      board.push(...opening);
      board[1] = 'wild';
      if (choice === 'buffet') board[3] = 'double';
      if (choice === 'ribs') board[1] = 'ribs';
      for (const i of [0, 2, 4, 5, 7]) board[i] = 'ribs';
    }
    const result = spin(bet, player.bonus, initial => board.shift() ?? symbol(Math.floor(Math.random() * 10000), initial));
    setPlayer({ ...player, serial: player.serial + 1, last: result, bonus: result.bonus, bank: player.bank + result.paid - (result.free ? 0 : bet) });
  };
  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <Machine player={player} play={play} tools={
        <select aria-label="Preview spin" value={choice} onChange={e => setChoice(e.currentTarget.value)}>
          <option value="">Random spin</option><option value="ribs">Ribs</option>
          <option value="frenzy">Feeding Frenzy</option><option value="buffet">Grand Buffet</option>
        </select>
      }/>
    </div>
  );
}
