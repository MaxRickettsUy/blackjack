import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Action, ClientMessage, HandView, PlayerView, BlackjackView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { SIDE_BETS, SIDE_INFO, type SideBet } from '../../shared/sidebets.ts';
import { PlayingCard } from './Card.tsx';
import { BankStacks, ChipStack } from './Chip.tsx';
import { feltPrint } from '../../shared/themes.ts';
import { useShowTotals, useTotalsToggle } from '../settings.ts';
import { playChipRiffle } from '../sound.ts';
import { CompactTable } from './CompactTable.tsx';
import { Countdown } from './Countdown.tsx';
import { ActionButtons, HintButton } from './Dock.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from './Emoji.tsx';
import type { Reaction } from '../net.ts';

export type Pt = [number, number];

// The full table is drawn at a fixed size and scaled to fit wider screens.
export const W = 1200;
export const H = 720;
const FELT = 'M 40 26 H 1160 V 240 C 1160 540 900 694 600 694 C 300 694 40 540 40 240 Z';
export const DEALER: Pt = [600, 92];
const SHOE: Pt = [1040, 70];
const DISCARD: Pt = [160, 70];
const MESSAGE: Pt = [600, 248];
/** Once the dealer has cards, the message moves up between the chip tray (ends at 46) and the cards (start at 92). */
export const DEALER_MESSAGE: Pt = [600, 69];
const ARCS = ['M 300 268 Q 600 404 900 268', 'M 372 322 Q 600 430 828 322'];
/**
 * Betting circle centres, indexed by seat. Seat 0 is first base, on the dealer's left. About 235px
 * apart, 90px in from the felt's edge; the end seats sit a little closer to it, low enough that a
 * hand of several cards stays clear of the shoe and the discard tray.
 */
const SEATS: Pt[] = [
  [1022, 425],
  [835, 562],
  [600, 602],
  [365, 562],
  [178, 425],
];

/** Below this width the table switches to the compact phone layout. */
export const COMPACT_BELOW = 760;

export function useBox(box: { current: HTMLElement | null }) {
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

export const at = ([x, y]: Pt) => ({ left: `${x}px`, top: `${y}px` });

/** Where the dock's chips go while betting: the main bet, or one of the side bets. */
export type BetTarget = 'main' | SideBet;

export interface TableProps {
  table: BlackjackView;
  me: string | null;
  skew: number;
  send: (m: ClientMessage) => void;
  /** Reactions in flight, to float up from people's seats. */
  reactions: Reaction[];
  /** The circle in your seat the dock's chips go to, and choosing another (while betting). */
  betTarget?: BetTarget;
  onBetTarget?: (t: BetTarget) => void;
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
      {/* Anyone seated can react or quick-chat; it floats up from their seat on every screen. The
          reactions sit bottom right, quick chat bottom left. On a phone both buttons live in your
          own seat instead (CompactTable). */}
      {width > 0 && !compact && props.table.players.some((p) => p.id === props.me) && (
        <>
          <ChatButton onSay={(line) => props.send({ t: 'react', emoji: line })} />
          <HintButton />
          <ReactButton onReact={(emoji) => props.send({ t: 'react', emoji })} />
        </>
      )}
    </div>
  );
}

function WideTable({ table, me, skew, send, reactions, scale, betTarget, onBetTarget }: TableProps & { scale: number }) {
  const bySeat = new Map(table.players.map((p) => [p.seat!, p]));
  const print = feltPrint(table.theme);

  return (
    <div
      class="stage"
      style={{ width: `${W}px`, height: `${H}px`, transform: `translate(-50%, -50%) scale(${scale})`, '--s': scale }}
    >
      <FeltSvg print={print} rings={SEATS} />
      <DealerFurniture shoe={table.shoe} />

      <div class="dealer" style={at(DEALER)}>
        <DealerHand table={table} />
      </div>
      <div class="felt-message" style={at(table.dealer.cards.length ? DEALER_MESSAGE : MESSAGE)}>
        <Message table={table} skew={skew} />
      </div>

      {SEATS.map((pos, seat) => {
        const p = bySeat.get(seat);
        return p ? (
          <Seat
            key={p.id}
            p={p}
            pos={pos}
            table={table}
            mine={p.id === me}
            skew={skew}
            send={send}
            reactions={reactions}
            betTarget={betTarget}
            onBetTarget={onBetTarget}
          />
        ) : (
          <div key={`open-${seat}`} class="seat-open" style={at(pos)}>
            Open seat
          </div>
        );
      })}
    </div>
  );
}

/**
 * The felt's weave for the wide tables' SVG: grey fibres, lighter and darker, with a slight nap
 * across the table, clipped to whatever it's applied to. Drawn over the felt with soft-light, so
 * it suits every theme's felt. The same noise as --felt-texture in src/styles.css.
 */
export function FeltTexture({ id }: { id: string }) {
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".95 .6" numOctaves="3" seed="7" stitchTiles="stitch" />
      <feColorMatrix values="1.9 0 0 0 -.45  1.9 0 0 0 -.45  1.9 0 0 0 -.45  0 0 0 0 1" />
      <feComposite in2="SourceGraphic" operator="in" />
    </filter>
  );
}

/**
 * The felt, rail and printing of the wide table, with a betting circle at each of `rings`. Shared
 * by every game drawn on the half-moon table.
 */
export function FeltSvg({ print, rings }: { print: { lines: readonly [string, string]; mono: boolean }; rings: Pt[] }) {
  return (
    <svg class="table-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <radialGradient id="felt" cx="50%" cy="38%" r="70%">
          <stop offset="0" stop-color="var(--felt-hi)" />
          <stop offset=".6" stop-color="var(--felt)" />
          <stop offset="1" stop-color="var(--felt-lo)" />
        </radialGradient>
        <linearGradient id="rail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--rail-hi)" />
          <stop offset=".5" stop-color="var(--rail)" />
          <stop offset="1" stop-color="var(--rail-lo)" />
        </linearGradient>
        <FeltTexture id="felt-weave" />
        <path id="arc-a" d={ARCS[0]} />
        <path id="arc-b" d={ARCS[1]} />
      </defs>
      <path d={FELT} fill="none" stroke="url(#rail)" stroke-width="44" stroke-linejoin="round" />
      {/* A stripe along the rail for themes that have one (the holiday table's candy cane). Drawn
          before the felt, which covers its inner half, so it shows only on the rail. */}
      <path d={FELT} class="rail-stripe" fill="none" stroke-width="26" stroke-dasharray="18 18" stroke-linejoin="round" />
      <path d={FELT} fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2" transform="translate(0 3)" />
      <path d={FELT} fill="url(#felt)" />
      <path d={FELT} filter="url(#felt-weave)" style={{ mixBlendMode: 'soft-light' }} opacity=".75" />
      <path d={FELT} fill="none" stroke="var(--brass)" stroke-opacity=".55" stroke-width="1.5" />
      {/* Each line follows a curve of fixed length (about 640 and 520 units), so a long line is
          set smaller rather than running off the end of its curve. */}
      <text class={`felt-print felt-print-a${print.mono ? ' mono' : ''}`} style={{ fontSize: `${fitPrint(print.lines[0], 44, 640, print.mono)}px` }}>
        <textPath href="#arc-a" startOffset="50%" text-anchor="middle">
          {print.lines[0]}
        </textPath>
      </text>
      <text class={`felt-print felt-print-b${print.mono ? ' mono' : ''}`} style={{ fontSize: `${fitPrint(print.lines[1], 17, 520, print.mono)}px` }}>
        <textPath href="#arc-b" startOffset="50%" text-anchor="middle">
          {print.lines[1]}
        </textPath>
      </text>
      {rings.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="40" class="bet-ring" />
          <circle cx={x} cy={y} r="34" class="bet-ring inner" />
        </g>
      ))}
    </svg>
  );
}

/** The dealer's chip tray, shoe and discard tray along the top of the wide table. */
export function DealerFurniture({ shoe }: { shoe: { remaining: number; total: number } }) {
  const discards = shoe.total - shoe.remaining;
  return (
    <>
      <div class="tray" style={at([DEALER[0], 0])} aria-hidden="true">
        {['1000', '500', '100', '25', '5', '5', '25', '100', '500', '1000'].map((v, i) => (
          <span key={i} class={`tray-col chip-${v}`} />
        ))}
      </div>

      <div class="shoe" style={at(SHOE)} aria-label={`${shoe.remaining} cards left in the shoe`}>
        <div class="shoe-cards" style={{ '--fill': shoe.remaining / shoe.total }} />
        <div class="shoe-box">
          <span id="shoe-mouth" class="shoe-mouth" />
        </div>
        <span class="shoe-count">{shoe.remaining} left</span>
      </div>

      <div class="discard" style={at(DISCARD)} aria-label={`${discards} cards in the discard tray`}>
        <div class="discard-stack" style={{ height: `${4 + (discards / shoe.total) * 70}px` }} />
      </div>
    </>
  );
}

/** Dealer's cards spread side by side, with the total underneath. */
export function DealerHand({ table, cw = 84, spread = 58 }: { table: BlackjackView; cw?: number; spread?: number }) {
  const { cards, total, soft, blackjack } = table.dealer;
  const [showTotals] = useShowTotals();
  const revealed = cards.length > 0 && !cards.some((c) => 'hidden' in c);
  let label = '';
  if (blackjack) label = 'Blackjack';
  else if (total !== null && total > 21) label = showTotals ? `Bust with ${total}` : 'Bust';
  else if (total !== null && showTotals) label = revealed ? (soft && total < 21 ? `Soft ${total}` : `${total}`) : `Shows ${total}`;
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
export function Message({ table, skew }: { table: BlackjackView; skew: number }) {
  const [showTotals] = useShowTotals();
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
      text = d.blackjack ? 'Dealer has blackjack' : d.total && d.total > 21 ? 'Dealer busts' : showTotals ? `Dealer stands on ${d.total}` : 'Dealer stands';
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
export function seatState(p: PlayerView, table: BlackjackView): string {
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

/**
 * The chips left in the wager circle. Once a round settles, what was lost leaves the circle at once
 * (it's shown leaving as the badge heading to the dealer); a push or a win stays until the felt
 * clears. A partial loss (a surrender, or one losing hand of a split) leaves the rest.
 */
/**
 * While you bet: how to bet on the side, or, once you've picked a side bet, its whole pay table in
 * a column. On the wide table it sits over your circle, its foot fixed so it grows up; on a phone,
 * where your cards will land. Either way the dock (which would otherwise say this) keeps its height.
 */
export function SeatHint({ target }: { target: BetTarget }) {
  if (target === 'main') return <p class="seat-hint">Tap a side bet circle to bet on it</p>;
  const info = SIDE_INFO[target];
  return (
    <div class="seat-hint on">
      <div class="seat-hint-head">
        <strong>{info.name}</strong>
        <span class="seat-hint-wins">{info.wins}</span>
      </div>
      <dl>
        {info.pays.map(([what, odds]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{odds}:1</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One side bet's circle: its chips, and its name, stake or result under it (see SideCircles). */
export function SideCircle({
  p,
  table,
  kind: k,
  target,
  onTarget,
  size = 22,
}: {
  p: PlayerView;
  table: BlackjackView;
  kind: SideBet;
  target?: BetTarget;
  onTarget?: (t: BetTarget) => void;
  size?: number;
}) {
  const picking = !!onTarget && table.phase === 'betting' && !p.ready;
  // How it went this round; while betting, there's no result yet (whatever the last round left).
  const r = table.phase === 'betting' ? undefined : p.sideResults.find((x) => x.kind === k);
  const stake = r ? (r.net > 0 ? r.bet : 0) : (p.sides[k] ?? 0);
  // Just its name: the chips show the stake, and a win glows while a loss fades.
  const label = SIDE_INFO[k].short;
  // A circle with nothing on it, once betting has closed, sits dimmed: not in this round.
  const idle = !picking && !r && !stake;
  const cls = `side-circle${r ? (r.net > 0 ? ' won' : ' lost') : ''}${picking && target === k ? ' on' : ''}${idle ? ' idle' : ''}`;
  const ring = (
    <>
      <span class="side-ring" style={{ '--chip': `${size}px` }}>
        <ChipStack amount={stake} size={size} max={3} />
      </span>
      <span class="side-label">{label}</span>
    </>
  );
  return picking ? (
    <button
      type="button"
      role="radio"
      aria-checked={target === k}
      data-kind={k}
      class={cls}
      onClick={() => onTarget!(target === k ? 'main' : k)}
      title={`${SIDE_INFO[k].name}: ${SIDE_INFO[k].summary}`}
    >
      {ring}
    </button>
  ) : (
    <div class={cls} data-kind={k} title={r ? `${SIDE_INFO[k].name}: ${r.label}` : SIDE_INFO[k].name}>
      {ring}
    </div>
  );
}

/**
 * A player's side bets as small circles in a crescent under their wager, one each for Perfect
 * Pairs, Lucky Ladies and Bust It: on the wide table, the bets they've put down. (Your own seat on
 * a phone lays the three out around your wager itself: see CompactTable.)
 */
export function SideCircles({ p, table, target, onTarget }: { p: PlayerView; table: BlackjackView; target?: BetTarget; onTarget?: (t: BetTarget) => void }) {
  const picking = !!onTarget && table.phase === 'betting' && !p.ready;
  const kinds = picking ? SIDE_BETS : SIDE_BETS.filter((k) => p.sides[k] || p.sideResults.some((r) => r.kind === k));
  if (kinds.length === 0) return null;
  return (
    <div class="side-circles" role={picking ? 'radiogroup' : undefined} aria-label="Side bets">
      {kinds.map((k) => (
        <SideCircle key={k} p={p} table={table} kind={k} target={target} onTarget={onTarget} />
      ))}
    </div>
  );
}

export function circleStake(p: PlayerView, table: BlackjackView) {
  const stake = staked(p);
  return showNet(p, table) && p.lastNet! < 0 ? Math.max(0, stake + p.lastNet!) : stake;
}

export function showNet(p: PlayerView, table: BlackjackView) {
  // Only while the round's cards are still on the felt; once betting opens the hands are gone.
  return p.lastNet !== null && table.phase === 'settling';
}

/**
 * Your latest rounds since you sat down, as a row of dots, oldest first: green a win, red a loss,
 * an empty ring a push (side bets count, as the round's result does). Nothing until you've played one.
 */
export function RecentResults({ list, poker = false }: { list: number[]; poker?: boolean }) {
  if (!list.length) return null;
  const won = list.filter((n) => n > 0).length;
  const lost = list.filter((n) => n < 0).length;
  // At Hold'em they're hands, and an empty ring is one that broke even (a free fold, most often).
  const [one, many, even] = poker ? ['hand', 'hands', 'even'] : ['round', 'rounds', 'pushed'];
  const summary = `Your last ${list.length === 1 ? one : `${list.length} ${many}`}: ${won} won, ${lost} lost, ${list.length - won - lost} ${even}`;
  return (
    <div class="recent" role="img" aria-label={summary} title={summary}>
      {list.map((n, i) => (
        <span key={i} class={`recent-dot ${n > 0 ? 'win' : n < 0 ? 'loss' : 'push'}`} />
      ))}
    </div>
  );
}

/** Came out ahead this round (side bets included), while its cards are still out: the seat glows green, as at Hold'em. */
export function wonRound(p: PlayerView, table: BlackjackView) {
  return showNet(p, table) && p.lastNet! > 0;
}

function Seat({
  p,
  pos,
  table,
  mine,
  skew,
  send,
  reactions,
  betTarget,
  onBetTarget,
}: {
  p: PlayerView;
  pos: Pt;
  table: BlackjackView;
  mine: boolean;
  skew: number;
  send: TableProps['send'];
  reactions: Reaction[];
  betTarget?: BetTarget;
  onBetTarget?: (t: BetTarget) => void;
}) {
  const turn = table.turn?.playerId === p.id ? table.turn : null;
  const stake = circleStake(p, table);
  const many = p.hands.length > 1;
  const handGap = p.hands.length > 2 ? 78 : 104;
  const state = seatState(p, table);

  return (
    <div class={`seat${mine ? ' mine' : ''}${turn ? ' active' : ''}${wonRound(p, table) ? ' won' : ''}`} style={at(pos)}>
      {/* Their bankroll in chips beside the circle; yours rattle when you tap them. Three stacks at
          most (the biggest chips), so they fit between the circle and the next seat's name card;
          on the left at the far-right seat, where the felt curves in. */}
      <div class={`seat-bank${pos[0] > W - 300 ? ' left' : ''}`}>
        <BankStacks
          amount={p.bankroll}
          size={18}
          kinds={3}
          label={mine ? `Your chips: ${money(p.bankroll)}` : `${p.name}'s chips: ${money(p.bankroll)}`}
          onClick={mine ? playChipRiffle : undefined}
        />
      </div>
      {/* "end": an end seat, where the side bets lay out differently (see .side-circles);
          "east" if it's on the left, so they lean towards the middle. */}
      <div class={`seat-stake${pos[0] < 300 || pos[0] > W - 300 ? ' end' : ''}${pos[0] < W / 2 ? ' east' : ''}`}>
        <ChipStack amount={stake} />
        {stake > 0 && <span class="stake-amount">{money(stake)}</span>}
        {/* While you bet, the felt's ring is a button too: it sends the dock's chips back to your
            wager after a side bet (as on a phone), and glows while they go there. */}
        {mine && onBetTarget && table.phase === 'betting' && !p.ready && (
          <button
            type="button"
            class={`seat-ring${betTarget === 'main' ? ' on' : ''}`}
            aria-pressed={betTarget === 'main'}
            aria-label={`Your bet${stake ? `: ${money(stake)}` : ''}. Chips go here`}
            onClick={() => onBetTarget('main')}
          />
        )}
        {p.insurance ? <span class="ins-tag">Insured {money(p.insurance)}</span> : null}
        <SideCircles p={p} table={table} target={mine ? betTarget : undefined} onTarget={mine ? onBetTarget : undefined} />
      </div>

      {/* While you bet, what your chips go on sits on the felt above your circle, not in the dock,
          so the dock keeps its height as you switch between bets. */}
      {mine && onBetTarget && table.phase === 'betting' && !p.ready && <SeatHint target={betTarget ?? 'main'} />}

      <div class={`hands${many ? ' many' : ''}`}>
        {p.hands.map((h, i) => (
          <div key={h.id} class="hand-slot" style={{ '--x': `${(i - (p.hands.length - 1) / 2) * handGap}px` }}>
            <Hand hand={h} active={!!turn && turn.hand === i} dim={!!turn && turn.hand !== i} toggle={mine} />
          </div>
        ))}
      </div>

      {mine && turn && <SeatCrescent p={p} table={table} send={send} handGap={handGap} />}

      {showNet(p, table) && <NetBadge net={p.lastNet!} key={`net-${table.round}`} style={{ bottom: `${netBadgeBottom(p)}px` }} />}

      <div class="plate">
        <span class={`plate-dot${p.connected ? '' : ' away'}${p.ready ? ' ready' : ''}`} />
        <span class="plate-name">
          <NameIcon emoji={p.emoji} />
          {p.name}
          {mine && <span class="plate-you"> (you)</span>}
          {p.npc && <NpcTag />}
        </span>
        <span class="plate-bank">{money(p.bankroll)}</span>
        {state && <span class="plate-state">{state}</span>}
        {/* Your win/loss tracker, along the foot of your plate (above it are your side bets). */}
        {mine && <RecentResults list={p.recent} />}
        {turn && table.deadline && <Countdown deadline={table.deadline} skew={skew} bar />}
      </div>
      <Reactions list={reactions} playerId={p.id} />
    </div>
  );
}

/**
 * The font size that fits a felt line on its curve: full `size` when it fits, smaller when not.
 * Widths are generous estimates (a serif averages about half its size per character, code more),
 * with 8% spare.
 */
function fitPrint(text: string, size: number, curve: number, mono: boolean) {
  const perChar = mono ? 0.62 : 0.52;
  return Math.min(size, Math.floor((curve * 0.92) / (text.length * perChar)));
}

/** Card size of a hand at a seat on the wide table, matching Hand's defaults. */
const SEAT_CW = 84;
const SEAT_DX = 22;

/**
 * Your action buttons on the wide table, in a crescent that cradles your cards from below: hit at
 * the left tip, stand at the right, the rarer moves along the curve. The buttons sit on an ellipse
 * centred on the first card, its width taken from the actual spread of your hands so they step
 * outward as cards land or hands split.
 */
const CRESCENT_LABEL: Record<Action, string> = { hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender' };
const SLOT_H = 34 + 6; // button height plus breathing room
/** A generous estimate of a crescent button's width: 14px semibold text plus padding. */
const slotW = (a: Action) => CRESCENT_LABEL[a].length * 8.5 + 26 + 6;

/**
 * Points on an ellipse under the cards, one per button. Angles are spaced by button width, so a
 * long label like Surrender gets more room than Split, and the ellipse grows until no two
 * buttons' boxes touch.
 */
function crescent(actions: Action[], rx0: number, ry0: number) {
  const sweep = (80 * Math.PI) / 180; // either side of straight down
  const w = actions.map(slotW);
  const gaps = w.slice(1).map((wi, i) => (w[i] + wi) / 2);
  const total = gaps.reduce((s, g) => s + g, 0);
  const angles = [-sweep];
  for (const g of gaps) angles.push(angles[angles.length - 1] + (2 * sweep * g) / total);
  for (let grow = 0; ; grow += 6) {
    const rx = rx0 + grow;
    const ry = ry0 + grow * 0.5;
    const pts = angles.map((t) => ({ x: rx * Math.sin(t), y: ry * Math.cos(t) }));
    const clear = pts.every((p, i) =>
      pts.every((q, j) => j <= i || Math.abs(p.x - q.x) >= (w[i] + w[j]) / 2 || Math.abs(p.y - q.y) >= SLOT_H),
    );
    if (clear || grow > 120) return pts;
  }
}

function SeatCrescent({ p, table, send, handGap }: { p: PlayerView; table: BlackjackView; send: TableProps['send']; handGap: number }) {
  const turn = table.turn!;
  const actions: Action[] = ['hit', 'double', 'split', ...(turn.options.surrender ? (['surrender'] as const) : []), 'stand'];
  const n = p.hands.length;
  const width = (h: HandView) => SEAT_CW + Math.max(0, h.cards.length - 1) * SEAT_DX;
  const x = (i: number) => (i - (n - 1) / 2) * handGap;
  const halfSpan = Math.max(-(x(0) - width(p.hands[0]) / 2), x(n - 1) + width(p.hands[n - 1]) / 2);
  const spots = crescent(actions, halfSpan + 52, 104);
  return (
    <div class="seat-crescent">
      {actions.map((a, i) => (
        <div key={a} class="crescent-slot" style={{ left: `${spots[i].x}px`, top: `${spots[i].y}px` }}>
          <ActionButtons table={table} me={p} send={send} only={[a]} />
        </div>
      ))}
    </div>
  );
}

/**
 * Height above the seat for the win/loss amount: clear of the tallest hand's total badge. Hands sit
 * 100px up, cards are 118px tall plus 16px for each card fanned above the first, then a 16px gap
 * and the 26px badge (taller when it carries a result like "Win").
 */
function netBadgeBottom(p: PlayerView) {
  const most = Math.max(1, ...p.hands.map((h) => h.cards.length));
  return 100 + SEAT_CW * 1.405 + (most - 1) * 16 + 16 + 26 + 12;
}

/** Marks a house NPC, so nobody mistakes one for a friend. A robot for now. */
export function NpcTag() {
  return (
    <span class="npc-tag" role="img" aria-label="NPC" title="A house player, not a person">
      🤖
    </span>
  );
}

/**
 * A round's result as chips: a win's chips rise into place, a loss's fade up and away, and a push
 * shows nothing. The exact amount is in the dock ("You won $25") and read out here.
 */
export function NetBadge({ net, style, size = 40 }: { net: number; style?: Record<string, string>; size?: number }) {
  if (net === 0) return null;
  return (
    <div
      class={`net-badge ${net > 0 ? 'up' : 'down'}`}
      style={style}
      role="img"
      aria-label={net > 0 ? `Won ${money(net)}` : `Lost ${money(-net)}`}
    >
      <ChipStack amount={Math.abs(net)} size={size} />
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

/** A player's hand: cards fanned up and to the right, with its total below, coloured by the result. */
export function Hand({
  hand,
  active,
  dim,
  cw = 84,
  dx = 22,
  dy = 16,
  pill = true,
  toggle = false,
}: {
  hand: HandView;
  active: boolean;
  dim: boolean;
  cw?: number;
  dx?: number;
  dy?: number;
  pill?: boolean;
  /** Your own hand: clicking its cards shows or hides the totals. */
  toggle?: boolean;
}) {
  const n = hand.cards.length;
  const [showTotals] = useShowTotals();
  const switchProps = useTotalsToggle('total');
  // One word or number per hand, never two: the result colours it rather than being added to it.
  // With totals hidden (Settings), a finished hand shows its result in words instead.
  let label = '';
  if (n) {
    if (hand.status === 'blackjack') label = 'Blackjack';
    else if (hand.status === 'bust') label = showTotals ? `Bust ${hand.total}` : 'Bust';
    else if (hand.status === 'surrendered' || hand.outcome === 'surrender') label = 'Surrendered';
    else if (showTotals) label = hand.soft && hand.total < 21 ? `Soft ${hand.total}` : `${hand.total}`;
    else if (hand.outcome) label = OUTCOME[hand.outcome];
  }
  const tone = hand.outcome === 'win' || hand.outcome === 'blackjack' ? ' win' : hand.outcome === 'lose' ? ' lose' : '';

  return (
    <div class={`hand${active ? ' active' : ''}${dim ? ' dim' : ''}`}>
      <div
        {...(toggle ? switchProps : {})}
        class={`hand-cards${toggle ? ' totals-toggle' : ''}`}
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
        <div class={`total-pill${hand.status === 'bust' ? ' bust' : ''}${hand.status === 'blackjack' ? ' bj' : ''}${tone}`}>
          {label}
        </div>
      )}
    </div>
  );
}
