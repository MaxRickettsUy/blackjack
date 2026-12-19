import { useEffect, useState } from 'preact/hooks';
import { BUYBACK_BELOW } from '../../shared/buyback.ts';
import type { SlotPlayer, SlotsView } from '../../shared/slots.ts';
import { BuybackButton } from '../components/Buyback.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../components/Emoji.tsx';
import { TopbarBank } from '../components/TopbarBank.tsx';
import { Machine } from '../components/slots/Machine.tsx';
import type { Connection } from '../net.ts';
import { money } from '../format.ts';

export function SlotsPlay({ table, conn, onSpinning }: { table: SlotsView; conn: Connection; onSpinning?: (spinning: boolean) => void }) {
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
      showRules={false}
      onSpinning={player === me ? onSpinning : undefined}
      pending={pending || conn.status !== 'open'}
      corners={[<ChatButton key="chat" onSay={react} />, <ReactButton key="react" onReact={react} />]}>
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

/** Your bankroll in the top bar; holds the pre-payout balance while your reels are still spinning. */
export function SlotsBank({ me, net, spinning }: { me: SlotPlayer; net?: number; spinning?: boolean }) {
  const hidden = spinning && me.last ? me.last.paid : 0;
  return (
    <TopbarBank net={net === undefined ? undefined : net - hidden}>
      <span class="topbar-label">Bankroll</span>
      <span class="topbar-value">{money(me.bank - hidden)}</span>
    </TopbarBank>
  );
}
