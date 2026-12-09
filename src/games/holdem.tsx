import type { HoldemPlayerView, HoldemView } from '../../shared/holdem.ts';
import { HoldemDock } from '../components/holdem/HoldemDock.tsx';
import { HoldemTable } from '../components/holdem/HoldemTable.tsx';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';

/**
 * Texas Hold'em's parts of the casino shell (src/main.tsx): the table drawn as in the /holdem
 * preview, its dock, and your chips in the top bar. No Hold'em table can be opened until the
 * poker engine exists (docs/casino-plan.md, part 2); this is ready for it.
 */

/** The table and its dock, or a note while you wait for a seat or after you've left it. */
export function HoldemPlay({ table, conn }: { table: HoldemView; conn: Connection }) {
  const me = table.players.find((p) => p.id === conn.playerId);
  return (
    <>
      <HoldemTable view={table} me={conn.playerId} skew={conn.skew} />
      {me ? (
        <HoldemDock view={table} me={me.id} skew={conn.skew} onAct={(action) => conn.send({ t: 'poker', action })} />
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

/** Your chips at this table in the top bar. */
export function HoldemBank({ me }: { me: HoldemPlayerView }) {
  return (
    <span class="topbar-bank">
      <span class="topbar-label">Chips</span>
      <span class="topbar-value">{money(me.stack + me.bet)}</span>
    </span>
  );
}
