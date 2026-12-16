import { useEffect, useRef, useState } from 'preact/hooks';
import { BETS, type Bets, HARDWAYS, POINTS, type Point, edgeLabel, oddsStep, paysLabel } from '../../../shared/craps.ts';
import type { SeatBets } from '../roulette/Layout.tsx';
import { Die } from './Dice.tsx';

/**
 * The craps felt (docs/craps-plan.md, 5.7): one end of a real table. Across the top the six point
 * boxes, where Place bets go, Come and Don't Come bets travel and the puck marks the point; then
 * Don't Come and Come, the Field, Don't Pass and the Pass Line, each line bet with its odds beside
 * it. The proposition box (Hardways and one-roll bets) opens as a drawer on a phone and sits beside
 * the felt on a wide screen.
 *
 * Each place a finger can go is a target, named by the bet a chip there makes (`place6`,
 * `odds-pass`). A point box's strips are the odds behind your Come or Don't Come bet on its
 * number, so that's what a tap there adds; the bet itself gets there by travelling. Pressing
 * names the target above your thumb; lifting puts the chip down, and sliding off calls it off, as
 * on the roulette layout.
 */

const SAY: Record<Point, string> = { 4: '4', 5: '5', 6: 'SIX', 8: '8', 9: 'NINE', 10: '10' };

/** The bets whose chips show on a target: a strip shows the Come bet and its odds side by side. */
export function betsOn(target: string): string[] {
  const m = /^odds-(dont)?come(\d+)$/.exec(target);
  if (m) return [`${m[1] ?? ''}come${m[2]}`, target];
  return [target];
}

/** The target a bet's chips sit on: a Come bet on 6 sits in the 6 box's Come strip. */
export function targetOf(bet: string): string {
  const m = /^(dont)?come(\d+)$/.exec(bet);
  return m ? `odds-${bet}` : bet;
}

const short = (n: number) => (n >= 1000 ? `${n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)}k` : String(n));

/** Everyone's chips on a target: a little stack per seat for each bet on it, yours on top. */
function Chips({ target, seats }: { target: string; seats: SeatBets[] }) {
  const groups = betsOn(target)
    .map((id) => ({ id, on: seats.filter((s) => s.bets[id]).sort((a, b) => Number(a.mine) - Number(b.mine)) }))
    .filter((g) => g.on.length);
  if (!groups.length) return null;
  return (
    <span class="cp-chips">
      {groups.map((g, gi) => (
        // Odds sit offset beside the bet they back, as a dealer stacks them.
        <span key={g.id} class={`cp-group${gi ? ' odds' : ''}`} style={{ '--g': gi - (groups.length - 1) / 2 }}>
          {g.on.map((s, i) => (
            <span key={s.seat} class={`rl-chip${s.mine ? ' mine' : ''}${s.npc ? ' npc' : ''}`} data-seat={s.seat} style={{ '--i': i }}>
              {short(s.bets[g.id])}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

/** What pressing a target says: its name, what it pays and its edge, or why there's nothing to back yet. */
function describe(target: string, point: Point | null, mine: Bets): { title: string; line: string } {
  const m = /^odds-(dont)?come(\d+)$/.exec(target);
  if (m && !mine[`${m[1] ?? ''}come${m[2]}`]) {
    return { title: `${m[1] ? "Don't Come" : 'Come'} bets on ${m[2]}`, line: `They move here when ${m[2]} is thrown.` };
  }
  const b = BETS.get(target)!;
  if ((target === 'odds-pass' && !mine.pass) || (target === 'odds-dont' && !mine.dont)) {
    const line = target === 'odds-pass' ? 'Pass Line' : "Don't Pass";
    return { title: b.label, line: point ? `Put a ${line} bet down first. Odds go behind it.` : `Odds go behind your ${line} bet once there is a point.` };
  }
  const odds = b.kind === 'odds' || b.kind === 'lay';
  const step = odds ? oddsStep(target, point) : b.step;
  const steps = step > 1 ? ` Bet in $${step} steps.` : '';
  return { title: b.label, line: `Pays ${paysLabel(target, point)}. ${odds ? 'No house edge.' : `House edge ${edgeLabel(target)}.`}${steps}` };
}

export function Felt({
  seats,
  mine,
  point,
  onPlace,
  disabled,
  won,
  wide = false,
  corners,
  onRules,
}: {
  seats: SeatBets[];
  /** Your own bets, as you see them now, for what a strip or odds target can do. */
  mine: Bets;
  point: Point | null;
  /** A chip goes down on this target (or comes off it, with the eraser). */
  onPlace: (target: string) => void;
  /** Dice are out (or you're watching): nothing can be placed. */
  disabled: boolean;
  /** Targets with a winning bet on the last throw, to make them glow. */
  won: Set<string>;
  wide?: boolean;
  /** Quick chat and reactions, in the felt's two blank corners. */
  corners?: [preact.ComponentChildren, preact.ComponentChildren];
  /** Open the rules. */
  onRules?: () => void;
}) {
  const felt = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<{ target: string; x: number; y: number } | null>(null);
  const [propsOpen, setPropsOpen] = useState(false);
  const finger = useRef<number | null>(null);
  const fingers = useRef(new Set<number>());
  const called = useRef(false);

  // Chips go down on pointerup, so a touch's own default (a click, iPhone Safari's double-tap
  // zoom) is never wanted on the felt; the buttons on it keep theirs.
  useEffect(() => {
    const el = felt.current;
    if (!el) return;
    const end = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest('button')) return;
      if (e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchend', end, { passive: false });
    return () => el.removeEventListener('touchend', end);
  }, []);

  const targetAt = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-bet]');
    return el && felt.current?.contains(el) ? el.dataset.bet! : null;
  };
  const track = (e: PointerEvent) => {
    const target = targetAt(e);
    const box = felt.current!.getBoundingClientRect();
    setPressed(target ? { target, x: e.clientX - box.left, y: e.clientY - box.top } : null);
  };

  const spot = (target: string, cls: string, children: preact.ComponentChildren) => (
    <div
      key={target}
      class={`cp-spot ${cls}${pressed?.target === target ? ' on' : ''}${won.has(target) ? ' won' : ''}`}
      data-bet={target}
    >
      {children}
      <Chips target={target} seats={seats} />
    </div>
  );

  const props = (
    <div class="cp-props" aria-label="Proposition bets">
      <p class="cp-props-head">Hardways</p>
      <div class="cp-hardways">
        {HARDWAYS.map((n) =>
          spot(
            `hard${n}`,
            'cp-prop',
            <>
              <span class="cp-prop-dice">
                <Die face={n / 2} size={15} />
                <Die face={n / 2} size={15} />
              </span>
              <span class="cp-prop-pays">
                Hard {n} pays {paysLabel(`hard${n}`)}
              </span>
            </>,
          ),
        )}
      </div>
      <p class="cp-props-head">One roll</p>
      <div class="cp-oneroll">
        {/* Two to a row, so the whole box fits a phone's drawer. */}
        {spot(
          'any7',
          'cp-prop',
          <>
            <span class="cp-prop-name">Any 7</span>
            <span class="cp-prop-pays">pays {paysLabel('any7')}</span>
          </>,
        )}
        {spot(
          'anycraps',
          'cp-prop',
          <>
            <span class="cp-prop-name">Any craps</span>
            <span class="cp-prop-pays">pays {paysLabel('anycraps')}</span>
          </>,
        )}
        {(
          [
            ['aces', 1, 1],
            ['acedeuce', 1, 2],
            ['yo', 5, 6],
            ['twelve', 6, 6],
          ] as const
        ).map(([id, a, b]) =>
          spot(
            id,
            'cp-prop',
            <>
              <span class="cp-prop-dice">
                <Die face={a} size={15} />
                <Die face={b} size={15} />
              </span>
              <span class="cp-prop-pays">
                {BETS.get(id)!.label} pays {paysLabel(id)}
              </span>
            </>,
          ),
        )}
        {/* Split bets: what they cover here, what they pay when pressed (and in the rules). */}
        {spot(
          'horn',
          'cp-prop',
          <>
            <span class="cp-prop-name">Horn</span>
            <span class="cp-prop-pays">2, 3, 11 or 12</span>
          </>,
        )}
        {spot(
          'ce',
          'cp-prop',
          <>
            <span class="cp-prop-name">C and E</span>
            <span class="cp-prop-pays">Craps or 11</span>
          </>,
        )}
      </div>
    </div>
  );

  const peek = pressed ? describe(pressed.target, point, mine) : null;
  const propsUp = !wide && propsOpen;

  return (
    <div
      ref={felt}
      class={`cp-felt${wide ? ' wide' : ''}${disabled ? ' closed' : ''}${propsUp ? ' props-up' : ''}`}
      onPointerDown={(e) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        if ((e.target as HTMLElement).closest('button')) return;
        fingers.current.add(e.pointerId);
        if (fingers.current.size > 1) {
          called.current = true;
          setPressed(null);
          return;
        }
        finger.current = e.pointerId;
        called.current = false;
        felt.current!.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (disabled || called.current) return;
        if (e.pointerId === finger.current && felt.current!.hasPointerCapture(e.pointerId)) track(e);
        else if (e.pointerType === 'mouse') track(e);
      }}
      onPointerUp={(e) => {
        fingers.current.delete(e.pointerId);
        if (e.pointerId !== finger.current) return;
        finger.current = null;
        if (felt.current!.hasPointerCapture(e.pointerId)) felt.current!.releasePointerCapture(e.pointerId);
        const target = disabled || called.current ? null : targetAt(e);
        if (target) onPlace(target);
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
      <div class="cp-main">
        <div class="cp-boxes">
          {POINTS.map((n) => (
            <div key={n} class={`cp-box${point === n ? ' point' : ''}`}>
              {spot(`odds-dontcome${n}`, 'cp-strip dc', null)}
              {spot(
                `place${n}`,
                'cp-num',
                <>
                  <span class="cp-num-label">{SAY[n]}</span>
                  {point === n && <span class="cp-puck on">ON</span>}
                </>,
              )}
              {spot(`odds-come${n}`, 'cp-strip c', null)}
            </div>
          ))}
        </div>
        <div class="cp-row cp-come-row">
          {spot(
            'dontcome',
            'cp-dontcome',
            <>
              <span class="cp-label small">Don't Come</span>
              <span class="cp-bar">Bar 12</span>
              {point === null && <span class="cp-puck off">OFF</span>}
            </>,
          )}
          {spot('come', 'cp-come', <span class="cp-label big">Come</span>)}
        </div>
        {spot(
          'field',
          'cp-field',
          <>
            <span class="cp-field-numbers">
              <span class="double">2</span> 3 4 9 10 11 <span class="triple">12</span>
            </span>
            <span class="cp-label">Field</span>
            <span class="cp-field-note">2 pays double, 12 pays triple</span>
          </>,
        )}
        <div class="cp-row cp-line-row">
          {spot(
            'dont',
            'cp-dont',
            <>
              <span class="cp-label small">Don't Pass Bar</span>
              <span class="cp-bar">Bar 12</span>
            </>,
          )}
          {spot('odds-dont', `cp-odds${point ? '' : ' idle'}`, <span class="cp-label tiny">Lay odds</span>)}
        </div>
        <div class="cp-row cp-line-row">
          {spot('pass', 'cp-pass', <span class="cp-label big">Pass Line</span>)}
          {spot('odds-pass', `cp-odds${point ? '' : ' idle'}`, <span class="cp-label tiny">Odds</span>)}
        </div>
        {/* Under the felt: quick chat, the Props drawer (on a phone) and the rules, reactions. */}
        <div class="cp-corners">
          <div class="rl-corner-slot cp-corner cp-corner-start">{corners?.[0]}</div>
          <div class="cp-felt-buttons">
            {!wide && (
              <button type="button" class={`cp-props-tab${propsOpen ? ' open' : ''}`} onClick={() => setPropsOpen(!propsOpen)} aria-expanded={propsOpen}>
                {propsOpen ? 'Close props' : 'Props'}
              </button>
            )}
            {onRules && (
              <button type="button" class="cp-props-tab" onClick={onRules}>
                Rules
              </button>
            )}
          </div>
          <div class="rl-corner-slot cp-corner">{corners?.[1]}</div>
        </div>
      </div>
      {(wide || propsOpen) && <div class={`cp-props-wrap${wide ? '' : ' drawer'}`}>{props}</div>}

      {peek && pressed && (
        <div class="rl-peek cp-peek" style={{ left: `${Math.min(Math.max(pressed.x, 96), (felt.current?.clientWidth ?? 0) - 96)}px`, top: `${pressed.y}px` }} aria-live="polite">
          <strong>{peek.title}</strong>
          <span>{peek.line}</span>
        </div>
      )}
    </div>
  );
}
