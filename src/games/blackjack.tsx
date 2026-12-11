import type { BlackjackView, ClientMessage, PlayerView } from '../../shared/types.ts';
import { moneyIn } from '../../shared/types.ts';
import { Dock } from '../components/Dock.tsx';
import { NameIcon } from '../components/Emoji.tsx';
import { type BetTarget, NpcTag, Table } from '../components/Table.tsx';
import { useEffect, useState } from 'preact/hooks';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';
import { useTableSounds } from '../sound.ts';

/**
 * Blackjack's parts of the casino shell (src/main.tsx): the table and dock, the bankroll in the
 * top bar, and the menu's table stack setting and bankrolls (docs/casino-plan.md, 1.5).
 */

/** The table and its dock, or a note while you wait for a seat or after you've left it. */
export function BlackjackPlay({ table, conn, onLeave }: { table: BlackjackView; conn: Connection; onLeave: () => void }) {
  useTableSounds(table, conn.playerId);
  const me = table.players.find((p) => p.id === conn.playerId);
  // Where the dock's chips go: your main bet, or the side bet circle you tapped. Back to the main
  // bet whenever betting closes or you're dealt in.
  const [target, setTarget] = useState<BetTarget>('main');
  const picking = table.phase === 'betting' && !!me && !me.ready;
  useEffect(() => {
    if (!picking) setTarget('main');
  }, [picking]);
  return (
    <>
      <Table
        table={table}
        me={conn.playerId}
        skew={conn.skew}
        send={conn.send}
        reactions={conn.reactions}
        betTarget={target}
        onBetTarget={setTarget}
      />
      {me ? (
        <Dock table={table} me={me} send={conn.send} skew={conn.skew} onLeave={onLeave} target={picking ? target : 'main'} />
      ) : (
        <section class="dock">
          <p class="dock-note">
            {table.waiting.some((w) => w.id === conn.playerId)
              ? "The table's full for this hand. You'll sit down as soon as it ends."
              : "You've left your seat."}
          </p>
        </section>
      )}
    </>
  );
}

/** Your bankroll in the top bar; with a table stack set, the stack and, smaller, the whole bankroll. */
export function BlackjackBank({ me }: { me: PlayerView }) {
  return (
    <span class="topbar-bank">
      <span class="topbar-label">{me.stackLimit !== null ? 'Stack' : 'Bankroll'}</span>
      <span class="topbar-value">{money(me.bankroll)}</span>
      {me.stackLimit !== null && <span class="topbar-bank-total">of {money(me.bank)}</span>}
    </span>
  );
}

/** The menu's table stack setting: bring only part of your bankroll to this table. */
export function BlackjackStackSetting({ table, me, send }: { table: BlackjackView; me: PlayerView; send: (m: ClientMessage) => void }) {
  return (
    <div class="stack-setting">
      <span>
        Table stack
        <span class="listed-note">
          {me.stackLimit === null
            ? 'Playing with your whole bankroll'
            : `Playing with ${money(me.stackLimit)} at a time; reload from your bankroll when it runs out`}
        </span>
      </span>
      <div class="stack-choices" role="radiogroup" aria-label="Table stack">
        {([null, 100, 250, 500, 1000] as const).map((limit) => (
          <button
            key={String(limit)}
            type="button"
            role="radio"
            aria-checked={me.stackLimit === limit}
            class={`stack-choice${me.stackLimit === limit ? ' on' : ''}`}
            disabled={me.hands.length > 0 || (limit !== null && limit < table.rules.minBet)}
            onClick={() => send({ t: 'stack', limit })}
          >
            {limit === null ? 'All' : money(limit)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Sparkline({ values, start }: { values: number[]; start: number }) {
  if (values.length < 2) return <svg class="spark" viewBox="0 0 100 28" aria-hidden="true" />;
  const lo = Math.min(start, ...values);
  const hi = Math.max(start, ...values);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 25 - ((v - lo) / span) * 22;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const last = values[values.length - 1];
  return (
    <svg class={`spark ${last >= start ? 'up' : 'down'}`} viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2="100" y1={y(start)} y2={y(start)} class="spark-base" />
      <path d={d} vector-effect="non-scaling-stroke" />
    </svg>
  );
}

function PlayerRow({ p, rank, mine, starting }: { p: PlayerView; rank: number; mine: boolean; starting: number }) {
  // Profit counts rebuys and buybacks as money put in.
  const invested = moneyIn(p.stats, starting);
  const profit = p.bank - invested;
  const winRate = p.stats.hands ? Math.round((p.stats.won / p.stats.hands) * 100) : null;
  return (
    <li class={`player-row${mine ? ' mine' : ''}${p.connected ? '' : ' away'}`}>
      <span class="pr-rank">{rank}</span>
      <div class="pr-main">
        <div class="pr-top">
          <span class="pr-name">
            <NameIcon emoji={p.emoji} />
            {p.name}
            {p.npc && <NpcTag />}
            {!p.connected && <span class="pr-away"> away</span>}
          </span>
          <span class="pr-bank">{money(p.bank)}</span>
        </div>
        <div class="pr-bottom">
          <Sparkline values={p.history} start={starting} />
          <span class={`pr-profit ${profit > 0 ? 'up' : profit < 0 ? 'down' : ''}`}>{money(profit, { sign: true })}</span>
        </div>
        <div class="pr-stats">
          {p.stats.hands} {p.stats.hands === 1 ? 'hand' : 'hands'}
          {winRate !== null && <>, {winRate}% won</>}
          {p.stats.blackjacks > 0 && <>, {p.stats.blackjacks} blackjack{p.stats.blackjacks > 1 ? 's' : ''}</>}
          {p.stats.rebuys > 0 && <>, {p.stats.rebuys} buyback{p.stats.rebuys > 1 ? 's' : ''}</>}
        </div>
      </div>
    </li>
  );
}

/** The menu's bankrolls: everyone at the table, ranked by whole bankroll (stacks are just what they brought). */
export function BlackjackBankrolls({ table, me }: { table: BlackjackView; me: string | null }) {
  const ranked = [...table.players].sort((a, b) => b.bank - a.bank);
  const open = table.rules.seats - table.players.length;
  return (
    <section class="panel">
      <h2 class="panel-title">Bankrolls</h2>
      <ol class="players">
        {ranked.map((p, i) => (
          <PlayerRow key={p.id} p={p} rank={i + 1} mine={p.id === me} starting={table.rules.startingBankroll} />
        ))}
      </ol>
      {open > 0 && (
        <p class="panel-empty">
          {open} open {open === 1 ? 'seat' : 'seats'}. Send the invite link to fill them.
        </p>
      )}
    </section>
  );
}
