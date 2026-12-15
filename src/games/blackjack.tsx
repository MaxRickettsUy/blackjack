import type { BlackjackView, ClientMessage, PlayerView } from '../../shared/types.ts';
import { Dock } from '../components/Dock.tsx';
import { TopbarBank } from '../components/TopbarBank.tsx';
import { type BetTarget, Table } from '../components/Table.tsx';
import { useEffect, useState } from 'preact/hooks';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';
import { useTableSounds } from '../sound.ts';

/**
 * Blackjack's parts of the casino shell (src/main.tsx): the table and dock, the bankroll in the
 * top bar, and the menu's table stack setting (docs/casino-plan.md, 1.5).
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
export function BlackjackBank({ me, net }: { me: PlayerView; net?: number }) {
  return (
    <TopbarBank net={net}>
      <span class="topbar-label">{me.stackLimit !== null ? 'Stack' : 'Bankroll'}</span>
      <span class="topbar-value">{money(me.bankroll)}</span>
      {me.stackLimit !== null && <span class="topbar-bank-total">of {money(me.bank)}</span>}
    </TopbarBank>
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
