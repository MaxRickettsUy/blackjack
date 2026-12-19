import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Bets, type RouletteView, betTotal, colourOf } from '../../../shared/roulette.ts';
import { money } from '../../format.ts';
import type { Reaction } from '../../net.ts';
import { ChipStack, POKER_DENOMINATIONS } from '../Chip.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../Emoji.tsx';
import { Layout, type SeatBets } from './Layout.tsx';
import { Wheel } from './Wheel.tsx';

/**
 * A roulette table (docs/casino-plan.md, 4.7): the last numbers and who's playing across the top,
 * then the layout with everyone's chips. On a phone the layout stands up, a small wheel sits by
 * the numbers, and while the ball rolls a big wheel covers the layout. On a wide screen the layout
 * lies across the table with the wheel at its end, beside zero, as at a casino, spinning in place.
 * Reactions and quick chat sit in the layout's blank corners and rise over its middle.
 */

/** How long the big wheel stays up after the ball lands, before the layout shows who won. */
const WHEEL_AFTER_LANDING = 2_400;

/**
 * When the winnings are paid, after the ball lands: once it has settled, and on a phone once the
 * big wheel has cleared. The payout sound plays with it (src/sound.ts).
 */
export const PAY_AFTER = 2_400;

/** One winning bet's payout on its way to the player who made it. */
interface Payout {
  key: string;
  /** Where it starts, on the winning spot, and how far it goes to reach the player's badge. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** What comes back, stake included, and what was won. */
  amount: number;
  won: number;
  npc: boolean;
  mine: boolean;
}

/**
 * The winnings once they're paid: each winning bet's return as a stack of chips on its spot,
 * headed for the badge of the player who made it. Measured from the page, so it finds the spot
 * and the badge wherever the layout put them.
 */
function usePayouts(view: RouletteView, me: string | null, area: { current: HTMLElement | null }, wrap: { current: HTMLElement | null }) {
  const [payouts, setPayouts] = useState<Payout[]>([]);
  useEffect(() => {
    setPayouts([]);
    if (view.phase !== 'landed') return;
    const t = setTimeout(() => {
      const box = wrap.current?.getBoundingClientRect();
      if (!box || !area.current) return;
      const list: Payout[] = [];
      for (const p of view.players) {
        const badge = area.current.querySelector(`.rl-player[data-seat="${p.seat}"]`)?.getBoundingClientRect();
        if (!badge) continue;
        for (const w of p.wins) {
          const spot = wrap.current!.querySelector(`[data-spot="${w.spot}"]`)?.getBoundingClientRect();
          if (!spot) continue;
          const x = spot.left + spot.width / 2 - box.left;
          const y = spot.top + spot.height / 2 - box.top;
          list.push({
            key: `${view.spin}-${p.id}-${w.spot}`,
            x,
            y,
            dx: badge.left + badge.width / 2 - box.left - x,
            dy: badge.top + badge.height / 2 - box.top - y,
            amount: w.back,
            won: w.back - (p.bets[w.spot] ?? 0),
            npc: p.npc,
            mine: p.id === me,
          });
        }
      }
      setPayouts(list);
    }, PAY_AFTER);
    return () => clearTimeout(t);
  }, [view.phase, view.spin]);
  return payouts;
}

/** Whether the board has room to lie across rather than stand up, and how tall its space is. */
function useBoardSpace(box: { current: HTMLElement | null }) {
  const [space, setSpace] = useState({ wide: false, height: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSpace({ wide: width >= 720 && width > height * 1.2, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return space;
}

export const colourName = (n: number) => ({ red: 'Red', black: 'Black', green: 'Zero' })[colourOf(n)];

/** What the wheel says underneath: no more bets, or the number that came in. */
function Call({ view, outcome }: { view: RouletteView; outcome: 'up' | 'down' | null }) {
  const n = view.phase === 'landed' ? view.result : null;
  return (
    <p class="rl-call" aria-live="polite">
      {view.phase === 'spinning' ? (
        'No more bets'
      ) : n !== null ? (
        <>
          <span class={`rl-dot big ${colourOf(n)}${outcome ? ` ${outcome}` : ''}`}>{n}</span>
          <span class="rl-call-word">{colourName(n)}</span>
        </>
      ) : (
        <span class="rl-call-quiet">Place your bets</span>
      )}
    </p>
  );
}

export function RouletteTable({
  view,
  me,
  mine,
  onPlace,
  canBet,
  reactions = [],
  onReact,
}: {
  view: RouletteView;
  /** Your player id, or null if you're watching. */
  me: string | null;
  /** Your chips as you're placing them (ahead of the server's view while it catches up). */
  mine: Bets | null;
  onPlace: (spot: string) => void;
  /** Chips can go down: betting is open and you haven't pressed Spin. */
  canBet: boolean;
  reactions?: Reaction[];
  /** Send a reaction or a line of quick chat; without it, there are no buttons. */
  onReact?: (emoji: string) => void;
}) {
  const area = useRef<HTMLElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const { wide, height } = useBoardSpace(wrap);
  const payouts = usePayouts(view, me, area, wrap);

  // The big wheel on a phone: up while the ball rolls, and for a moment after it lands. Someone
  // arriving after the ball has landed sees just the layout.
  const [stage, setStage] = useState(view.phase === 'spinning');
  useEffect(() => {
    if (view.phase === 'spinning') setStage(true);
    if (view.phase === 'betting') setStage(false);
    if (view.phase !== 'landed') return;
    const t = setTimeout(() => setStage(false), WHEEL_AFTER_LANDING);
    return () => clearTimeout(t);
  }, [view.phase, view.spin]);

  const seats: SeatBets[] = view.players.map((p) => ({ seat: p.seat, mine: p.id === me, npc: p.npc, bets: p.id === me && mine ? mine : p.bets }));
  const result = view.phase === 'landed' ? view.result : null;
  const wonSpots = useMemo(() => {
    if (result === null) return new Set<string>();
    return new Set(view.players.flatMap((p) => p.wins.map((w) => w.spot)));
  }, [view]);
  // The ring round the called number: green if your bets came out ahead on this spin, red if behind.
  const you = view.players.find((p) => p.id === me);
  const net = result !== null && you && betTotal(you.bets) > 0 ? you.lastNet : null;
  const outcome = net ? (net > 0 ? 'up' : 'down') : null;
  // Between spins the ball rests where it last landed.
  const resting = view.phase === 'spinning' ? null : (result ?? view.recent[0] ?? null);

  return (
    <section ref={area} class={`rl-table-area${wide ? ' wide' : ''}`} aria-label={`Roulette table ${view.code}`}>
      <div class="rl-head">
        {!wide && (
          <div class="rl-mini">
            <Wheel spinning={false} result={resting} size={40} />
          </div>
        )}
        <ol class="rl-recent" aria-label="Recent numbers, newest first">
          {view.recent.length === 0 && <li class="rl-recent-empty">No spins yet</li>}
          {view.recent.map((n, i) => (
            <li key={`${view.spin - i}`} class={`rl-dot ${colourOf(n)}${i === 0 ? ' latest' : ''}`}>
              {n}
            </li>
          ))}
        </ol>
      </div>
      <ul class="rl-players" aria-label="Players">
        {view.players.map((p) => {
          const you = p.id === me;
          const bets = you && mine ? mine : p.bets;
          const showNet = view.phase === 'landed' && p.lastNet !== null && betTotal(p.bets) > 0;
          return (
            <li key={p.id} class={`rl-player${you ? ' mine' : ''}${p.connected ? '' : ' away'}${p.ready && view.phase === 'betting' ? ' ready' : ''}`} data-seat={p.seat} title={p.name}>
              <span class="rl-swatch" />
              <span class="rl-player-name">
                <NameIcon emoji={p.emoji} />
                {you ? 'You' : p.name}
              </span>
              {showNet ? (
                <span class={`rl-player-bet ${p.lastNet! > 0 ? 'up' : p.lastNet! < 0 ? 'down' : ''}`}>{money(p.lastNet!, { sign: true })}</span>
              ) : (
                betTotal(bets) > 0 && <span class="rl-player-bet">{money(betTotal(bets))}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div ref={wrap} class={`rl-board-wrap${wide ? ' wide' : ''}`}>
        {wide && (
          <div class="rl-side-wheel">
            <Wheel spinning={view.phase === 'spinning'} result={resting} size={Math.max(150, Math.min(280, height - 90))} />
            <Call view={view} outcome={outcome} />
          </div>
        )}
        <Layout
          seats={seats}
          onPlace={onPlace}
          disabled={!canBet}
          result={result}
          wonSpots={wonSpots}
          wide={wide}
          corners={wide && onReact ? [<ChatButton key="chat" onSay={onReact} />, <ReactButton key="react" onReact={onReact} />] : undefined}
        />
        {/* The winnings, from each winning spot to the badge of whoever bet it, as at the other games. */}
        <div class="rl-payouts" aria-hidden="true">
          {payouts.map((p) => (
            <div key={p.key} class={`rl-payout${p.npc ? ' npc' : ''}`} style={{ left: `${p.x}px`, top: `${p.y}px`, '--to-x': `${p.dx}px`, '--to-y': `${p.dy}px` }}>
              <ChipStack amount={p.amount} size={24} max={6} denominations={POKER_DENOMINATIONS} />
              {p.mine && <span class="rl-payout-amount">+{money(p.won)}</span>}
            </div>
          ))}
        </div>
        {/* Everyone's reactions rise over the middle of the layout, with who sent them. */}
        <div class="rl-reaction-layer">
          {view.players.map((p) => (
            <Reactions key={p.id} list={reactions} playerId={p.id} label={p.id === me ? 'You' : p.name} />
          ))}
        </div>
        {!wide && stage && (
          <div class={`rl-stage${view.phase === 'landed' ? ' landed' : ''}`}>
            <Wheel spinning={view.phase === 'spinning'} result={result} size={Math.min(300, innerWidth - 64, innerHeight - 320)} />
            <Call view={view} outcome={outcome} />
          </div>
        )}
      </div>
      {!wide && onReact && (
        <div class="rl-corners">
          <ChatButton onSay={onReact} />
          <ReactButton onReact={onReact} />
        </div>
      )}
    </section>
  );
}
