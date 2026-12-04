import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ClientMessage, HandView, PlayerView, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { PlayingCard } from './Card.tsx';
import { ChipStack } from './Chip.tsx';
import { CompactTable } from './CompactTable.tsx';
import { Countdown } from './Countdown.tsx';

type Pt = [number, number];

// The full table is drawn at a fixed size and scaled to fit wider screens.
const W = 1200;
const H = 720;
const FELT = 'M 40 26 H 1160 V 240 C 1160 540 900 694 600 694 C 300 694 40 540 40 240 Z';
const DEALER: Pt = [600, 92];
const SHOE: Pt = [1040, 70];
const DISCARD: Pt = [160, 70];
const MESSAGE: Pt = [600, 248];
const ARCS = ['M 300 268 Q 600 404 900 268', 'M 372 322 Q 600 430 828 322'];
/** Betting circle centres, indexed by seat. Seat 0 is first base, on the dealer's left. */
const SEATS: Pt[] = [
  [1012, 452],
  [810, 560],
  [600, 602],
  [390, 560],
  [188, 452],
];

/** Below this width the table switches to the compact phone layout. */
export const COMPACT_BELOW = 760;

function useBox(box: { current: HTMLElement | null }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return size;
}

const at = ([x, y]: Pt) => ({ left: `${x}px`, top: `${y}px` });

export interface TableProps {
  table: TableView;
  me: string | null;
  skew: number;
  send: (m: ClientMessage) => void;
}

export function Table(props: TableProps) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useBox(box);
  const compact = width > 0 && width < COMPACT_BELOW;
  return (
    <div class={`stage-box ${compact ? 'is-compact' : 'is-wide'}`} ref={box}>
      {width === 0 ? null : compact ? (
        <CompactTable {...props} />
      ) : (
        <WideTable {...props} scale={Math.max(0.2, Math.min(width / W, height / H))} />
      )}
    </div>
  );
}

function WideTable({ table, me, skew, scale }: TableProps & { scale: number }) {
  const bySeat = new Map(table.players.map((p) => [p.seat!, p]));
  const discards = table.shoe.total - table.shoe.remaining;

  return (
    <div class="stage" style={{ width: `${W}px`, height: `${H}px`, transform: `translate(-50%, -50%) scale(${scale})` }}>
      <svg class="table-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <radialGradient id="felt" cx="50%" cy="38%" r="70%">
            <stop offset="0" stop-color="var(--felt-hi)" />
            <stop offset=".6" stop-color="var(--felt)" />
            <stop offset="1" stop-color="var(--felt-lo)" />
          </radialGradient>
          <linearGradient id="rail" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#4a2c20" />
            <stop offset=".5" stop-color="#2c1912" />
            <stop offset="1" stop-color="#1e110c" />
          </linearGradient>
          <filter id="grain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 0" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
          <path id="arc-a" d={ARCS[0]} />
          <path id="arc-b" d={ARCS[1]} />
        </defs>
        <path d={FELT} fill="none" stroke="url(#rail)" stroke-width="44" stroke-linejoin="round" />
        <path d={FELT} fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2" transform="translate(0 3)" />
        <path d={FELT} fill="url(#felt)" />
        <path d={FELT} fill="#000" filter="url(#grain)" opacity=".18" />
        <path d={FELT} fill="none" stroke="var(--brass)" stroke-opacity=".55" stroke-width="1.5" />
        <text class="felt-print felt-print-a">
          <textPath href="#arc-a" startOffset="50%" text-anchor="middle">
            Blackjack pays 3 to 2
          </textPath>
        </text>
        <text class="felt-print felt-print-b">
          <textPath href="#arc-b" startOffset="50%" text-anchor="middle">
            Dealer stands on all 17s. Insurance pays 2 to 1
          </textPath>
        </text>
        {SEATS.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="40" class="bet-ring" />
            <circle cx={x} cy={y} r="34" class="bet-ring inner" />
          </g>
        ))}
      </svg>

      <div class="tray" style={at([DEALER[0], 0])} aria-hidden="true">
        {['1000', '500', '100', '25', '5', '5', '25', '100', '500', '1000'].map((v, i) => (
          <span key={i} class={`tray-col chip-${v}`} />
        ))}
      </div>

      <div class="shoe" style={at(SHOE)} aria-label={`${table.shoe.remaining} cards left in the shoe`}>
        <div class="shoe-cards" style={{ '--fill': table.shoe.remaining / table.shoe.total }} />
        <div class="shoe-box">
          <span id="shoe-mouth" class="shoe-mouth" />
        </div>
        <span class="shoe-count">{table.shoe.remaining} left</span>
      </div>

      <div class="discard" style={at(DISCARD)} aria-label={`${discards} cards in the discard tray`}>
        <div class="discard-stack" style={{ height: `${4 + (discards / table.shoe.total) * 70}px` }} />
      </div>

      <div class="dealer" style={at(DEALER)}>
        <DealerHand table={table} />
      </div>
      <div class="felt-message" style={at(MESSAGE)}>
        <Message table={table} skew={skew} />
      </div>

      {SEATS.map((pos, seat) => {
        const p = bySeat.get(seat);
        return p ? (
          <Seat key={p.id} p={p} pos={pos} table={table} mine={p.id === me} skew={skew} />
        ) : (
          <div key={`open-${seat}`} class="seat-open" style={at(pos)}>
            Open seat
          </div>
        );
      })}
    </div>
  );
}

/** Dealer's cards spread side by side, with the total underneath. */
export function DealerHand({ table, cw = 84, spread = 58 }: { table: TableView; cw?: number; spread?: number }) {
  const { cards, total, soft, blackjack } = table.dealer;
  const revealed = cards.length > 0 && !cards.some((c) => 'hidden' in c);
  let label = '';
  if (blackjack) label = 'Blackjack';
  else if (total !== null && total > 21) label = `Bust with ${total}`;
  else if (total !== null) label = revealed ? (soft && total < 21 ? `Soft ${total}` : `${total}`) : `Shows ${total}`;
  const width = cw + Math.max(0, cards.length - 1) * spread;
  return (
    <>
      <div class="dealer-cards" style={{ width: `${width}px`, height: `${cw * 1.405}px`, '--cw': `${cw}px` }}>
        {cards.map((c, i) => (
          <PlayingCard key={c.id} card={c} style={{ left: `${i * spread}px`, zIndex: i }} />
        ))}
      </div>
      {label && (
        <div class={`total-pill dealer-pill${total !== null && total > 21 ? ' bust' : ''}${blackjack ? ' bj' : ''}`}>
          {label}
        </div>
      )}
    </>
  );
}

/** One line on the felt saying what the table is waiting for. */
export function Message({ table, skew }: { table: TableView; skew: number }) {
  const ready = table.players.filter((p) => p.ready).length;
  let text: preact.ComponentChildren = null;
  switch (table.phase) {
    case 'betting':
      text = table.deadline ? (
        <>
          Dealing in <Countdown deadline={table.deadline} skew={skew} />
        </>
      ) : ready ? (
        'Dealing once everyone is in'
      ) : (
        'Place your bets'
      );
      break;
    case 'insurance':
      text = (
        <>
          Insurance? <Countdown deadline={table.deadline} skew={skew} />
        </>
      );
      break;
    case 'settling': {
      const d = table.dealer;
      text = d.blackjack ? 'Dealer has blackjack' : d.total && d.total > 21 ? 'Dealer busts' : `Dealer stands on ${d.total}`;
      break;
    }
  }
  if (!text) return null;
  return (
    <span class="message-text" key={table.phase} role="status">
      {text}
    </span>
  );
}

/** Short word for what a player is doing, shown on their name plate. */
export function seatState(p: PlayerView, table: TableView): string {
  const turn = table.turn?.playerId === p.id;
  if (!p.connected) return 'Away';
  if (table.phase === 'betting') return p.ready ? 'Ready' : p.bet ? 'Betting' : 'Sitting out';
  if (turn) return 'Playing';
  if (table.phase === 'insurance' && p.hands.length)
    return p.insuranceDecided ? (p.insurance ? 'Insured' : 'No insurance') : 'Deciding';
  if (!p.hands.length) return 'Sitting out';
  return '';
}

export function staked(p: PlayerView) {
  return p.hands.length ? p.hands.reduce((s, h) => s + h.bet, 0) : p.bet;
}

export function showNet(p: PlayerView, table: TableView) {
  // Only while the round's cards are still on the felt; once betting opens the hands are gone.
  return p.lastNet !== null && table.phase === 'settling';
}

function Seat({ p, pos, table, mine, skew }: { p: PlayerView; pos: Pt; table: TableView; mine: boolean; skew: number }) {
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const stake = staked(p);
  const many = p.hands.length > 1;
  const handGap = p.hands.length > 2 ? 78 : 104;
  const state = seatState(p, table);

  return (
    <div class={`seat${mine ? ' mine' : ''}${turn ? ' active' : ''}`} style={at(pos)}>
      <div class="seat-stake">
        <ChipStack amount={stake} />
        {stake > 0 && <span class="stake-amount">{money(stake)}</span>}
        {p.insurance ? <span class="ins-tag">Insured {money(p.insurance)}</span> : null}
      </div>

      <div class={`hands${many ? ' many' : ''}`}>
        {p.hands.map((h, i) => (
          <div key={h.id} class="hand-slot" style={{ '--x': `${(i - (p.hands.length - 1) / 2) * handGap}px` }}>
            <Hand hand={h} active={!!turn && turn.hand === i} dim={!!turn && turn.hand !== i} />
          </div>
        ))}
      </div>

      {showNet(p, table) && <NetBadge net={p.lastNet!} key={`net-${table.round}`} />}

      <div class="plate">
        <span class={`plate-dot${p.connected ? '' : ' away'}${p.ready ? ' ready' : ''}`} />
        <span class="plate-name">
          {p.name}
          {mine && <span class="plate-you"> (you)</span>}
        </span>
        <span class="plate-bank">{money(p.bankroll)}</span>
        {state && <span class="plate-state">{state}</span>}
        {turn && table.deadline && <Countdown deadline={table.deadline} skew={skew} bar />}
      </div>
    </div>
  );
}

export function NetBadge({ net }: { net: number }) {
  return <div class={`net-badge ${net > 0 ? 'up' : net < 0 ? 'down' : 'even'}`}>{net === 0 ? 'Push' : money(net, { sign: true })}</div>;
}

const OUTCOME: Record<string, string> = {
  win: 'Win',
  lose: 'Lose',
  push: 'Push',
  blackjack: 'Blackjack',
  surrender: 'Surrendered',
};

/** A player's hand: cards fanned up and to the right, with the total and result below. */
export function Hand({
  hand,
  active,
  dim,
  cw = 84,
  dx = 22,
  dy = 16,
  pill = true,
}: {
  hand: HandView;
  active: boolean;
  dim: boolean;
  cw?: number;
  dx?: number;
  dy?: number;
  pill?: boolean;
}) {
  const n = hand.cards.length;
  let label = '';
  if (n) {
    if (hand.status === 'blackjack') label = 'Blackjack';
    else if (hand.status === 'bust') label = `Bust ${hand.total}`;
    else label = hand.soft && hand.total < 21 ? `Soft ${hand.total}` : `${hand.total}`;
  }
  const result = hand.outcome
    ? OUTCOME[hand.outcome]
    : hand.status === 'doubled'
      ? 'Doubled'
      : hand.status === 'surrendered'
        ? 'Surrendered'
        : null;

  return (
    <div class={`hand${active ? ' active' : ''}${dim ? ' dim' : ''}`}>
      <div
        class="hand-cards"
        style={{
          '--cw': `${cw}px`,
          width: `${cw + Math.max(0, n - 1) * dx}px`,
          height: `${cw * 1.405 + Math.max(0, n - 1) * dy}px`,
        }}
      >
        {hand.cards.map((c, i) => (
          <PlayingCard key={c.id} card={c} style={{ left: `${i * dx}px`, bottom: `${i * dy}px`, zIndex: i }} />
        ))}
      </div>
      {pill && label && (
        <div class={`total-pill${hand.status === 'bust' ? ' bust' : ''}${hand.status === 'blackjack' ? ' bj' : ''}`}>
          {label}
          {result && <span class={`pill-result ${hand.outcome ?? ''}`}>{result}</span>}
        </div>
      )}
    </div>
  );
}
