import { useEffect, useState } from 'preact/hooks';
import { type Bets, type RoulettePlayerView, type RouletteView, betTotal, betsProblem } from '../../shared/roulette.ts';
import { NameIcon } from '../components/Emoji.tsx';
import { RouletteDock, type Placing } from '../components/roulette/RouletteDock.tsx';
import { RouletteTable } from '../components/roulette/RouletteTable.tsx';
import { NpcTag } from '../components/Table.tsx';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';
import { playBetChange, playChip, useRouletteSounds } from '../sound.ts';

/**
 * Roulette's parts of the casino shell (src/main.tsx): the table and its dock, your bankroll in
 * the top bar, and the menu's list of players.
 */

const sameBets = (a: Bets, b: Bets) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

/**
 * Your chips as you place them. Each change goes to the server whole, and shows at once rather
 * than waiting for the server's view to come back; once the view agrees, it takes over again. A
 * refused change, or the wheel starting, drops what was pending. Undo steps back through this
 * spin's changes.
 */
function useMyBets(view: RouletteView, me: RoulettePlayerView | undefined, conn: Connection) {
  const [draft, setDraft] = useState<Bets | null>(null);
  const [history, setHistory] = useState<Bets[]>([]);
  const server = me?.bets ?? {};
  useEffect(() => {
    if (view.phase !== 'betting') {
      setDraft(null);
      setHistory([]);
    } else if (draft && sameBets(draft, server)) setDraft(null);
  }, [view]);
  useEffect(() => {
    if (conn.error) setDraft(null);
  }, [conn.error]);

  const shown = draft ?? server;
  const change = (next: Bets) => {
    if (!me || view.phase !== 'betting' || sameBets(next, shown)) return;
    // A change the server will refuse isn't shown: it's sent as it is, and the server's answer
    // says why, in the usual toast.
    if (betsProblem(next, me.bank)) return conn.send({ t: 'roulette', move: { kind: 'bets', bets: next } });
    playBetChange(shown, next);
    setHistory((h) => [...h.slice(-50), shown]);
    setDraft(next);
    conn.send({ t: 'roulette', move: { kind: 'bets', bets: next } });
  };
  const undo = history.length
    ? () => {
        const prev = history[history.length - 1];
        playBetChange(shown, prev);
        setHistory(history.slice(0, -1));
        setDraft(prev);
        conn.send({ t: 'roulette', move: { kind: 'bets', bets: prev } });
      }
    : null;
  return { shown, change, undo };
}

/** The table and its dock, or a note while you wait for a seat or after you've left it. */
export function RoulettePlay({ table, conn }: { table: RouletteView; conn: Connection }) {
  useRouletteSounds(table, conn.playerId);
  const me = table.players.find((p) => p.id === conn.playerId);
  const [placing, setPlacing] = useState<Placing>(5);
  const { shown, change, undo } = useMyBets(table, me, conn);
  const canBet = !!me && table.phase === 'betting' && !me.ready;

  const place = (spot: string) => {
    if (!canBet) return;
    if (placing === 'eraser') {
      if (!shown[spot]) return;
      const { [spot]: _, ...rest } = shown;
      change(rest);
    } else change({ ...shown, [spot]: (shown[spot] ?? 0) + placing });
  };

  return (
    <>
      <RouletteTable
        view={table}
        me={conn.playerId}
        mine={me ? shown : null}
        onPlace={place}
        canBet={canBet}
        reactions={conn.reactions}
        onReact={me ? (emoji) => conn.send({ t: 'react', emoji }) : undefined}
      />
      {me ? (
        <RouletteDock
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
          onMove={(move) => conn.send({ t: 'roulette', move })}
          onBuyback={() => conn.send({ t: 'buyback' })}
        />
      ) : (
        <section class="dock rl-dock">
          <p class="dock-note">
            {table.waiting.some((w) => w.id === conn.playerId)
              ? "The table's full for this spin. You'll sit down as soon as it lands."
              : "You've left your seat."}
          </p>
        </section>
      )}
    </>
  );
}

/** Your bankroll in the top bar: what's on the layout is still in it until the wheel starts. */
export function RouletteBank({ me }: { me: RoulettePlayerView }) {
  return (
    <span class="topbar-bank wide-too">
      <span class="topbar-label">Bankroll</span>
      <span class="topbar-value">{money(me.bank)}</span>
    </span>
  );
}

/** The menu: everyone at the table, with their chip colour and bankroll, most first. */
export function RoulettePlayers({ table, me }: { table: RouletteView; me: string | null }) {
  const ranked = [...table.players].sort((a, b) => b.bank - a.bank);
  const open = table.seats - table.players.length;
  return (
    <section class="panel">
      <h2 class="panel-title">Players</h2>
      <ol class="players">
        {ranked.map((p, i) => (
          <li key={p.id} class={`player-row${p.id === me ? ' mine' : ''}${p.connected ? '' : ' away'}`}>
            <span class="pr-rank">{i + 1}</span>
            <div class="pr-main">
              <div class="pr-top">
                <span class="pr-name">
                  <span class="rl-swatch" data-seat={p.seat} title="Their chip colour" />
                  <NameIcon emoji={p.emoji} />
                  {p.name}
                  {p.npc && <NpcTag />}
                  {!p.connected && <span class="pr-away"> away</span>}
                </span>
                <span class="pr-bank">{money(p.bank)}</span>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {open > 0 && (
        <p class="panel-empty">
          {open} open {open === 1 ? 'seat' : 'seats'}. Send the invite link to fill them.
        </p>
      )}
      {betTotal(ranked.find((p) => p.id === me)?.bets ?? {}) > 0 && table.phase !== 'betting' && (
        <p class="panel-empty">Your bets are on the wheel until the ball lands.</p>
      )}
    </section>
  );
}
