import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Bets, type RouletteView, betTotal, colourOf } from '../../../shared/roulette.ts';
import { money } from '../../format.ts';
import { NameIcon } from '../Emoji.tsx';
import { Layout, type SeatBets } from './Layout.tsx';
import { Wheel } from './Wheel.tsx';

/**
 * A roulette table (docs/casino-plan.md, 4.7): the small wheel, the last numbers and who's
 * playing across the top; the layout with everyone's chips; and, while the ball rolls, the big
 * wheel over the layout. The layout stands up on a phone and lies across a wide screen.
 */

/** How long the big wheel stays up after the ball lands, before the layout shows who won. */
const WHEEL_AFTER_LANDING = 2_400;

/** True while the board has room to lie across rather than stand up. */
function useWide(box: { current: HTMLElement | null }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setWide(width >= 720 && width > height * 1.2);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return wide;
}

export const colourName = (n: number) => ({ red: 'Red', black: 'Black', green: 'Zero' })[colourOf(n)];

export function RouletteTable({
  view,
  me,
  mine,
  onPlace,
  canBet,
}: {
  view: RouletteView;
  /** Your player id, or null if you're watching. */
  me: string | null;
  /** Your chips as you're placing them (ahead of the server's view while it catches up). */
  mine: Bets | null;
  onPlace: (spot: string) => void;
  /** Chips can go down: betting is open and you haven't pressed Spin. */
  canBet: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const wide = useWide(wrap);

  // The big wheel: up while the ball rolls, and for a moment after it lands. Someone arriving
  // after the ball has landed sees just the layout.
  const [stage, setStage] = useState(view.phase === 'spinning');
  useEffect(() => {
    if (view.phase === 'spinning') setStage(true);
    if (view.phase === 'betting') setStage(false);
    if (view.phase !== 'landed') return;
    const t = setTimeout(() => setStage(false), WHEEL_AFTER_LANDING);
    return () => clearTimeout(t);
  }, [view.phase, view.spin]);

  const seats: SeatBets[] = view.players.map((p) => ({ seat: p.seat, mine: p.id === me, bets: p.id === me && mine ? mine : p.bets }));
  const result = view.phase === 'landed' ? view.result : null;
  const wonSpots = useMemo(() => {
    if (result === null) return new Set<string>();
    return new Set(view.players.flatMap((p) => p.wins.map((w) => w.spot)));
  }, [view]);
  const last = view.recent[0] ?? null;

  return (
    <section class="rl-table-area" aria-label={`Roulette table ${view.code}`}>
      <div class="rl-head">
        <div class="rl-mini">
          <Wheel spinning={false} result={view.phase === 'spinning' ? null : last} size={52} />
        </div>
        <div class="rl-head-rows">
          <ol class="rl-recent" aria-label="Recent numbers, newest first">
            {view.recent.length === 0 && <li class="rl-recent-empty">No spins yet</li>}
            {view.recent.map((n, i) => (
              <li key={`${view.spin - i}`} class={`rl-dot ${colourOf(n)}${i === 0 ? ' latest' : ''}`}>
                {n}
              </li>
            ))}
          </ol>
          <ul class="rl-players" aria-label="Players">
            {view.players.map((p) => {
              const you = p.id === me;
              const bets = you && mine ? mine : p.bets;
              const showNet = view.phase === 'landed' && p.lastNet !== null && betTotal(p.bets) > 0;
              return (
                <li key={p.id} class={`rl-player${you ? ' mine' : ''}${p.connected ? '' : ' away'}${p.ready && view.phase === 'betting' ? ' ready' : ''}`} data-seat={p.seat}>
                  <span class="rl-swatch" />
                  <NameIcon emoji={p.emoji} />
                  {you ? 'You' : p.name}
                  {showNet ? (
                    <span class={`rl-player-bet ${p.lastNet! > 0 ? 'up' : p.lastNet! < 0 ? 'down' : ''}`}>{money(p.lastNet!, { sign: true })}</span>
                  ) : (
                    <span class="rl-player-bet">{betTotal(bets) ? money(betTotal(bets)) : '–'}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div ref={wrap} class={`rl-board-wrap${wide ? ' wide' : ''}`}>
        <Layout seats={seats} onPlace={onPlace} disabled={!canBet} result={result} wonSpots={wonSpots} wide={wide} />
        {stage && (
          <div class={`rl-stage${view.phase === 'landed' ? ' landed' : ''}`}>
            <Wheel spinning={view.phase === 'spinning'} result={result} size={Math.min(300, innerWidth - 64, innerHeight - 320)} />
            <p class="rl-call" aria-live="polite">
              {result === null ? (
                'No more bets'
              ) : (
                <>
                  <span class={`rl-dot big ${colourOf(result)}`}>{result}</span>
                  <span class="rl-call-word">{colourName(result)}</span>
                </>
              )}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
