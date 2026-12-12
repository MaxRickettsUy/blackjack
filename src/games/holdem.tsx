import { useEffect, useRef } from 'preact/hooks';
import { DEAL_STEP, type HoldemPlayerView, type HoldemView, stakesLabel } from '../../shared/holdem.ts';
import { NameIcon } from '../components/Emoji.tsx';
import { HoldemDock, type PokerChoice, useRaiseTo } from '../components/holdem/HoldemDock.tsx';
import { HoldemTable, boardFlipAfter } from '../components/holdem/HoldemTable.tsx';
import { NpcTag } from '../components/Table.tsx';
import { money } from '../format.ts';
import type { Connection } from '../net.ts';
import { playChip, playDeal, playFlip, playPayout } from '../sound.ts';

/**
 * Texas Hold'em's parts of the casino shell (src/main.tsx): the table and its dock with their
 * sounds, your chips in the top bar, and the menu's chips, top-up and sit-out controls and the
 * players at the table.
 */

type SeatMove = 'top-up' | 'sit-out' | 'sit-in';

/** Playing a hand: you have cards and the hand isn't over. */
const inHand = (table: HoldemView, me: HoldemPlayerView) => me.cards.length > 0 && table.street !== 'waiting' && table.street !== 'showdown';

/** Sounds for what happens at the table: cards dealt, the board turning over, chips going in, and your win. */
function useHoldemSounds(table: HoldemView, me: string | null) {
  const prev = useRef<{ hand: number; hole: number; board: number; bets: number; won: boolean } | null>(null);
  useEffect(() => {
    const mine = table.players.find((p) => p.id === me);
    const now = {
      hand: table.hand,
      hole: table.players.reduce((s, p) => s + p.cards.length, 0),
      board: table.board.length,
      bets: table.players.reduce((s, p) => s + p.bet, 0),
      won: !!mine?.won,
    };
    const was = prev.current;
    prev.current = now;
    // Nothing for the first view you see: that's what was already on the table.
    if (!was) return;
    const same = now.hand === was.hand;
    // A swish for each card as it leaves the deck, at the deal's pace (shared/holdem.ts).
    const dealt = now.hole - (same ? was.hole : 0);
    if (dealt > 0 && now.board === (same ? was.board : 0)) for (let i = 0; i < dealt; i++) playDeal((i * DEAL_STEP) / 1000);
    const turned = now.board - (same ? was.board : 0);
    if (turned > 0) {
      // A swish for each of the street's cards as it leaves the deck, face down, then they turn over
      // (HoldemTable's useTurnedOver). The burn card slides onto its pile quietly: a swish of its
      // own made the river sound like three cards.
      for (let i = 1; i <= turned; i++) playDeal((i * DEAL_STEP) / 1000);
      setTimeout(playFlip, boardFlipAfter(now.board, turned));
    }
    if (same && now.bets > was.bets) playChip();
    if (now.won && !(same && was.won)) playPayout(false);
  }, [table]);
}

/** The table and its dock, or a note while you wait for a seat or after you've left it. */
export function HoldemPlay({ table, conn }: { table: HoldemView; conn: Connection }) {
  useHoldemSounds(table, conn.playerId);
  const me = table.players.find((p) => p.id === conn.playerId);
  // The bet or raise amount: set in the dock, sent by the raise button in the dock or your seat.
  const raise = useRaiseTo(table, conn.playerId);
  const act = (action: PokerChoice) => conn.send({ t: 'poker', action });
  return (
    <>
      <HoldemTable
        view={table}
        me={conn.playerId}
        skew={conn.skew}
        reactions={conn.reactions}
        onReact={(emoji) => conn.send({ t: 'react', emoji })}
        onAct={act}
        raise={raise}
      />
      {me ? (
        <HoldemDock
          view={table}
          me={me.id}
          skew={conn.skew}
          onAct={act}
          raise={raise}
          onSeat={(d: SeatMove) => conn.send({ t: 'holdem', do: d })}
          onBuyback={() => conn.send({ t: 'buyback' })}
          onLeave={() => conn.leave('/poker')}
        />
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

/**
 * Your chips at this table in the top bar, and smaller, everything you have: "Chips $200 of
 * $1,000". Shown on wide screens too, where blackjack's bankroll is on the seat instead.
 */
export function HoldemBank({ me }: { me: HoldemPlayerView }) {
  return (
    <span class="topbar-bank wide-too" title="Chips at this table, of everything you have">
      <span class="topbar-label">Chips</span>
      <span class="topbar-value">{money(me.stack + me.bet)}</span>
      {me.bank !== null && <span class="topbar-bank-total">of {money(me.bank)}</span>}
    </span>
  );
}

/** The menu: your chips here, topping back up to the most you can bring, and sitting out. */
export function HoldemSeatSettings({ table, me, send }: { table: HoldemView; me: HoldemPlayerView; send: Connection['send'] }) {
  const busy = inHand(table, me);
  const chips = me.stack + me.bet;
  const full = chips >= table.buyIn.max;
  return (
    <>
      <div class="stack-setting">
        <span>
          Your chips · {money(chips)}
          {me.bank !== null && ` of ${money(me.bank)}`}
          <span class="listed-note">
            Blinds {stakesLabel(table.blinds)}. Bring up to {money(table.buyIn.max)} from your bankroll; it goes back when you leave.
          </span>
        </span>
        <div class="stack-choices">
          <button type="button" class="stack-choice" disabled={busy || full} onClick={() => send({ t: 'holdem', do: 'top-up' })}>
            {full ? 'Full stack' : `Top up to ${money(table.buyIn.max)}`}
          </button>
        </div>
      </div>
      <label class="listed">
        <span>
          Sit out
          <span class="listed-note">{me.sittingOut ? "You're dealt out until you come back" : 'Take a break: hands are dealt around you'}</span>
        </span>
        <input type="checkbox" role="switch" checked={me.sittingOut} onChange={(e) => send({ t: 'holdem', do: e.currentTarget.checked ? 'sit-out' : 'sit-in' })} />
      </label>
    </>
  );
}

/** The menu: everyone at the table and their chips, most first. */
export function HoldemPlayers({ table, me }: { table: HoldemView; me: string | null }) {
  const ranked = [...table.players].sort((a, b) => b.stack + b.bet - (a.stack + a.bet));
  const open = table.seats - table.players.length;
  return (
    <section class="panel">
      <h2 class="panel-title">Chips</h2>
      <ol class="players">
        {ranked.map((p, i) => (
          <li key={p.id} class={`player-row${p.id === me ? ' mine' : ''}${p.connected ? '' : ' away'}`}>
            <span class="pr-rank">{i + 1}</span>
            <div class="pr-main">
              <div class="pr-top">
                <span class="pr-name">
                  <NameIcon emoji={p.emoji} />
                  {p.name}
                  {p.npc && <NpcTag />}
                  {p.sittingOut && <span class="pr-away"> sitting out</span>}
                  {!p.connected && <span class="pr-away"> away</span>}
                </span>
                <span class="pr-bank">{money(p.stack + p.bet)}</span>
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
    </section>
  );
}
