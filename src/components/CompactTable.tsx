import type { PlayerView, BlackjackView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { BankStacks, ChipStack } from './Chip.tsx';
import { feltPrint } from '../../shared/themes.ts';
import { useShowTotals } from '../settings.ts';
import { playChipRiffle } from '../sound.ts';
import { Countdown } from './Countdown.tsx';
import { ActionButtons, HintButton } from './Dock.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from './Emoji.tsx';
import type { Reaction } from '../net.ts';
import { SIDE_BETS } from '../../shared/sidebets.ts';
import { type BetTarget, DealerHand, Hand, Message, NetBadge, NpcTag, SeatHint, SideCircle, circleStake, seatState, showNet, staked, type TableProps, RecentResults, wonRound } from './Table.tsx';

/**
 * The table on a phone, sized to fit one screen without scrolling. Your own hand is the largest
 * thing on it, just above the controls; the dealer is at the top and everyone else shares one row.
 */
export function CompactTable({ table, me, skew, send, reactions, betTarget, onBetTarget }: TableProps) {
  const mine = table.players.find((p) => p.id === me) ?? null;
  const others = table.players.filter((p) => p.id !== me);
  const open = table.rules.seats - table.players.length;
  // The felt line shows what the table is waiting for, and the printed payout the rest of the time.
  const hasMessage = table.phase === 'betting' || table.phase === 'insurance' || table.phase === 'settling';
  const print = feltPrint(table.theme);

  return (
    <div class="compact">
      <div class="c-dealer">
        <div class="c-shoe" aria-label={`${table.shoe.remaining} cards left in the shoe`}>
          <span id="shoe-mouth" class="c-shoe-mouth" />
          <span class="c-shoe-fill" style={{ '--fill': table.shoe.remaining / table.shoe.total }} />
        </div>
        <div class="c-dealer-hand">
          <DealerHand table={table} cw={60} spread={38} />
        </div>
      </div>

      <div class="c-message">{hasMessage ? <Message table={table} skew={skew} /> : <span class={`c-print${print.mono ? ' mono' : ''}`}>{print.lines[0]}</span>}</div>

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

      {/* Other players' reactions rise over the middle of the table, labelled with who sent them;
          their seats are too small (and scroll sideways) to float from. */}
      <div class="c-reaction-layer">
        {others.map((p) => (
          <Reactions key={p.id} list={reactions} playerId={p.id} label={p.name} />
        ))}
      </div>

      {mine && <MySeat p={mine} table={table} skew={skew} send={send} reactions={reactions} target={betTarget} onTarget={onBetTarget} />}
    </div>
  );
}

function MiniSeat({ p, table, skew }: { p: PlayerView; table: BlackjackView; skew: number }) {
  const [showTotals] = useShowTotals();
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const stake = staked(p);
  const net = showNet(p, table) ? p.lastNet! : null;
  // Show the hand being played, or the first, with a count when they've split.
  const handIndex = turn ? turn.hand : 0;
  const hand = p.hands[handIndex];
  const cards = hand && hand.cards.length > 0;

  let detail: preact.ComponentChildren;
  if (net !== null) {
    detail = (
      <span class={`mini-net ${net > 0 ? 'up' : net < 0 ? 'down' : ''}`} key={`n${table.round}`}>
        {net === 0 ? 'Push' : money(net, { sign: true })}
      </span>
    );
  } else if (cards) {
    detail = (
      <>
        <span class={`mini-total${hand.status === 'bust' ? ' bust' : ''}${hand.status === 'blackjack' ? ' bj' : ''}`}>
          {hand.status === 'blackjack' ? 'BJ' : hand.status === 'bust' ? 'Bust' : showTotals ? hand.total : ''}
        </span>
        {p.hands.length > 1 && <span class="mini-dim">{`${handIndex + 1}/${p.hands.length}`}</span>}
        {stake > 0 && <span class="mini-bet">{money(stake)}</span>}
      </>
    );
  } else {
    detail = (
      <>
        <span class="mini-dim">{seatState(p, table)}</span>
        {stake > 0 && <span class="mini-bet">{money(stake)}</span>}
      </>
    );
  }

  return (
    <li class={`mini-seat${turn ? ' active' : ''}${wonRound(p, table) ? ' won' : ''}${p.connected ? '' : ' away'}`}>
      <div class="mini-cards">
        {cards ? <Hand hand={hand} active={false} dim={false} cw={30} dx={11} dy={0} pill={false} /> : <span class="mini-empty" />}
      </div>
      <div class="mini-text">
        <span class="mini-name">
          <NameIcon emoji={p.emoji} />
          {p.name}
          {p.npc && <NpcTag />}
        </span>
        <span class="mini-bank">{money(p.bankroll)}</span>
        <span class="mini-detail">{detail}</span>
      </div>
      {turn && table.deadline && <Countdown deadline={table.deadline} skew={skew} bar />}
    </li>
  );
}

function MySeat({
  p,
  table,
  skew,
  send,
  reactions,
  target,
  onTarget,
}: {
  p: PlayerView;
  table: BlackjackView;
  skew: number;
  send: TableProps['send'];
  reactions: Reaction[];
  target?: BetTarget;
  onTarget?: (t: BetTarget) => void;
}) {
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const stake = circleStake(p, table);
  // While you bet, your circles choose where the dock's chips go: this one, or a side bet's.
  const picking = !!onTarget && table.phase === 'betting' && !p.ready;

  const n = p.hands.length;
  // Shrink cards as hands multiply so four split hands still fit across a phone.
  const cw = n > 2 ? 46 : n === 2 ? 62 : 76;
  const dx = n > 2 ? 12 : n === 2 ? 18 : 24;
  // On your turn the buttons say it all; otherwise a word on what you're doing.
  const state = turn ? (p.insurance ? `Insured ${money(p.insurance)}` : '') : seatState(p, table);

  return (
    <section class={`c-me${turn ? ' active' : ''}${wonRound(p, table) ? ' won' : ''}`} aria-label="Your seat">
      {showNet(p, table) && <NetBadge net={p.lastNet!} key={`net-${table.round}`} size={30} />}
      {/* Your win/loss tracker, centred on your seat's top border. */}
      <RecentResults list={p.recent} />
      {/* Reactions, from the top-right corner of your seat, and quick chat from the top-left. */}
      <ReactButton onReact={(emoji) => send({ t: 'react', emoji })} />
      <ChatButton onSay={(line) => send({ t: 'react', emoji: line })} />
      <HintButton />
      {/* What you're doing, at the top of your seat between the chat and reaction buttons. */}
      {/* (While you're picking chips for a side bet, its pay table takes the top of your seat.) */}
      {state && !(picking && target && target !== 'main') && (
        <span class="c-me-state">
          {state}
          {/* While bets are open, your wager sits beside "Betting" or "Ready". */}
          {table.phase === 'betting' && p.bet > 0 && <span class="c-me-wager"> {money(p.bet)}</span>}
          {!turn && p.insurance ? `, insured for ${money(p.insurance)}` : ''}
        </span>
      )}
      {/* Your bankroll in chips, bottom right of your seat; tap them to hear them. */}
      <div class="c-bank">
        {/* Three stacks at most (the biggest chips), so split hands don't run into them. */}
        <BankStacks amount={p.bankroll} size={20} max={8} kinds={3} label={`Your chips: ${money(p.bankroll)}`} onClick={playChipRiffle} />
      </div>
      <div class={`c-hands n${Math.min(n, 3)}`}>
        {n === 0 ? (
          // While you bet, the space your cards will take says what your chips go on.
          picking ? (
            <SeatHint target={target ?? 'main'} />
          ) : (
            // Betting and ready, the space is left empty for your cards.
            table.phase !== 'betting' && <span class="c-hands-empty">Sitting this round out</span>
          )
        ) : (
          p.hands.map((h, i) => (
            <Hand key={h.id} hand={h} active={!!turn && turn.hand === i} dim={!!turn && turn.hand !== i} cw={cw} dx={dx} dy={5} toggle />
          ))
        )}
      </div>
      {/* Two rows at the foot of your seat: your wager with Pairs and Bust It either side, then
          Ladies under it, flanked on your turn by hit and stand. The three side bets make a
          crescent under the wager, and hit and stand stay on the bottom row. */}
      <div class={`c-me-base${n > 0 ? ' in-round' : ''}`}>
        {/* The chips alone show the wager; the amount is in the dock and read out here. */}
        {picking ? (
          <button
            type="button"
            class={`c-ring${target === 'main' ? ' on' : ''}`}
            aria-pressed={target === 'main'}
            aria-label={`Your bet${stake ? `: ${money(stake)}` : ''}. Chips go here`}
            onClick={() => onTarget!('main')}
          >
            <ChipStack amount={stake} size={28} max={4} />
          </button>
        ) : (
          <div class="c-ring" role="img" aria-label={stake ? `Your wager: ${money(stake)}` : 'No bet'}>
            {/* 28px chips two pixels apart: four fit the 34px circle exactly. */}
            <ChipStack amount={stake} size={28} max={4} />
          </div>
        )}
        {SIDE_BETS.map((k) => (
          <SideCircle key={k} p={p} table={table} kind={k} target={target} onTarget={onTarget} />
        ))}
        {/* On your turn; the dock keeps the rarer moves. */}
        {turn && (
          <>
            <div class="c-me-act c-me-hit">
              <ActionButtons table={table} me={p} send={send} only={['hit']} />
            </div>
            <div class="c-me-act c-me-stand">
              <ActionButtons table={table} me={p} send={send} only={['stand']} />
            </div>
          </>
        )}
      </div>
      {turn && table.deadline && <Countdown deadline={table.deadline} skew={skew} bar />}
      <Reactions list={reactions} playerId={p.id} />
    </section>
  );
}
