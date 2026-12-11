import { useRef, useState } from 'preact/hooks';
import { type Bets, SPOTS, type Spot, colourOf } from '../../../shared/roulette.ts';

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

/** Whose chips are where: each seat's bets, and whether they're yours. */
export interface SeatBets {
  seat: number;
  mine: boolean;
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
        <span key={s.seat} class={`rl-chip${s.mine ? ' mine' : ''}`} data-seat={s.seat} style={{ '--i': i }}>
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
}) {
  const board = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<{ spot: string; x: number; y: number } | null>(null);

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
        class={`rl-cell ${cls}${on ? ' lit' : ''}${n !== null && n === result ? ' hit' : ''}${wonSpots.has(id) ? ' won' : ''}${extra}`}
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
      class={`rl-board${disabled ? ' closed' : ''}${pressed ? ' pressing' : ''}${result !== null ? ' settled' : ''}`}
      onPointerDown={(e) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        board.current!.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (!disabled && board.current!.hasPointerCapture(e.pointerId)) track(e);
        else if (!disabled && e.pointerType === 'mouse') track(e);
      }}
      onPointerUp={(e) => {
        if (disabled || !board.current!.hasPointerCapture(e.pointerId)) return;
        const spot = spotAt(e);
        board.current!.releasePointerCapture(e.pointerId);
        if (spot) onPlace(spot);
        if (e.pointerType !== 'mouse') setPressed(null);
      }}
      onPointerCancel={() => setPressed(null)}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setPressed(null);
      }}
    >
      {cell('n0', 'rl-zero', { gridColumn: '1 / 4', gridRow: '1' }, '0', ' green')}
      {Array.from({ length: 36 }, (_, i) => {
        const n = i + 1;
        return cell(`n${n}`, `rl-num ${colourOf(n)}`, { gridColumn: String((i % 3) + 1), gridRow: String(Math.floor(i / 3) + 2) }, n);
      })}
      {[1, 2, 3].map((c) => cell(`col${c}`, 'rl-out rl-col', { gridColumn: String(c), gridRow: '14' }, '2:1'))}
      {DOZENS.map((id, i) =>
        cell(id, 'rl-out rl-dozen', { gridColumn: '4', gridRow: `${i * 4 + 2} / span 4` }, ['1st 12', '2nd 12', '3rd 12'][i]),
      )}
      {SIDE.map((id, i) =>
        cell(
          id,
          `rl-out rl-even${id === 'red' || id === 'black' ? ` rl-diamond ${id}` : ''}`,
          { gridColumn: '5', gridRow: `${i * 2 + 2} / span 2` },
          id === 'red' || id === 'black' ? <span class="rl-gem" /> : SPOTS.get(id)!.label,
        ),
      )}
      {/* The corners beside zero and the 2:1 boxes are plain felt. */}
      <div class="rl-blank" style={{ gridColumn: '4 / 6', gridRow: '1' }} />
      <div class="rl-blank" style={{ gridColumn: '4 / 6', gridRow: '14' }} />

      {/* The line bets, over the numbers: their own targets, and their chips. */}
      <div class="rl-zones">
        {LINE_SPOTS.map((s) => {
          const at = place(s)!;
          const shape = zoneShape(at);
          return (
            <div
              key={s.id}
              class={`rl-zone ${shape}${pressed?.spot === s.id ? ' on' : ''}${wonSpots.has(s.id) ? ' won' : ''}${s.kind === 'street' || s.kind === 'line' || s.id === 'f' ? ' edge' : ''}`}
              style={{ left: `${(at.x / 3) * 100}%`, top: `${((at.y + 1) / 13) * 100}%` }}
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
