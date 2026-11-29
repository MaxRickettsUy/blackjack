import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { HandView, PlayerView, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { PlayingCard } from './Card.tsx';
import { ChipStack } from './Chip.tsx';
import { Countdown } from './Countdown.tsx';

type Pt = [number, number];
interface Layout {
  name: 'wide' | 'narrow';
  w: number;
  h: number;
  felt: string;
  dealer: Pt;
  shoe: Pt;
  discard: Pt;
  message: Pt;
  arcs: [string, string];
  /** Betting circle centres, indexed by seat. Seat 0 is first base, on the dealer's left. */
  seats: Pt[];
}

const WIDE: Layout = {
  name: 'wide',
  w: 1200,
  h: 720,
  felt: 'M 40 26 H 1160 V 240 C 1160 540 900 694 600 694 C 300 694 40 540 40 240 Z',
  dealer: [600, 92],
  shoe: [1040, 70],
  discard: [160, 70],
  message: [600, 248],
  arcs: ['M 300 268 Q 600 404 900 268', 'M 372 322 Q 600 430 828 322'],
  seats: [
    [1012, 452],
    [810, 560],
    [600, 602],
    [390, 560],
    [188, 452],
  ],
};

const NARROW: Layout = {
  name: 'narrow',
  w: 760,
  h: 1060,
  felt: 'M 24 26 H 736 V 400 C 736 820 580 1034 380 1034 C 180 1034 24 820 24 400 Z',
  dealer: [380, 96],
  shoe: [632, 72],
  discard: [128, 72],
  message: [380, 270],
  arcs: ['M 130 300 Q 380 420 630 300', 'M 186 352 Q 380 448 574 352'],
  seats: [
    [618, 650],
    [566, 905],
    [380, 958],
    [194, 905],
    [142, 650],
  ],
};

export function useStage(box: { current: HTMLElement | null }) {
  const [fit, setFit] = useState<{ layout: Layout; scale: number }>({ layout: WIDE, scale: 1 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      const layout = width < 720 ? NARROW : WIDE;
      const scale = Math.min(width / layout.w, height / layout.h);
      setFit({ layout, scale: Math.max(0.2, scale) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return fit;
}

const at = ([x, y]: Pt) => ({ left: `${x}px`, top: `${y}px` });

export function Table({ table, me, skew }: { table: TableView; me: string | null; skew: number }) {
  const box = useRef<HTMLDivElement>(null);
  const { layout, scale } = useStage(box);
  const L = layout;
  const bySeat = new Map(table.players.map((p) => [p.seat!, p]));
  const discards = table.shoe.total - table.shoe.remaining;

  return (
    <div class={`stage-box layout-${L.name}`} ref={box}>
      <div class="stage" style={{ width: `${L.w}px`, height: `${L.h}px`, transform: `translate(-50%, -50%) scale(${scale})` }}>
        <svg class="table-svg" viewBox={`0 0 ${L.w} ${L.h}`} aria-hidden="true">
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
            <path id="arc-a" d={L.arcs[0]} />
            <path id="arc-b" d={L.arcs[1]} />
          </defs>
          <path d={L.felt} fill="none" stroke="url(#rail)" stroke-width="44" stroke-linejoin="round" />
          <path d={L.felt} fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2" transform="translate(0 3)" />
          <path d={L.felt} fill="url(#felt)" />
          <path d={L.felt} fill="#000" filter="url(#grain)" opacity=".18" />
          <path d={L.felt} fill="none" stroke="var(--brass)" stroke-opacity=".55" stroke-width="1.5" />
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
          {L.seats.map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="40" class="bet-ring" />
              <circle cx={x} cy={y} r="34" class="bet-ring inner" />
            </g>
          ))}
        </svg>

        <div class="tray" style={at([L.dealer[0], 0])} aria-hidden="true">
          {['1000', '500', '100', '25', '5', '5', '25', '100', '500', '1000'].map((v, i) => (
            <span key={i} class={`tray-col chip-${v}`} />
          ))}
        </div>

        <div class="shoe" style={at(L.shoe)} aria-label={`${table.shoe.remaining} cards left in the shoe`}>
          <div class="shoe-cards" style={{ '--fill': table.shoe.remaining / table.shoe.total }} />
          <div class="shoe-box">
            <span id="shoe-mouth" class="shoe-mouth" />
          </div>
          <span class="shoe-count">{table.shoe.remaining} left</span>
        </div>

        <div class="discard" style={at(L.discard)} aria-label={`${discards} cards in the discard tray`}>
          <div class="discard-stack" style={{ height: `${4 + (discards / table.shoe.total) * 70}px` }} />
        </div>

        <Dealer table={table} pos={L.dealer} />
        <Message table={table} pos={L.message} skew={skew} />

        {L.seats.map((pos, seat) => {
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
    </div>
  );
}

function Dealer({ table, pos }: { table: TableView; pos: Pt }) {
  const { cards, total, soft, blackjack } = table.dealer;
  const revealed = cards.length > 0 && !cards.some((c) => 'hidden' in c);
  let label = '';
  if (blackjack) label = 'Blackjack';
  else if (total !== null && total > 21) label = `Bust with ${total}`;
  else if (total !== null) label = revealed ? (soft && total < 21 ? `Soft ${total}` : `${total}`) : `Shows ${total}`;
  const spread = 58;
  const width = cards.length ? 84 + (cards.length - 1) * spread : 84;
  return (
    <div class="dealer" style={at(pos)}>
      <div class="dealer-cards" style={{ width: `${width}px` }}>
        {cards.map((c, i) => (
          <PlayingCard key={c.id} card={c} style={{ left: `${i * spread}px`, zIndex: i }} />
        ))}
      </div>
      {label && (
        <div class={`total-pill dealer-pill${total !== null && total > 21 ? ' bust' : ''}${blackjack ? ' bj' : ''}`}>
          {label}
        </div>
      )}
    </div>
  );
}

function Message({ table, pos, skew }: { table: TableView; pos: Pt; skew: number }) {
  let text: preact.ComponentChildren = null;
  const ready = table.players.filter((p) => p.ready).length;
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
    <div class="felt-message" style={at(pos)} key={table.phase} role="status">
      {text}
    </div>
  );
}

function Seat({ p, pos, table, mine, skew }: { p: PlayerView; pos: Pt; table: TableView; mine: boolean; skew: number }) {
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const staked = p.hands.length ? p.hands.reduce((s, h) => s + h.bet, 0) : p.bet;
  const many = p.hands.length > 1;
  const handGap = p.hands.length > 2 ? 78 : 104;

  let state = '';
  if (!p.connected) state = 'Away';
  else if (table.phase === 'betting') state = p.ready ? 'Ready' : p.bet ? 'Betting' : 'Sitting out';
  else if (turn) state = 'Playing';
  else if (table.phase === 'insurance' && p.hands.length) state = p.insuranceDecided ? (p.insurance ? 'Insured' : 'No insurance') : 'Deciding';

  return (
    <div class={`seat${mine ? ' mine' : ''}${turn ? ' active' : ''}`} style={at(pos)}>
      <div class="seat-stake">
        <ChipStack amount={staked} />
        {staked > 0 && <span class="stake-amount">{money(staked)}</span>}
        {p.insurance ? <span class="ins-tag">Insured {money(p.insurance)}</span> : null}
      </div>

      <div class={`hands${many ? ' many' : ''}`}>
        {p.hands.map((h, i) => (
          <Hand
            key={h.id}
            hand={h}
            active={!!turn && turn.hand === i}
            dim={!!turn && turn.hand !== i}
            offset={(i - (p.hands.length - 1) / 2) * handGap}
          />
        ))}
      </div>

      {p.lastNet !== null && (table.phase === 'settling' || table.phase === 'betting') && (
        <div class={`net-badge ${p.lastNet > 0 ? 'up' : p.lastNet < 0 ? 'down' : 'even'}`} key={`net-${table.round}`}>
          {p.lastNet === 0 ? 'Push' : money(p.lastNet, { sign: true })}
        </div>
      )}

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

const OUTCOME: Record<string, string> = {
  win: 'Win',
  lose: 'Lose',
  push: 'Push',
  blackjack: 'Blackjack',
  surrender: 'Surrendered',
};

function Hand({ hand, active, dim, offset }: { hand: HandView; active: boolean; dim: boolean; offset: number }) {
  const n = hand.cards.length;
  const dx = 22;
  const dy = 16;
  let label = '';
  if (n) {
    if (hand.status === 'blackjack') label = 'Blackjack';
    else if (hand.status === 'bust') label = `Bust ${hand.total}`;
    else label = hand.soft && hand.total < 21 ? `Soft ${hand.total}` : `${hand.total}`;
  }
  const result = hand.outcome ? OUTCOME[hand.outcome] : hand.status === 'doubled' ? 'Doubled' : hand.status === 'surrendered' ? 'Surrendered' : null;

  return (
    <div class={`hand${active ? ' active' : ''}${dim ? ' dim' : ''}`} style={{ '--x': `${offset}px` }}>
      <div class="hand-cards" style={{ width: `${84 + (n - 1) * dx}px`, height: `${118 + (n - 1) * dy}px` }}>
        {hand.cards.map((c, i) => (
          <PlayingCard key={c.id} card={c} style={{ left: `${i * dx}px`, bottom: `${i * dy}px`, zIndex: i }} />
        ))}
      </div>
      {label && (
        <div class={`total-pill${hand.status === 'bust' ? ' bust' : ''}${hand.status === 'blackjack' ? ' bj' : ''}`}>
          {label}
          {result && <span class={`pill-result ${hand.outcome ?? ''}`}>{result}</span>}
        </div>
      )}
    </div>
  );
}
