import type { PlayerView, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { ChipStack } from './Chip.tsx';
import { Countdown } from './Countdown.tsx';
import { DealerHand, Hand, Message, NetBadge, seatState, showNet, staked, type TableProps } from './Table.tsx';

/**
 * The table on a phone. Your own hand is the largest thing on screen, sitting just above the
 * controls; the dealer is at the top and everyone else shares one row in between.
 */
export function CompactTable({ table, me, skew }: TableProps) {
  const mine = table.players.find((p) => p.id === me) ?? null;
  // Others in turn order, so the row reads in the order hands are played.
  const others = table.players.filter((p) => p.id !== me);
  const open = table.rules.seats - table.players.length;

  return (
    <div class="compact">
      <div class="c-dealer">
        <div class="c-shoe" aria-label={`${table.shoe.remaining} cards left in the shoe`}>
          <span id="shoe-mouth" class="c-shoe-mouth" />
          <span class="c-shoe-fill" style={{ '--fill': table.shoe.remaining / table.shoe.total }} />
          <span class="c-shoe-count">{table.shoe.remaining}</span>
        </div>
        <div class="c-dealer-hand">
          <DealerHand table={table} cw={70} spread={44} />
        </div>
      </div>

      <div class="c-print" aria-hidden="true">
        <svg viewBox="0 0 360 46">
          <path id="c-arc" d="M 30 8 Q 180 58 330 8" fill="none" />
          <text class="felt-print c-print-a">
            <textPath href="#c-arc" startOffset="50%" text-anchor="middle">
              Blackjack pays 3 to 2
            </textPath>
          </text>
        </svg>
        <span class="c-print-b">Dealer stands on all 17s. Insurance pays 2 to 1</span>
      </div>

      <div class="c-message">
        <Message table={table} skew={skew} />
      </div>

      {others.length > 0 ? (
        <ul class="c-others" aria-label="Other players">
          {others.map((p) => (
            <MiniSeat key={p.id} p={p} table={table} skew={skew} />
          ))}
        </ul>
      ) : (
        <p class="c-alone">
          {open} open {open === 1 ? 'seat' : 'seats'}. Share the code <strong>{table.code}</strong> to fill them.
        </p>
      )}

      {mine && <MySeat p={mine} table={table} skew={skew} />}
    </div>
  );
}

function MiniSeat({ p, table, skew }: { p: PlayerView; table: TableView; skew: number }) {
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const stake = staked(p);
  const state = seatState(p, table);
  const net = showNet(p, table) ? p.lastNet! : null;
  // Show just the hand being played, or the first, with a count when they've split.
  const handIndex = turn ? turn.hand : 0;
  const hand = p.hands[handIndex];

  return (
    <li class={`mini-seat${turn ? ' active' : ''}${p.connected ? '' : ' away'}`}>
      <div class="mini-cards">
        {hand && hand.cards.length > 0 ? (
          <Hand hand={hand} active={false} dim={false} cw={34} dx={12} dy={0} pill={false} />
        ) : (
          <span class="mini-empty" />
        )}
      </div>
      <div class="mini-line">
        {hand && hand.cards.length > 0 ? (
          <span class={`mini-total${hand.status === 'bust' ? ' bust' : ''}${hand.status === 'blackjack' ? ' bj' : ''}`}>
            {hand.status === 'blackjack' ? 'BJ' : hand.status === 'bust' ? 'Bust' : hand.total}
          </span>
        ) : null}
        {p.hands.length > 1 && <span class="mini-split">{`${handIndex + 1}/${p.hands.length}`}</span>}
        {stake > 0 && <span class="mini-bet">{money(stake)}</span>}
      </div>
      <span class="mini-name">{p.name}</span>
      <span class="mini-bank">{money(p.bankroll)}</span>
      {net !== null ? (
        <span class={`mini-net ${net > 0 ? 'up' : net < 0 ? 'down' : ''}`} key={`n${table.round}`}>
          {net === 0 ? 'Push' : money(net, { sign: true })}
        </span>
      ) : (
        state && <span class="mini-state">{state}</span>
      )}
      {turn && table.deadline && <Countdown deadline={table.deadline} skew={skew} bar />}
    </li>
  );
}

function MySeat({ p, table, skew }: { p: PlayerView; table: TableView; skew: number }) {
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const stake = staked(p);
  const n = p.hands.length;
  // Shrink cards as hands multiply so four split hands still fit across a phone.
  const cw = n > 2 ? 50 : n === 2 ? 70 : 88;
  const dx = n > 2 ? 13 : n === 2 ? 20 : 26;
  const state = turn ? 'Your move' : seatState(p, table);

  return (
    <section class={`c-me${turn ? ' active' : ''}`} aria-label="Your seat">
      {showNet(p, table) && <NetBadge net={p.lastNet!} key={`net-${table.round}`} />}
      <div class={`c-hands n${Math.min(n, 3)}`}>
        {n === 0 ? (
          <span class="c-hands-empty">{table.phase === 'betting' ? 'Your cards land here' : 'Sitting this round out'}</span>
        ) : (
          p.hands.map((h, i) => (
            <Hand key={h.id} hand={h} active={!!turn && turn.hand === i} dim={!!turn && turn.hand !== i} cw={cw} dx={dx} dy={6} />
          ))
        )}
      </div>
      <div class="c-me-row">
        <div class="c-ring">
          <ChipStack amount={stake} size={34} />
        </div>
        <div class="c-me-text">
          <span class="c-me-amount">{stake ? `${money(stake)} bet` : 'No bet'}</span>
          <span class="c-me-state">
            {state}
            {p.insurance ? `, insured for ${money(p.insurance)}` : ''}
          </span>
        </div>
      </div>
      {turn && table.deadline && <Countdown deadline={table.deadline} skew={skew} bar />}
    </section>
  );
}
