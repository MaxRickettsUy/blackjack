import { useEffect, useRef, useState } from 'preact/hooks';
import { type Bets, SPOTS, type Spot, colourOf } from '../../../shared/roulette.ts';

/**
 * Where something sits on the board, in the upright layout's grid lines (five columns: three of
 * numbers, the dozens and the even-money bets; fourteen rows: zero, twelve of numbers, the 2:1
 * boxes). Lying wide, the board is the same turned a quarter: the upright rows run across, and
 * the number columns stack with 3, 6, 9… on top, as a real layout looks from the dealer's side.
 */
function area(wide: boolean, c0: number, c1: number, r0: number, r1: number) {
  if (!wide) return { gridColumn: `${c0} / ${c1}`, gridRow: `${r0} / ${r1}` };
  const row = (line: number) => (line <= 4 ? 5 - line : line);
  const [a, b] = c1 <= 4 ? [row(c1), row(c0)] : [c0, c1];
  return { gridColumn: `${r0} / ${r1}`, gridRow: `${a} / ${b}` };
}

/**
 * The betting layout, standing upright for a phone (docs/casino-plan.md, 4.7): zero at the top,
 * twelve rows of three, the columns' 2:1 boxes at the foot, and the dozens and even-money bets
 * down the right. Splits, streets, corners and six lines sit on the lines between numbers, in
 * targets drawn wider than the lines so a thumb can find them.
 *
 * Pressing anywhere lights the numbers that spot covers and names it above your thumb; sliding
 * moves to whatever is under it now, and lifting puts the chip down. Slide off the layout to
 * change your mind.
 */

/** Whose chips are where: each seat's bets, and whether they're yours or a house NPC's. */
export interface SeatBets {
  seat: number;
  mine: boolean;
  /** A house NPC: their chips are drawn faded, so people's stand out. */
  npc?: boolean;
  bets: Bets;
}

/** Where a spot's chips sit, in number-grid units: x from 0 to 3 across, y from -1 (zero) to 13 (columns). */
function place(spot: Spot): { x: number; y: number } | null {
  const [lo] = [...spot.numbers].sort((a, b) => a - b);
  const col = (n: number) => (n - 1) % 3;
  const row = (n: number) => Math.floor((n - 1) / 3);
  const id = spot.id;
  switch (spot.kind) {
    case 'straight':
      return lo === 0 ? { x: 1.5, y: -0.5 } : { x: col(lo) + 0.5, y: row(lo) + 0.5 };
    case 'split': {
      if (lo === 0) return { x: spot.numbers[1] - 0.5, y: 0 };
      const hi = spot.numbers[1];
      return hi - lo === 1 ? { x: col(lo) + 1, y: row(lo) + 0.5 } : { x: col(lo) + 0.5, y: row(lo) + 1 };
    }
    case 'street':
      return { x: 0, y: row(lo) + 0.5 };
    case 'line':
      return { x: 0, y: row(lo) + 1 };
    case 'corner':
      return { x: col(lo) + 1, y: row(lo) + 1 };
    case 'trio':
      return { x: id === 't0-1-2' ? 1 : 2, y: 0 };
    case 'first-four':
      return { x: 0, y: 0 };
    case 'column':
      return { x: Number(id.slice(3)) - 0.5, y: 12.5 };
    default:
      return null; // dozens and even money sit in their own boxes
  }
}

/** The kind of target a line spot gets: on a vertical line, a horizontal one, or where two cross. */
function zoneShape(at: { x: number; y: number }): 'v' | 'h' | 'x' {
  const onV = Number.isInteger(at.x);
  const onH = Number.isInteger(at.y);
  return onV && onH ? 'x' : onV ? 'v' : 'h';
}

const LINE_SPOTS = [...SPOTS.values()].filter((s) => !['straight', 'column', 'dozen', 'even-money'].includes(s.kind));

/** The six even-money boxes, top to bottom, and the dozens. */
const SIDE = ['low', 'even', 'red', 'black', 'odd', 'high'];
const DOZENS = ['d1', 'd2', 'd3'];

const short = (n: number) => (n >= 1000 ? `${n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)}k` : String(n));

/** Everyone's chips on one spot: a small stack per seat, yours on top. */
function Chips({ id, seats }: { id: string; seats: SeatBets[] }) {
  const on = seats.filter((s) => s.bets[id]).sort((a, b) => Number(a.mine) - Number(b.mine));
  if (on.length === 0) return null;
  return (
    <span class="rl-chips">
      {on.map((s, i) => (
        <span key={s.seat} class={`rl-chip${s.mine ? ' mine' : ''}${s.npc ? ' npc' : ''}`} data-seat={s.seat} style={{ '--i': i }}>
          {short(s.bets[id])}
        </span>
      ))}
    </span>
  );
}

export function Layout({
  seats,
  onPlace,
  disabled,
  result,
  wonSpots,
  outcome = null,
  wide = false,
  corners,
}: {
  seats: SeatBets[];
  /** A chip goes down on this spot (or comes off it, with the eraser). */
  onPlace: (spot: string) => void;
  /** Bets are closed: nothing can be placed, and nothing lights up. */
  disabled: boolean;
  /** The last number, marked on the layout until the next spin. */
  result: number | null;
  /** Spots that won this spin, to make them glow. */
  wonSpots: Set<string>;
  /** How your bets did on this spin, for the ring round the number: green up, red down, brass otherwise. */
  outcome?: 'up' | 'down' | null;
  /** Lying across a wide screen rather than standing up. */
  wide?: boolean;
  /** What sits in the two blank corners: beside (or under) zero, and past the 2:1 boxes. */
  corners?: [preact.ComponentChildren, preact.ComponentChildren];
}) {
  const board = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<{ spot: string; x: number; y: number } | null>(null);
  // The finger placing a chip. A second finger landing (a pinch, a fumble) calls the press off:
  // nothing goes down until every finger has lifted and a fresh one presses.
  const finger = useRef<number | null>(null);
  const fingers = useRef(new Set<number>());
  const called = useRef(false);

  // Chips go down on pointerup, so a touch's own default on the layout, a click or iPhone Safari's
  // double-tap zoom (which ignores touch-action here), is never wanted: it's cancelled as the touch
  // ends. The buttons in the corners keep theirs, as they need their click.
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const end = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest('.rl-corner-slot')) return;
      if (e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchend', end, { passive: false });
    return () => el.removeEventListener('touchend', end);
  }, []);

  const spotAt = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-spot]');
    return el && board.current?.contains(el) ? el.dataset.spot! : null;
  };
  const track = (e: PointerEvent) => {
    const spot = spotAt(e);
    const box = board.current!.getBoundingClientRect();
    setPressed(spot ? { spot, x: e.clientX - box.left, y: e.clientY - box.top } : null);
  };

  const lit = pressed ? new Set(SPOTS.get(pressed.spot)!.numbers) : null;
  const pressedSpot = pressed ? SPOTS.get(pressed.spot)! : null;

  const cell = (id: string, cls: string, style: Record<string, string | number>, label: preact.ComponentChildren, extra = '') => {
    const n = id.startsWith('n') ? Number(id.slice(1)) : null;
    const on = n !== null ? !!lit?.has(n) : pressed?.spot === id;
    return (
      <div
        key={id}
        class={`rl-cell ${cls}${on ? ' lit' : ''}${n !== null && n === result ? ` hit${outcome ? ` ${outcome}` : ''}` : ''}${wonSpots.has(id) ? ' won' : ''}${extra}`}
        style={style}
        data-spot={id}
      >
        <span class="rl-cell-label">{label}</span>
        <Chips id={id} seats={seats} />
      </div>
    );
  };

  return (
    <div
      ref={board}
      class={`rl-board${wide ? ' wide' : ''}${disabled ? ' closed' : ''}${pressed ? ' pressing' : ''}${result !== null ? ' settled' : ''}`}
      onPointerDown={(e) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        // The buttons in the corners are their own: pressing them places nothing.
        if ((e.target as HTMLElement).closest('.rl-corner-slot')) return;
        fingers.current.add(e.pointerId);
        if (fingers.current.size > 1) {
          called.current = true;
          setPressed(null);
          return;
        }
        finger.current = e.pointerId;
        called.current = false;
        board.current!.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (disabled || called.current) return;
        if (e.pointerId === finger.current && board.current!.hasPointerCapture(e.pointerId)) track(e);
        else if (e.pointerType === 'mouse') track(e);
      }}
      onPointerUp={(e) => {
        fingers.current.delete(e.pointerId);
        if (e.pointerId !== finger.current) return;
        finger.current = null;
        if (board.current!.hasPointerCapture(e.pointerId)) board.current!.releasePointerCapture(e.pointerId);
        const spot = disabled || called.current ? null : spotAt(e);
        if (spot) onPlace(spot);
        if (e.pointerType !== 'mouse') setPressed(null);
      }}
      onPointerCancel={(e) => {
        fingers.current.delete(e.pointerId);
        if (e.pointerId === finger.current) finger.current = null;
        setPressed(null);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setPressed(null);
      }}
    >
      {cell('n0', 'rl-zero', area(wide, 1, 4, 1, 2), '0', ' green')}
      {Array.from({ length: 36 }, (_, i) => {
        const n = i + 1;
        const [c, r] = [(i % 3) + 1, Math.floor(i / 3) + 2];
        return cell(`n${n}`, `rl-num ${colourOf(n)}`, area(wide, c, c + 1, r, r + 1), n);
      })}
      {[1, 2, 3].map((c) => cell(`col${c}`, 'rl-out rl-col', area(wide, c, c + 1, 14, 15), '2:1'))}
      {DOZENS.map((id, i) => cell(id, 'rl-out rl-dozen', area(wide, 4, 5, i * 4 + 2, i * 4 + 6), ['1st 12', '2nd 12', '3rd 12'][i]))}
      {SIDE.map((id, i) =>
        cell(
          id,
          `rl-out rl-even${id === 'red' || id === 'black' ? ` rl-diamond ${id}` : ''}`,
          area(wide, 5, 6, i * 2 + 2, i * 2 + 4),
          id === 'red' || id === 'black' ? <span class="rl-gem" /> : SPOTS.get(id)!.label,
        ),
      )}
      {/* The corners beside zero and the 2:1 boxes are plain felt. */}
      <div class="rl-blank rl-corner-zero" style={area(wide, 4, 6, 1, 2)}>
        {corners?.[0] && <div class="rl-corner-slot">{corners[0]}</div>}
      </div>
      <div class="rl-blank rl-corner-end" style={area(wide, 4, 6, 14, 15)}>
        {corners?.[1] && <div class="rl-corner-slot">{corners[1]}</div>}
      </div>

      {/* The line bets, over the numbers: their own targets, and their chips. */}
      <div class="rl-zones">
        {LINE_SPOTS.map((s) => {
          const at = place(s)!;
          // Turned a quarter when wide: a line across the upright board runs up and down.
          const upright = zoneShape(at);
          const shape = wide ? ({ v: 'h', h: 'v', x: 'x' } as const)[upright] : upright;
          const pos = wide ? { left: `${((at.y + 1) / 13) * 100}%`, top: `${((3 - at.x) / 3) * 100}%` } : { left: `${(at.x / 3) * 100}%`, top: `${((at.y + 1) / 13) * 100}%` };
          return (
            <div
              key={s.id}
              class={`rl-zone ${shape}${pressed?.spot === s.id ? ' on' : ''}${wonSpots.has(s.id) ? ' won' : ''}${s.kind === 'street' || s.kind === 'line' || s.id === 'f' ? ' edge' : ''}`}
              style={pos}
              data-spot={s.id}
            >
              <Chips id={s.id} seats={seats} />
            </div>
          );
        })}
      </div>

      {pressedSpot && pressed && (
        // Kept clear of the board's edges, so the label never runs off a phone.
        <div class="rl-peek" style={{ left: `${Math.min(Math.max(pressed.x, 72), (board.current?.clientWidth ?? 0) - 72)}px`, top: `${pressed.y}px` }} aria-live="polite">
          <strong>{pressedSpot.kind === 'straight' ? `Straight ${pressedSpot.label}` : pressedSpot.label}</strong>
          <span>pays {pressedSpot.pays} to 1</span>
        </div>
      )}
    </div>
  );
}
