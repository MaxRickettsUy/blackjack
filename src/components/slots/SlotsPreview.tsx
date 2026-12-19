import { useState } from 'preact/hooks';
import { spin, symbol } from '../../../server/slots/spin.ts';
import { JACKPOT_CONTRIB_CENTS, JACKPOT_SEED, type JackpotView, type SlotPlayer, type Tile } from '../../../shared/slots.ts';
import { Machine } from './Machine.tsx';
import { opening } from './reels.ts';

/** Development only. Run the same resolver locally with optional scripted opening boards. */
export function SlotsPreview() {
  const [choice, setChoice] = useState(new URLSearchParams(location.search).get('show') ?? '');
  const [potCents, setPotCents] = useState(125_000);
  const [lastWinner, setLastWinner] = useState<JackpotView['last']>(null);
  const [player, setPlayer] = useState<SlotPlayer>({
    name: 'Chef', id: 'preview', bank: 500, bonus: null, serial: 0, last: null,
    npc: false, emoji: null, seat: 0, connected: true,
  });
  const play = (bet: number) => {
    const board: Tile[] = [];
    if (choice && choice !== 'jackpot' && !player.bonus) {
      board.push(...opening);
      board[1] = 'wild';
      if (choice === 'buffet') board[3] = 'double';
      if (choice === 'ribs') board[1] = 'ribs';
      for (const i of [0, 2, 4, 5, 7]) board[i] = 'ribs';
    }
    const result = spin(bet, player.bonus, initial => board.shift() ?? symbol(Math.floor(Math.random() * 10000), initial));
    if (!result.free) {
      const nextCents = potCents + bet * JACKPOT_CONTRIB_CENTS;
      if (choice === 'jackpot') {
        const won = Math.floor(nextCents / 100);
        result.jackpot = won;
        result.paid += won;
        result.total += won;
        setPotCents(JACKPOT_SEED * 100);
        setLastWinner({ name: player.name, amount: won, at: Date.now() });
      } else {
        setPotCents(nextCents);
      }
    }
    setPlayer({ ...player, serial: player.serial + 1, last: result, bonus: result.bonus, bank: player.bank + result.paid - (result.free ? 0 : bet) });
  };
  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <Machine player={player} jackpot={{ amount: Math.floor(potCents / 100), last: lastWinner }} play={play} tools={
        <select aria-label="Preview spin" value={choice} onChange={e => setChoice(e.currentTarget.value)}>
          <option value="">Random spin</option><option value="ribs">Ribs</option>
          <option value="frenzy">Feeding Frenzy</option><option value="buffet">Grand Buffet</option>
          <option value="jackpot">Jackpot</option>
        </select>
      }/>
    </div>
  );
}
