import { useEffect, useState } from 'preact/hooks';
import { BUYBACK_BELOW } from '../../shared/buyback.ts';
import type { SlotsView } from '../../shared/slots.ts';
import { BuybackButton } from '../components/Buyback.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../components/Emoji.tsx';
import { Machine } from '../components/slots/Machine.tsx';
import type { Connection } from '../net.ts';
import { money } from '../format.ts';

export function SlotsPlay({ table, conn }: { table: SlotsView; conn: Connection }) {
  const me = table.players.find(p => p.id === conn.playerId);
  const [watch, setWatch] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setPending(false), [me?.serial, conn.error, conn.status]);
  if (!me) return <p class="dock-note">You’ve left your seat.</p>;
  const player = table.players.find(p => p.id === watch) ?? me;
  const react = (emoji: string) => conn.send({ t: 'react', emoji });
  const play = (bet: number) => {
    if (pending || conn.status !== 'open') return;
    setPending(true);
    conn.send({ t: 'slots', bet, free: !!me.bonus, serial: me.serial });
  };
  return (
    <Machine key={player.id} player={player} jackpot={table.jackpot} play={player === me ? play : undefined}
      pending={pending || conn.status !== 'open'}
      tools={<><ChatButton onSay={react} /><ReactButton onReact={react} /></>}>
      {table.players.length > 1 && (
        <div class="sl-friends" aria-label="Choose a machine to watch">
          {table.players.map(p => (
            <button key={p.id} aria-pressed={player === p} onClick={() => setWatch(p.id)}>
              <NameIcon emoji={p.emoji} />{p === me ? 'My machine' : p.name}
              {!p.connected ? ' · Away' : p === player ? '' : p.bonus ? ' · ' + p.bonus.left + ' free' : p.last && p.last.total > p.last.bet ? ' · ' + money(p.last.total) : ''}
            </button>
          ))}
        </div>
      )}
      {player === me && me.bank < BUYBACK_BELOW && !me.bonus && <BuybackButton onClick={() => conn.send({ t: 'buyback' })} />}
      {table.players.map(p => <Reactions key={p.id} list={conn.reactions} playerId={p.id} label={p === me ? 'You' : p.name} />)}
    </Machine>
  );
}
