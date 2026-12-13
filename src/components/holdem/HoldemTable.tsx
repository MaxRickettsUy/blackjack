import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { DEAL_FLIGHT, DEAL_STEP, type HoldemPlayerView, type HoldemView, type Pot, actionLabel, holdemPrint, holeCardDelays, potTotal } from '../../../shared/holdem.ts';
import type { Card, PublicCard } from '../../../shared/types.ts';
import { feltPrint } from '../../../shared/themes.ts';
import { money } from '../../format.ts';
import { PlayingCard } from '../Card.tsx';
import { BankStacks, ChipStack, POKER_DENOMINATIONS } from '../Chip.tsx';
import { Countdown } from '../Countdown.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../Emoji.tsx';
import type { Reaction } from '../../net.ts';
import { HintButton } from '../Dock.tsx';
import { type PokerChoice, TurnButtons, usePokerAdvice } from './HoldemDock.tsx';
import { useShowTotals, useTotalsToggle } from '../../settings.ts';
import { COMPACT_BELOW, FeltTexture, H, NpcTag, type Pt, RecentResults, W, at, useBox } from '../Table.tsx';

/**
 * Texas Hold'em on an oval table, like a poker room's: players sit all the way around and face
 * each other, the five community cards and the pot are in the middle, and there's no dealer's
 * side. Your seat is always at the bottom, the rest clockwise from you. The felt, rail and brass
 * take the table's theme colours, as at blackjack. On a phone it's the blackjack phone layout
 * instead: the board at the top, everyone else two to a row, and your seat at the bottom.
 */

/** The oval felt on the wide table: a stadium shape, its ends full semicircles. */
const OVAL = { x: 130, y: 96, w: 940, h: 520 };
const CENTER: Pt = [600, 340];
const BOARD: Pt = [600, 300];
const POT: Pt = [600, 390];
/**
 * The deck, on the left between the two left-hand players' cards: clear of the board, and of the
 * upper-left player's bet, which sits between their cards and the board. The burn pile is tucked
 * under its lower right.
 */
const DECK: Pt = [300, 352];
const BURN: Pt = [DECK[0] + 16, DECK[1] + 16];
/**
 * On your turn, check or call and bet or raise, side by side between your cards and the pot:
 * clear of the pot's chips and pills above, your hand's name and cards below, your bet to the
 * left and the lower seats' bets either side.
 */
const MY_TURN: Pt = [600, 446];
/** The pot's chips: left of centre, beside the "Pot" pill. Bets are gathered here and the pot pushed from here. */
const POT_CHIPS: Pt = [POT[0] - 50, POT[1]];
/** Where the "Pot" pill starts: just clear of the pot's chips at their widest (four stacks of 24px chips). */
const POT_PILLS: Pt = [POT_CHIPS[0] + 60, POT[1]];

/**
 * Where everything sits for each place around the table, clockwise from yours at the bottom: the
 * name plate (on the rail), the hole cards (inside it), the player's chips (the bottom middle of
 * their stacks), the bet (toward the pot) and the dealer button. Positions are for a full six;
 * fewer players keep their places.
 */
const PLACES: { plate: Pt; cards: Pt; chips: Pt; bet: Pt; button: Pt }[] = [
  { plate: [600, 668], cards: [600, 552], chips: [722, 604], bet: [462, 560], button: [508, 622] },
  { plate: [176, 520], cards: [300, 482], chips: [300, 580], bet: [392, 432], button: [374, 516] },
  { plate: [176, 186], cards: [300, 222], chips: [300, 166], bet: [376, 300], button: [374, 176] },
  { plate: [600, 50], cards: [600, 160], chips: [716, 174], bet: [470, 170], button: [520, 112] },
  { plate: [1024, 186], cards: [900, 222], chips: [900, 166], bet: [824, 300], button: [826, 176] },
  { plate: [1024, 520], cards: [900, 482], chips: [900, 580], bet: [808, 432], button: [826, 516] },
];

/** A player's place around the table: 0 for you, then clockwise by seat. */
function placeOf(p: HoldemPlayerView, view: HoldemView, me: string | null) {
  const mine = view.players.find((x) => x.id === me);
  return mine ? (p.seat - mine.seat + view.seats) % view.seats : p.seat;
}

export interface HoldemTableProps {
  view: HoldemView;
  me: string | null;
  skew: number;
  /** Reactions and quick chat in flight, to float up from people's seats. */
  reactions: Reaction[];
  /** Send an emoji reaction or a quick-chat line to the table. */
  onReact: (emoji: string) => void;
  /**
   * Your moves and the bet or raise amount (set by the dock's quick sizes): on a phone, check or
   * call and bet or raise sit either side of your bet, in your seat. Left out, they stay in the dock.
   */
  onAct?: (c: PokerChoice) => void;
  raise?: [number, (to: number) => void];
}

export function HoldemTable(props: HoldemTableProps) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useBox(box);
  const compact = width > 0 && width < COMPACT_BELOW;
  return (
    <div class={`stage-box ${compact ? 'is-compact' : 'is-wide'}`} ref={box}>
      {width === 0 ? null : compact ? <CompactHoldem {...props} /> : <WideOval {...props} scale={Math.max(0.2, Math.min(width / W, height / H))} />}
      {/* Reactions bottom right and quick chat bottom left, as at blackjack, once you're seated.
          On a phone both live in your own seat instead (MySeat). */}
      {width > 0 && !compact && props.view.players.some((p) => p.id === props.me) && (
        <>
          <ChatButton onSay={props.onReact} />
          <HintButton />
          <ReactButton onReact={props.onReact} />
        </>
      )}
    </div>
  );
}

/** The felt's printing: the theme's slogan on a themed table, with the stakes underneath. */
function printFor(view: HoldemView) {
  const stakes = holdemPrint(view);
  const themed = feltPrint(view.theme);
  return view.theme ? { lines: [themed.lines[0], stakes[1]] as const, mono: themed.mono } : { lines: stakes, mono: false };
}

/** Which cards make up the winning hand at showdown, to light them up and dim the rest. */
function winningCards(view: HoldemView): Set<string> | null {
  if (view.street !== 'showdown') return null;
  const winner = view.players.find((p) => p.won);
  return winner?.best ? new Set(winner.best.cards) : null;
}

/** How long new board cards lie face down after the last one lands, before they're turned over. */
const FLIP_PAUSE = 200;
/** The river waits a beat longer: it's the card everyone's waiting on. */
const RIVER_FLIP_PAUSE = 700;

/**
 * When a street's new cards turn over, in ms after it arrives: the dealer burns a card, deals the
 * street's cards one at a time, and turns them over once the last has landed.
 */
export function boardFlipAfter(board: number, fresh: number) {
  return fresh * DEAL_STEP + DEAL_FLIGHT + (board === 5 && fresh === 1 ? RIVER_FLIP_PAUSE : FLIP_PAUSE);
}

/** Cards burned so far this hand: one before each of the flop, the turn and the river. */
const burnsFor = (board: number) => Math.max(0, board - 2);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Board cards dealt face down and turned over once they've landed, as a dealer does: the flop's
 * three together, then the turn, then the river after a longer pause. Returns the ids turned face
 * up so far. Cards already on the board when the table first shows (joining mid-hand) start face
 * up.
 */
function useTurnedOver(board: Card[]) {
  const [up, setUp] = useState<Set<string>>(() => new Set(board.map((c) => c.id)));
  const ids = board.map((c) => c.id).join();
  useEffect(() => {
    const fresh = board.filter((c) => !up.has(c.id)).map((c) => c.id);
    if (!fresh.length) return;
    const wait = reducedMotion() ? 0 : boardFlipAfter(board.length, fresh.length);
    const t = setTimeout(() => setUp((prev) => new Set([...prev, ...fresh])), wait);
    return () => clearTimeout(t);
  }, [ids]);
  return up;
}

function Board({ view, cw, gap }: { view: HoldemView; cw: number; gap: number }) {
  const lit = winningCards(view);
  const up = useTurnedOver(view.board);
  // A street's new cards leave the deck one at a time, after the burn card.
  const fresh = view.board.filter((c) => !up.has(c.id)).map((c) => c.id);
  return (
    <div class="pk-board" style={{ '--cw': `${cw}px`, gap: `${gap}px` }}>
      {Array.from({ length: 5 }, (_, i) => {
        const c = view.board[i];
        const faceUp = c && up.has(c.id);
        return (
          <div key={i} class={`pk-slot${faceUp && lit ? (lit.has(c.id) ? ' lit' : ' unlit') : ''}`} style={{ width: `${cw}px`, height: `${cw * 1.405}px` }}>
            {/* Same id face down and face up, so the card turns over in place rather than being replaced. */}
            {c && <PlayingCard key={c.id} card={faceUp ? c : { id: c.id, hidden: true }} style={{ left: 0, top: 0 }} delay={(fresh.indexOf(c.id) + 1) * DEAL_STEP} />}
          </div>
        );
      })}
    </div>
  );
}

/** The burned cards, face down and squared up under the deck, slid out one per street. */
function BurnPile({ view }: { view: HoldemView }) {
  const burns = burnsFor(view.board.length);
  if (!burns) return null;
  return (
    <div class="ov-burn" style={at(BURN)} aria-label={`${burns} burned ${burns === 1 ? 'card' : 'cards'}`}>
      {Array.from({ length: burns }, (_, k) => (
        <PlayingCard key={`burn-${view.hand}-${k}`} card={{ id: `burn-${view.hand}-${k}`, hidden: true }} style={{ left: `${k * 3}px`, top: `${k * 2}px`, transform: `rotate(${4 + k * 3}deg)` }} />
      ))}
    </div>
  );
}

/**
 * Two hole cards, slightly fanned; face down for everyone but you until showdown. `delays` are
 * when each leaves the deck, so the deal goes round the table a card at a time.
 */
function HoleCards({
  cards,
  cw,
  dx,
  lit,
  delays,
  toggle = false,
}: {
  cards: PublicCard[];
  cw: number;
  dx: number;
  lit: Set<string> | null;
  delays?: [number, number];
  /** Your own cards: clicking them shows or hides your hand's name. */
  toggle?: boolean;
}) {
  const switchProps = useTotalsToggle('hand name');
  if (!cards.length) return null;
  return (
    <div
      {...(toggle ? switchProps : {})}
      class={`pk-hole-cards${toggle ? ' totals-toggle' : ''}`}
      style={{ '--cw': `${cw}px`, width: `${cw + dx}px`, height: `${cw * 1.405}px` }}
    >
      {cards.map((c, i) => (
        <div key={c.id} class={`pk-hole-card${lit && !('hidden' in c) ? (lit.has(c.id) ? ' lit' : ' unlit') : ''}`} style={{ left: `${i * dx}px`, transform: `rotate(${i ? 4 : -4}deg)` }}>
          <PlayingCard card={c} style={{ left: 0, top: 0 }} delay={delays?.[i] ?? 0} />
        </div>
      ))}
    </div>
  );
}

/** A word on what a player is doing, for their name plate. */
function stateLine(p: HoldemPlayerView, view: HoldemView, mine = false): string {
  if (!p.connected) return 'Away';
  // Choosing to sit out mid-hand still plays out the hand you were dealt.
  if (p.sittingOut && p.cards.length === 0) return 'Sitting out';
  if (view.street === 'waiting') return 'Waiting for the deal';
  if (p.won) return `Wins ${money(p.won)}`;
  if (view.street === 'showdown') return p.folded ? 'Folded' : (p.best?.name ?? '');
  if (p.allIn) return 'All in';
  if (view.turn?.playerId === p.id) return mine ? 'Your turn' : 'Thinking…';
  return p.last ? actionLabel(p.last) : '';
}

/** The least a felt message is shrunk to before it's left to run over (it never has, in practice). */
const MIN_FIT = 0.55;

/**
 * A felt message on one line, shrunk just enough to fit the space it sits in: "Sebastian wins
 * $1,240 with full house, kings full of sevens" won't fit a phone's width at full size. Kept to
 * one line rather than wrapping, so nothing around it moves. Measured again when the text or the
 * space changes.
 */
function FitLine({ children }: { children: preact.ComponentChildren }) {
  const text = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = text.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      // scrollWidth ignores the transform, so this is always the line's full width.
      const need = el.scrollWidth;
      const pad = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
      setScale(need > room && need > 0 ? Math.max(MIN_FIT, room / need) : 1);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  return (
    <span ref={text} class="message-text" role="status" style={scale < 1 ? { transform: `scale(${scale})` } : undefined}>
      {children}
    </span>
  );
}

/** The street, or the result, in a line on the felt. */
function feltMessage(view: HoldemView, skew: number): preact.ComponentChildren {
  switch (view.street) {
    case 'waiting':
      return (
        <>
          Next hand in <Countdown deadline={view.deadline} skew={skew} />
        </>
      );
    case 'showdown': {
      const w = view.players.find((p) => p.won);
      return w ? `${w.name} wins ${money(w.won!)}${w.best ? ` with ${w.best.name.toLowerCase()}` : ''}` : null;
    }
    default:
      return null;
  }
}

/**
 * The pots in the middle of the oval: the main pot's chips in stacks by colour, as the dealer keeps
 * them and pushes them to the winner, centred on POT_CHIPS so bets gathered in land on them; and
 * the "Pot" pill, with any side pots, to their right.
 */
function Pots({ pots }: { pots: Pot[] }) {
  if (!pots.length) return null;
  const [main, ...side] = pots;
  return (
    <>
      <div class="pk-pot-chips" style={at(POT_CHIPS)}>
        <PrizeStacks amount={main.amount} size={24} label={`Pot: ${money(main.amount)}`} />
      </div>
      <div class="pk-pot-pills" style={at(POT_PILLS)}>
        <span class="total-pill pk-pot-pill">Pot {money(main.amount)}</span>
        {side.map((p, i) => (
          <span key={i} class="total-pill pk-pot-pill side">
            Side pot {money(p.amount)}
          </span>
        ))}
      </div>
    </>
  );
}

/**
 * A pot as the dealer pushes it: sorted into stacks by colour, biggest chips on the left, as many
 * kinds as it takes (the smallest change is left out of a big pot; the amount is written beside it).
 */
function PrizeStacks({ amount, size, label }: { amount: number; size: number; label: string }) {
  return <BankStacks amount={amount} size={size} max={10} kinds={4} label={label} denominations={POKER_DENOMINATIONS} />;
}

/** How long the bets take to slide into the pot when a round of betting ends. */
const GATHER_MS = 600;

interface Gathering {
  key: number;
  /** The bets on their way in, from where each player sits. */
  bets: { id: string; amount: number; place: number }[];
  /** The pots as they were before, shown until the bets land. */
  pots: Pot[];
}

/**
 * The bets swept into the pot as a round of betting ends (or the hand does): when bets in front
 * of players are gone in the next view of the same hand, they slide from each player's spot into
 * the middle, and the pot keeps its old size until they get there.
 */
function useGathering(view: HoldemView, me: string | null): Gathering | null {
  const last = useRef<HoldemView | null>(null);
  const active = useRef<Gathering | null>(null);
  const [, rerender] = useState(0);
  // Worked out as the view arrives rather than in an effect, so the pot never shows its new size
  // for a frame before the bets set off.
  if (last.current !== view) {
    const was = last.current;
    last.current = view;
    if (was && was.hand === view.hand && !reducedMotion()) {
      const bets = was.players
        .filter((p) => p.bet > 0 && (view.players.find((q) => q.id === p.id)?.bet ?? 0) === 0)
        .map((p) => ({ id: p.id, amount: p.bet, place: placeOf(p, was, me) }));
      if (bets.length) active.current = { key: (active.current?.key ?? 0) + 1, bets, pots: active.current?.pots ?? was.pots };
    }
  }
  const key = active.current?.key;
  useEffect(() => {
    if (key === undefined) return;
    const t = setTimeout(() => {
      active.current = null;
      rerender((n) => n + 1);
    }, GATHER_MS);
    return () => clearTimeout(t);
  }, [key]);
  return active.current;
}

/** The oval felt and its rail, drawn in the table's theme colours. */
function OvalFelt({ print, hidePrint }: { print: { lines: readonly [string, string]; mono: boolean }; hidePrint: boolean }) {
  const r = OVAL.h / 2;
  const rect = { x: OVAL.x, y: OVAL.y, width: OVAL.w, height: OVAL.h, rx: r, ry: r };
  return (
    <svg class="table-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <radialGradient id="ov-felt" cx="50%" cy="45%" r="65%">
          <stop offset="0" stop-color="var(--felt-hi)" />
          <stop offset=".6" stop-color="var(--felt)" />
          <stop offset="1" stop-color="var(--felt-lo)" />
        </radialGradient>
        <linearGradient id="ov-rail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--rail-hi)" />
          <stop offset=".5" stop-color="var(--rail)" />
          <stop offset="1" stop-color="var(--rail-lo)" />
        </linearGradient>
        <FeltTexture id="ov-weave" />
      </defs>
      <rect {...rect} fill="none" stroke="#000" stroke-opacity=".4" stroke-width="64" transform="translate(0 6)" />
      <rect {...rect} fill="none" stroke="url(#ov-rail)" stroke-width="56" />
      <rect {...rect} class="rail-stripe" fill="none" stroke-width="34" stroke-dasharray="18 18" />
      <rect {...rect} fill="url(#ov-felt)" />
      <rect {...rect} filter="url(#ov-weave)" style={{ mixBlendMode: 'soft-light' }} opacity=".75" />
      {/* A betting line inside the rail, as on a poker room's table. */}
      <rect x={OVAL.x + 46} y={OVAL.y + 46} width={OVAL.w - 92} height={OVAL.h - 92} rx={r - 46} ry={r - 46} fill="none" stroke="var(--brass)" stroke-opacity=".35" stroke-width="1.5" />
      <rect {...rect} fill="none" stroke="var(--brass)" stroke-opacity=".55" stroke-width="1.5" />
      {/* The printing makes way for the felt message (the next hand's countdown, the winner). */}
      {!hidePrint && (
        <>
          <text x={CENTER[0]} y={440} text-anchor="middle" class={`felt-print${print.mono ? ' mono' : ''}`} style={{ fontSize: '30px', opacity: 0.5 }}>
            {print.lines[0]}
          </text>
          <text x={CENTER[0]} y={461} text-anchor="middle" class={`felt-print${print.mono ? ' mono' : ''}`} style={{ fontSize: '14px', opacity: 0.45 }}>
            {print.lines[1]}
          </text>
        </>
      )}
    </svg>
  );
}

function WideOval({ view, me, skew, reactions, onAct, raise, scale }: HoldemTableProps & { scale: number }) {
  const lit = winningCards(view);
  const delays = holeCardDelays(view);
  const message = feltMessage(view, skew);
  const taken = new Set(view.players.map((p) => placeOf(p, view, me)));
  const gathering = useGathering(view, me);
  return (
    <div class="stage pk-stage ov-stage" style={{ width: `${W}px`, height: `${H}px`, transform: `translate(-50%, -50%) scale(${scale})`, '--s': scale }}>
      <OvalFelt print={printFor(view)} hidePrint={!!message} />

      {/* The deck sits beside the board; new cards fly in from it, and burned cards go under it. */}
      <BurnPile view={view} />
      <div class="ov-deck" style={at(DECK)} aria-hidden="true">
        <span id="shoe-mouth" class="ov-deck-top" />
      </div>
      <div class="pk-center ov-board" style={at(BOARD)}>
        <Board view={view} cw={72} gap={8} />
      </div>
      <Pots pots={gathering ? gathering.pots : view.pots} />
      {gathering?.bets.map((b) => {
        const from = PLACES[b.place].bet;
        return (
          <div
            key={`gather-${gathering.key}-${b.id}`}
            class="pk-bet pk-gather"
            style={{ ...at(from), '--to-x': `${POT_CHIPS[0] - from[0]}px`, '--to-y': `${POT_CHIPS[1] - from[1]}px` }}
            aria-hidden="true"
          >
            <ChipStack amount={b.amount} size={32} max={6} denominations={POKER_DENOMINATIONS} />
          </div>
        );
      })}
      {message && (
        <div class="felt-message ov-message" style={at([CENTER[0], 440])}>
          <FitLine>{message}</FitLine>
        </div>
      )}

      {view.players.map((p) => (
        <OvalSeat key={p.id} p={p} place={placeOf(p, view, me)} view={view} mine={p.id === me} skew={skew} lit={lit} delays={delays.get(p.id)} gathering={!!gathering} reactions={reactions} onAct={p.id === me ? onAct : undefined} raise={raise} />
      ))}
      {PLACES.map((pl, i) =>
        taken.has(i) || i >= view.seats ? null : (
          <div key={`open-${i}`} class="seat-open ov-open" style={at(pl.plate)}>
            Open seat
          </div>
        ),
      )}
    </div>
  );
}

/**
 * A pot won on the wide table: pushed from the middle to the winner's spot, then into their chips.
 * If the last bets are still on their way in, it waits for them (decided once, as it appears, so
 * the push doesn't jump when they land).
 */
function OvalPrize({ amount, place, label, wait }: { amount: number; place: number; label: string; wait: boolean }) {
  const [delay] = useState(wait ? GATHER_MS : 0);
  const pl = PLACES[place];
  return (
    <div
      class="pk-bet pk-prize"
      style={{
        ...at(pl.bet),
        animationDelay: `${delay}ms`,
        '--from-x': `${POT_CHIPS[0] - pl.bet[0]}px`,
        '--from-y': `${POT_CHIPS[1] - pl.bet[1]}px`,
        '--to-x': `${pl.chips[0] - pl.bet[0]}px`,
        '--to-y': `${pl.chips[1] - pl.bet[1]}px`,
      }}
    >
      <PrizeStacks amount={amount} size={24} label={label} />
      <span class="stake-amount pk-prize-amount">+{money(amount)}</span>
    </div>
  );
}

function OvalSeat({
  p,
  place,
  view,
  mine,
  skew,
  lit,
  delays,
  gathering,
  reactions,
  onAct,
  raise,
}: {
  p: HoldemPlayerView;
  place: number;
  view: HoldemView;
  mine: boolean;
  skew: number;
  lit: Set<string> | null;
  delays?: [number, number];
  /** Bets are on their way into the pot: a pot won waits for them before it's pushed. */
  gathering: boolean;
  reactions: Reaction[];
  /** Yours only: your moves, for the check or call and bet or raise buttons over your cards. */
  onAct?: (c: PokerChoice) => void;
  raise?: [number, (to: number) => void];
}) {
  const turn = view.turn?.playerId === p.id;
  const advice = usePokerAdvice(view, p.id);
  const pl = PLACES[place];
  const state = stateLine(p, view, mine);
  const cw = mine ? 80 : 66;
  const [showName] = useShowTotals();
  return (
    <div class={`ov-seat${mine ? ' mine' : ''}${turn ? ' active' : ''}${p.folded ? ' folded' : ''}${p.won ? ' won' : ''}`}>
      <div class="ov-cards" style={at(pl.cards)}>
        <HoleCards cards={p.cards} cw={cw} dx={mine ? 44 : 30} lit={lit} delays={delays} toggle={mine} />
        {mine && p.best && view.street !== 'showdown' && showName && <span class="total-pill pk-best">{p.best.name}</span>}
      </div>
      {/* Your turn: check or call and bet or raise, over your cards; the dock keeps fold and the sizes. */}
      {mine && turn && onAct && raise && (
        <div class="ov-turn pk-me-act" style={at(MY_TURN)}>
          <TurnButtons view={view} me={p.id} to={raise[0]} onAct={onAct} advice={advice} />
        </div>
      )}
      {/* Their reactions and quick chat rise over their cards, inside the rail at every seat. */}
      <div class="ov-react" style={at(pl.cards)}>
        <Reactions list={reactions} playerId={p.id} />
      </div>
      {/* Their chips at the table, as stacks beside their cards. */}
      <div class="ov-chips" style={at(pl.chips)}>
        <BankStacks amount={p.stack} size={18} max={8} kinds={3} label={mine ? `Your chips: ${money(p.stack)}` : `${p.name}'s chips: ${money(p.stack)}`} />
      </div>
      {p.bet > 0 && (
        <div class="pk-bet" style={at(pl.bet)}>
          <ChipStack amount={p.bet} size={32} max={6} denominations={POKER_DENOMINATIONS} />
          <span class="stake-amount">{money(p.bet)}</span>
        </div>
      )}
      {/* The pot pushed to the winner: it slides over from the middle (once the last bets are in), then into their chips. */}
      {p.won && <OvalPrize key={`prize-${view.hand}`} amount={p.won} place={place} label={`${mine ? 'You win' : `${p.name} wins`} ${money(p.won)}`} wait={gathering} />}
      {view.button === p.seat && (
        <span class="pk-dealer-btn ov-btn" style={at(pl.button)} title="Dealer button">
          D
        </span>
      )}
      <div class={`seat ov-plate-spot${mine ? ' mine' : ''}${turn ? ' active' : ''}${p.folded ? ' folded' : ''}${p.won ? ' won' : ''}`} style={at(pl.plate)}>
        <div class="plate ov-plate">
          <span class={`plate-dot${p.connected ? '' : ' away'}`} />
          <span class="plate-name">
            <NameIcon emoji={p.emoji} />
            {p.name}
            {mine && <span class="plate-you"> (you)</span>}
            {p.npc && <NpcTag />}
          </span>
          <span class="plate-bank">{money(p.stack)}</span>
          {state && <span class={`plate-state${p.won ? ' pk-win' : ''}`}>{state}</span>}
          {/* Your win/loss tracker, along the foot of your plate, as at blackjack. */}
          {mine && <RecentResults list={p.recent} poker />}
          {turn && view.deadline && <Countdown deadline={view.deadline} skew={skew} bar />}
        </div>
      </div>
    </div>
  );
}

/* ─── Phone: the blackjack phone layout ─────────────────────────────────────
   The oval doesn't fit a phone held upright, so there the table is blackjack's zoomed-in view:
   the board and pot at the top, everyone else two to a row, and your seat at the bottom. */

function CompactHoldem({ view, me, skew, reactions, onReact, onAct, raise }: HoldemTableProps) {
  const mine = view.players.find((p) => p.id === me) ?? null;
  // Everyone else in order clockwise from you, as they sit around the oval on a wider screen.
  const others = view.players.filter((p) => p.id !== me).sort((a, b) => placeOf(a, view, me) - placeOf(b, view, me));
  const message = feltMessage(view, skew);
  const total = potTotal(view);
  const side = view.pots.slice(1).reduce((s, p) => s + p.amount, 0);
  const print = printFor(view);
  const delays = holeCardDelays(view);
  return (
    <div class="compact pk-compact">
      <div class="pk-c-top">
        <Board view={view} cw={52} gap={5} />
        {/* The deck, tucked beside the board: every card is dealt from it. */}
        <span class="pk-c-deck" aria-hidden="true">
          <span id="shoe-mouth" class="ov-deck-top" />
        </span>
      </div>
      <div class="c-message">
        {message ? (
          <FitLine>{message}</FitLine>
        ) : total > 0 ? (
          <span class="pk-c-pot">
            {/* Everything in the middle, bets not yet gathered in included: the phone shows no bets at the seats. */}
            <BankStacks amount={total - side} size={18} max={4} kinds={4} label={`Pot: ${money(total - side)}`} denominations={POKER_DENOMINATIONS} />
            <span>
              Pot {money(total - side)}
              {side > 0 && <span class="pk-c-side">, side pot {money(side)}</span>}
            </span>
          </span>
        ) : (
          <span class={`c-print${print.mono ? ' mono' : ''}`}>{print.lines[1]}</span>
        )}
      </div>

      <ul class="c-others" aria-label="Other players">
        {others.map((p) => (
          <MiniSeat key={p.id} p={p} view={view} skew={skew} delays={delays.get(p.id)} />
        ))}
      </ul>

      {/* Everyone else's reactions rise over the middle of the table, labelled with who sent them, as at blackjack. */}
      <div class="c-reaction-layer">
        {others.map((p) => (
          <Reactions key={p.id} list={reactions} playerId={p.id} label={p.name} />
        ))}
      </div>

      {mine && <MySeat p={mine} view={view} skew={skew} delays={delays.get(mine.id)} reactions={reactions} onReact={onReact} onAct={onAct} raise={raise} />}
    </div>
  );
}

/**
 * A hand's name short enough for a seat on the phone: the part before the comma ("Full house" for
 * "Full house, queens full of sevens"); the lit board cards show the rest.
 */
const shortHandName = (name: string) => name.split(',')[0];

function MiniSeat({ p, view, skew, delays }: { p: HoldemPlayerView; view: HoldemView; skew: number; delays?: [number, number] }) {
  const turn = view.turn?.playerId === p.id;
  const full = stateLine(p, view);
  const state = view.street === 'showdown' && !p.won && !p.folded && p.best ? shortHandName(full) : full;
  return (
    <li class={`mini-seat pk-mini${turn ? ' active' : ''}${p.folded ? ' folded' : ''}${p.won ? ' won' : ''}${p.connected ? '' : ' away'}`}>
      <div class="pk-mini-cards">
        {p.cards.length ? <HoleCards cards={p.cards} cw={p.cards.some((c) => !('hidden' in c)) ? 30 : 24} dx={p.cards.some((c) => !('hidden' in c)) ? 16 : 9} lit={null} delays={delays} /> : <span class="mini-empty pk-mini-empty" />}
      </div>
      <div class="mini-text">
        <span class="mini-name">
          <NameIcon emoji={p.emoji} />
          {p.name}
          {p.npc && <NpcTag />}
        </span>
        <span class="mini-bank">{money(p.stack)}</span>
        <span class="mini-detail">
          <span class={p.won ? 'mini-net up' : 'mini-dim'} title={full}>
            {state}
          </span>
        </span>
      </div>
      {view.button === p.seat && <span class="pk-dealer-btn small">D</span>}
      {turn && view.deadline && <Countdown deadline={view.deadline} skew={skew} bar />}
    </li>
  );
}

function MySeat({
  p,
  view,
  skew,
  delays,
  reactions,
  onReact,
  onAct,
  raise,
}: {
  p: HoldemPlayerView;
  view: HoldemView;
  skew: number;
  delays?: [number, number];
  reactions: Reaction[];
  onReact: (emoji: string) => void;
  onAct?: (c: PokerChoice) => void;
  raise?: [number, (to: number) => void];
}) {
  const turn = view.turn?.playerId === p.id;
  const advice = usePokerAdvice(view, p.id);
  // Your turn, with the moves to hand: check or call and bet or raise flank your bet, as hit and
  // stand do at blackjack; the dock keeps fold and the bet sizes.
  const acting = turn && onAct && raise;
  const lit = winningCards(view);
  const [showName] = useShowTotals();
  // Out of this hand (folded, sitting out, or just sat down): the empty spot where your cards would
  // be says why, so the line below doesn't say it again.
  const out = !p.cards.length && view.street !== 'waiting';
  const state = out ? '' : stateLine(p, view, true);
  return (
    <section class={`c-me pk-me${turn ? ' active' : ''}${p.folded ? ' folded' : ''}${p.won ? ' won' : ''}`} aria-label="Your seat">
      {/* A pot you won, in the middle of the table just above your seat, then raked down into it, as at blackjack. */}
      {p.won && (
        <div class="net-badge up" key={`prize-${view.hand}`}>
          <PrizeStacks amount={p.won} size={24} label={`You win ${money(p.won)}`} />
        </div>
      )}
      {/* Reactions from the top-right corner of your seat and quick chat from the top-left, as at blackjack. */}
      <ReactButton onReact={onReact} />
      <ChatButton onSay={onReact} />
      <HintButton />
      {/* Your win/loss tracker, centred on your seat's top border, as at blackjack. */}
      <RecentResults list={p.recent} poker />
      {/* What you're doing, at the top of your seat between the chat and reaction buttons, as at
          blackjack. On your turn the buttons say it all. */}
      {!acting && (state || p.bet > 0) && (
        <span class="c-me-state">
          {state}
          {p.bet > 0 && !p.last?.amount && <span class="c-me-wager">{state ? ' ' : 'Bet '}{money(p.bet)}</span>}
        </span>
      )}
      {view.button === p.seat && <span class="pk-dealer-btn pk-me-btn">D</span>}
      <div class="c-bank">
        <BankStacks amount={p.stack} size={20} max={8} kinds={3} label={`Your chips: ${money(p.stack)}`} />
      </div>
      {/* Laid out as blackjack's hands: the cards stand on the bottom of their space, and your hand's
          name overlaps their bottom edge, so the cards never move as it comes and goes. */}
      <div class="pk-me-cards">
        {p.cards.length ? (
          <div class="pk-me-hand">
            <HoleCards cards={p.cards} cw={76} dx={50} lit={lit} delays={delays} toggle />
            {/* At the showdown your hand's name always shows; before it, as Settings or a click on your cards says. */}
            {p.best && (showName || view.street === 'showdown') && <span class="total-pill pk-best">{p.best.name}</span>}
          </div>
        ) : (
          // Between hands the space is left empty for your cards; out of a hand, it says why.
          out && <span class="c-hands-empty">{p.folded ? 'Folded' : p.sittingOut ? 'Sitting out' : 'Dealt in next hand'}</span>
        )}
      </div>
      <div class={`c-me-row${acting ? ' turn' : ''}`}>
        {acting && (
          <div class="c-me-act pk-me-act">
            <TurnButtons view={view} me={p.id} to={raise[0]} onAct={onAct} advice={advice} only="call" />
          </div>
        )}
        {/* Your bet, pushed out in front of you: no circle to put it in, as on a poker table. */}
        {p.bet > 0 && (
          <div class="pk-me-bet" role="img" aria-label={`Your bet: ${money(p.bet)}`}>
            <ChipStack amount={p.bet} size={28} max={4} denominations={POKER_DENOMINATIONS} />
          </div>
        )}
        {acting && view.turn!.minTo !== null && view.turn!.minTo <= view.turn!.maxTo && (
          <div class="c-me-act pk-me-act">
            <TurnButtons view={view} me={p.id} to={raise[0]} onAct={onAct} advice={advice} only="raise" />
          </div>
        )}
      </div>
      {turn && view.deadline && <Countdown deadline={view.deadline} skew={skew} bar />}
      <Reactions list={reactions} playerId={p.id} />
    </section>
  );
}
