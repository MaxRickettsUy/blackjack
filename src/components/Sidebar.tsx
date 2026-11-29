import { useState } from 'preact/hooks';
import type { PlayerView, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';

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
  // Profit counts rebuys as money put in.
  const invested = starting * (1 + p.stats.rebuys);
  const profit = p.bankroll - invested;
  const winRate = p.stats.hands ? Math.round((p.stats.won / p.stats.hands) * 100) : null;
  return (
    <li class={`player-row${mine ? ' mine' : ''}${p.connected ? '' : ' away'}`}>
      <span class="pr-rank">{rank}</span>
      <div class="pr-main">
        <div class="pr-top">
          <span class="pr-name">
            {p.name}
            {!p.connected && <span class="pr-away"> away</span>}
          </span>
          <span class="pr-bank">{money(p.bankroll)}</span>
        </div>
        <div class="pr-bottom">
          <Sparkline values={p.history} start={starting} />
          <span class={`pr-profit ${profit > 0 ? 'up' : profit < 0 ? 'down' : ''}`}>{money(profit, { sign: true })}</span>
        </div>
        <div class="pr-stats">
          {p.stats.hands} {p.stats.hands === 1 ? 'hand' : 'hands'}
          {winRate !== null && <>, {winRate}% won</>}
          {p.stats.blackjacks > 0 && <>, {p.stats.blackjacks} blackjack{p.stats.blackjacks > 1 ? 's' : ''}</>}
          {p.stats.rebuys > 0 && <>, {p.stats.rebuys} rebuy{p.stats.rebuys > 1 ? 's' : ''}</>}
        </div>
      </div>
    </li>
  );
}

export function Sidebar({
  table,
  me,
  onLeave,
  open,
  onClose,
}: {
  table: TableView;
  me: string | null;
  onLeave: () => void;
  open: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const ranked = [...table.players].sort((a, b) => b.bankroll - a.bankroll);
  const invite = `${location.origin}/t/${table.code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this link to invite friends', invite);
    }
  };

  return (
    <aside class={`sidebar${open ? ' open' : ''}`} aria-label="Table details">
      <div class="sheet-head">
        <span class="sheet-grip" aria-hidden="true" />
        <button class="btn ghost small sheet-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div class="invite">
        <div>
          <span class="invite-label">Table code</span>
          <span class="invite-code">{table.code}</span>
        </div>
        <button class="btn ghost small" onClick={copy}>
          {copied ? 'Link copied' : 'Copy invite link'}
        </button>
      </div>

      <section class="panel">
        <h2 class="panel-title">Bankrolls</h2>
        <ol class="players">
          {ranked.map((p, i) => (
            <PlayerRow key={p.id} p={p} rank={i + 1} mine={p.id === me} starting={table.rules.startingBankroll} />
          ))}
        </ol>
        {table.players.length < table.rules.seats && (
          <p class="panel-empty">
            {table.rules.seats - table.players.length} open {table.rules.seats - table.players.length === 1 ? 'seat' : 'seats'}. Send the invite link to fill them.
          </p>
        )}
      </section>

      <section class="panel log-panel">
        <h2 class="panel-title">At the table</h2>
        <ol class="log" aria-live="polite">
          {[...table.log].reverse().map((e) => (
            <li key={e.id} class={`log-${e.tone}`}>
              {e.text}
            </li>
          ))}
          {table.log.length === 0 && <li class="log-info">Nothing yet. Place a bet to start the first round.</li>}
        </ol>
      </section>

      <p class="rules-note">
        {table.rules.decks} decks, dealer stands on all 17s, blackjack pays 3 to 2. Double on any two cards and after splitting,
        split up to four hands, late surrender. Bets from {money(table.rules.minBet)} to {money(table.rules.maxBet)}.
      </p>

      <button class="btn ghost small leave" onClick={onLeave}>
        Leave table
      </button>
    </aside>
  );
}
