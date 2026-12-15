import { useEffect, useState } from 'preact/hooks';
import { type BetId, type Bets, type ShovelPlayerView, type ShoveltossView, addChip, betsProblem } from '../../shared/shoveltoss.ts';
import { ShoveltossDock, type Placing } from '../components/shoveltoss/ShoveltossDock.tsx';
import { ShoveltossTable } from '../components/shoveltoss/ShoveltossTable.tsx';
import { TopbarBank } from '../components/TopbarBank.tsx';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';
import { playBetChange, playChip, useShoveltossSounds } from '../sound.ts';

/**
 * Shoveltoss's parts of the casino shell (src/main.tsx): the table and its dock, and your
 * bankroll in the top bar.
 */

const same = (a: Bets, b: Bets) => {
  const ka = Object.keys(a) as BetId[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

/**
 * Your chips as you place them, as at roulette. Each change goes to the server whole and shows
 * at once; once the server's view agrees, it takes over again. A refused change, or the shovel
 * going up, drops what was pending. Undo steps back through this toss's changes.
 */
function useMyBets(view: ShoveltossView, me: ShovelPlayerView | undefined, conn: Connection) {
  const [draft, setDraft] = useState<Bets | null>(null);
  const [history, setHistory] = useState<Bets[]>([]);
  const server = me?.bets ?? {};
  useEffect(() => {
    if (view.phase !== 'betting') {
      setDraft(null);
      setHistory([]);
    } else if (draft && same(draft, server)) setDraft(null);
  }, [view]);
  useEffect(() => {
    if (conn.error) setDraft(null);
  }, [conn.error]);

  const shown = draft ?? server;
  const send = (bets: Bets) => conn.send({ t: 'shoveltoss', move: { kind: 'bets', bets } });
  const change = (next: Bets) => {
    if (!me || view.phase !== 'betting' || same(next, shown)) return;
    // A change the server will refuse isn't shown: it's sent as it is, and the server's answer
    // says why, in the usual toast.
    if (betsProblem(next, me.bank)) return send(next);
    playBetChange(shown as Record<string, number>, next as Record<string, number>);
    setHistory((h) => [...h.slice(-50), shown]);
    setDraft(next);
    send(next);
  };
  const undo = history.length
    ? () => {
        const prev = history[history.length - 1];
        playBetChange(shown as Record<string, number>, prev as Record<string, number>);
        setHistory(history.slice(0, -1));
        setDraft(prev);
        send(prev);
      }
    : null;
  return { shown, change, undo };
}

/** The table and its dock, or a note while you wait for a seat or after you've left it. */
export function ShoveltossPlay({ table, conn, onLeave }: { table: ShoveltossView; conn: Connection; onLeave: () => void }) {
  useShoveltossSounds(table, conn.playerId);
  const me = table.players.find((p) => p.id === conn.playerId);
  const [placing, setPlacing] = useState<Placing>(25);
  const { shown, change, undo } = useMyBets(table, me, conn);
  const canBet = !!me && table.phase === 'betting' && !me.ready;

  const place = (bet: BetId) => {
    if (!canBet) return;
    if (placing === 'eraser') {
      if (!shown[bet]) return;
      const { [bet]: _, ...rest } = shown;
      change(rest);
    } else change(addChip(shown, bet, placing));
  };

  return (
    <>
      <ShoveltossTable
        view={table}
        me={conn.playerId}
        mine={me ? shown : null}
        onPlace={place}
        canBet={canBet}
        reactions={conn.reactions}
        onReact={me ? (emoji) => conn.send({ t: 'react', emoji }) : undefined}
      />
      {me ? (
        <ShoveltossDock
          view={table}
          me={me}
          skew={conn.skew}
          bets={table.phase === 'betting' ? shown : me.bets}
          placing={placing}
          onPlacing={(p) => {
            if (p !== placing) playChip();
            setPlacing(p);
          }}
          onBets={change}
          onUndo={undo}
          onMove={(move) => conn.send({ t: 'shoveltoss', move })}
          onBuyback={() => conn.send({ t: 'buyback' })}
          onLeave={onLeave}
        />
      ) : (
        <section class="dock rl-dock">
          <p class="dock-note">
            {table.waiting.some((w) => w.id === conn.playerId) ? "The table's full for this toss. You'll sit down as soon as it lands." : "You've left your seat."}
          </p>
        </section>
      )}
    </>
  );
}

/** Your bankroll in the top bar: what's on the layout is still in it until the shovel goes up. */
export function ShoveltossBank({ me, net }: { me: ShovelPlayerView; net?: number }) {
  return (
    <TopbarBank net={net}>
      <span class="topbar-label">Bankroll</span>
      <span class="topbar-value">{money(me.bank)}</span>
    </TopbarBank>
  );
}
