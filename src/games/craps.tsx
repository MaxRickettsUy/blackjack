import { useEffect, useState } from 'preact/hooks';
import { type Bets, type CrapsPlayerView, type CrapsView, betTotal, betsProblem } from '../../shared/craps.ts';
import { CrapsDock, type Placing } from '../components/craps/CrapsDock.tsx';
import { CrapsTable } from '../components/craps/CrapsTable.tsx';
import { apply, diff, sameBets, tapChanges } from '../components/craps/tap.ts';
import { NameIcon } from '../components/Emoji.tsx';
import { NpcTag } from '../components/Table.tsx';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';
import { useDiceOnFelt } from '../settings.ts';
import { playBetChange, playChip, useCrapsSounds } from '../sound.ts';

/**
 * Craps' parts of the casino shell (src/main.tsx): the table and its dock, your bankroll in the
 * top bar, the menu's Shoot switch and list of players.
 */

/**
 * Your chips as you place them. Each change goes to the server as it's made and shows at once,
 * rather than waiting for the server's view to come back; once the view agrees, it takes over
 * again. A refused change, or the dice going out, drops what was pending. Undo steps back through
 * the changes since the last throw.
 */
function useMyBets(view: CrapsView, me: CrapsPlayerView | undefined, conn: Connection) {
  const [draft, setDraft] = useState<Bets | null>(null);
  const [history, setHistory] = useState<Bets[]>([]);
  const server = me?.bets ?? {};
  useEffect(() => {
    if (view.phase === 'throwing') {
      setDraft(null);
      setHistory([]);
    } else if (draft && sameBets(draft, server)) setDraft(null);
  }, [view]);
  useEffect(() => {
    if (conn.error) setDraft(null);
  }, [conn.error]);

  const shown = draft ?? server;
  const send = (changes: Bets) => conn.send({ t: 'craps', move: { kind: 'bets', bets: changes } });
  const change = (changes: Bets) => {
    if (!me || view.phase === 'throwing') return;
    const next = apply(shown, changes);
    if (sameBets(next, shown)) return;
    // A change the server will refuse isn't shown: it's sent as it is, and the server's answer
    // says why, in the usual toast. (What's in the bankroll already leaves out what's on the felt.)
    if (betsProblem(shown, { ...shown, ...changes }, view.point, me.bank + betTotal(server) - betTotal(shown))) return send(changes);
    playBetChange(shown, next);
    setHistory((h) => [...h.slice(-50), shown]);
    setDraft(next);
    send(changes);
  };
  const undo = history.length
    ? () => {
        const prev = history[history.length - 1];
        playBetChange(shown, prev);
        setHistory(history.slice(0, -1));
        setDraft(prev);
        send(diff(shown, prev));
      }
    : null;
  return { shown, change, undo };
}

/** The table and its dock, or a note while you wait for a seat or after you've left it. */
/**
 * Whether you can throw now: you have the dice (or nobody does and you shoot), Roll has woken, and
 * on a come-out you've bet the line. Ticks over as Roll wakes.
 */
function useCanThrow(view: CrapsView, me: CrapsPlayerView | undefined, bets: Bets, skew: number) {
  const [, tick] = useState(0);
  const now = Date.now() + skew;
  useEffect(() => {
    if (view.rollFrom === null || view.rollFrom <= now) return;
    const t = setTimeout(() => tick((n) => n + 1), view.rollFrom - now + 20);
    return () => clearTimeout(t);
  }, [view.rollFrom]);
  if (!me || view.phase !== 'betting') return false;
  const holder = view.players.find((p) => p.id === view.shooter);
  if (holder ? holder.id !== me.id : !me.shoots) return false;
  if (view.rollFrom !== null && now < view.rollFrom) return false;
  return view.point !== null || (bets.pass ?? 0) > 0 || (bets.dont ?? 0) > 0;
}

export function CrapsPlay({ table, conn }: { table: CrapsView; conn: Connection }) {
  useCrapsSounds(table, conn.playerId);
  const me = table.players.find((p) => p.id === conn.playerId);
  const [placing, setPlacing] = useState<Placing>(5);
  const { shown, change, undo } = useMyBets(table, me, conn);
  const canBet = !!me && table.phase !== 'throwing';
  const canThrow = useCanThrow(table, me, shown, conn.skew);
  const [diceOnFelt] = useDiceOnFelt();
  const roll = () => conn.send({ t: 'craps', move: { kind: 'roll' } });
  // Space throws on a computer, unless you're typing somewhere.
  useEffect(() => {
    if (!canThrow) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || (e.target as HTMLElement).closest('input, textarea, select, button')) return;
      e.preventDefault();
      roll();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [canThrow]);

  const place = (target: string) => {
    if (!canBet) return;
    const c = tapChanges(shown, target, placing, table.point);
    if (c) change(c);
  };

  return (
    <>
      <CrapsTable
        view={table}
        me={conn.playerId}
        mine={me ? shown : null}
        onPlace={place}
        canBet={canBet}
        reactions={conn.reactions}
        onReact={me ? (emoji) => conn.send({ t: 'react', emoji }) : undefined}
        onThrow={canThrow ? roll : undefined}
        diceOnFelt={diceOnFelt}
      />
      {me ? (
        <CrapsDock
          view={table}
          // The bankroll as it will be once what you've placed reaches the server.
          me={{ ...me, bank: me.bank + betTotal(me.bets) - betTotal(shown) }}
          skew={conn.skew}
          bets={shown}
          placing={placing}
          onPlacing={(p) => {
            if (p !== placing) playChip();
            setPlacing(p);
          }}
          onChange={change}
          onUndo={undo}
          onMove={(move) => conn.send({ t: 'craps', move })}
          onBuyback={() => conn.send({ t: 'buyback' })}
        />
      ) : (
        <section class="dock cp-dock">
          <p class="dock-note">
            {table.waiting.some((w) => w.id === conn.playerId) ? "The table's full. You'll sit down as soon as a seat frees." : "You've left your seat."}
          </p>
        </section>
      )}
    </>
  );
}

/** Your bankroll in the top bar, and what you have on the felt beside it. */
export function CrapsBank({ me }: { me: CrapsPlayerView }) {
  const felt = betTotal(me.bets);
  return (
    <span class="topbar-bank wide-too">
      <span class="topbar-label">Bankroll</span>
      <span class="topbar-value">
        {money(me.bank)}
        {felt > 0 && <span class="topbar-felt"> + {money(felt)} down</span>}
      </span>
    </span>
  );
}

/** The menu: whether the dice stop at you when they come round, and where they're thrown. */
export function CrapsSeatSettings({ me, send }: { me: CrapsPlayerView; send: Connection['send'] }) {
  const [diceOnFelt, setDiceOnFelt] = useDiceOnFelt();
  return (
    <>
      <label class="listed">
        <span>
          Shoot
          <span class="listed-note">{me.shoots ? 'You take the dice when they come round' : 'The dice pass you by'}</span>
        </span>
        <input type="checkbox" role="switch" checked={me.shoots} onChange={(e) => send({ t: 'craps', move: { kind: 'shoot', on: e.currentTarget.checked } })} />
      </label>
      <label class="listed">
        <span>
          Dice across the felt
          <span class="listed-note">{diceOnFelt ? 'The dice are thrown across the table and land on the layout' : 'The dice land in their own tray above the table'}</span>
        </span>
        <input type="checkbox" role="switch" checked={diceOnFelt} onChange={(e) => setDiceOnFelt(e.currentTarget.checked)} />
      </label>
    </>
  );
}

/** The menu: everyone at the table, with their chip colour, bankroll and what's on the felt, most first. */
export function CrapsPlayers({ table, me }: { table: CrapsView; me: string | null }) {
  const worth = (p: CrapsPlayerView) => p.bank + betTotal(p.bets);
  const ranked = [...table.players].sort((a, b) => worth(b) - worth(a));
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
                  {p.id === table.shooter && <span class="pr-away"> shooting</span>}
                  {!p.connected && <span class="pr-away"> away</span>}
                </span>
                <span class="pr-bank">{money(worth(p))}</span>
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
      {table.longest && (
        <p class="panel-empty">
          Longest hand here: {table.longest.throws} throws, by {table.longest.name}.
        </p>
      )}
    </section>
  );
}
