import { useEffect, useRef, useState } from 'preact/hooks';
import { BUYBACK_MAX, BUYBACK_NAMES, BUYBACKS_PER_DAY, type BuybackMove, type BuybackView } from '../../shared/buyback.ts';
import { money } from '../format.ts';
import { useBuybacksLeft } from '../net.ts';
import { playChipRiffle } from '../sound.ts';
import { PlayingCard } from './Card.tsx';

/**
 * The buyback mini games' screens. Every result comes from the server (server/buyback.ts); the
 * wheel and the chip drop arrive already decided and are animated to land on it, the scratch card
 * and high–low reveal one step at a time as the server answers each move.
 */

const short = (n: number) => (n >= 1000 ? `$${n / 1000}k` : `$${n}`);

/**
 * Every game's way to a buyback once you're broke: the button, saying how many are left today
 * once you've had one, or that they're used up until tomorrow.
 */
export function BuybackButton({ onClick }: { onClick?: () => void }) {
  const left = useBuybacksLeft();
  if (left === 0)
    return (
      <button type="button" class="btn primary" disabled>
        No buybacks left today: {BUYBACKS_PER_DAY} more tomorrow
      </button>
    );
  return (
    <button type="button" class="btn primary" onClick={onClick}>
      Play for a buyback and win up to {money(BUYBACK_MAX)}
      {left < BUYBACKS_PER_DAY && ` (${left} left today)`}
    </button>
  );
}

/** Prize wheel: spins several turns and eases to a stop on the server's segment. */
function Wheel({ view, onDone }: { view: Extract<BuybackView, { game: 'wheel' }>; onDone: () => void }) {
  const n = view.segments.length;
  const step = 360 / n;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    // Land the middle of the winning segment under the pointer at the top, after five full turns.
    const t = setTimeout(() => setTurn(360 * 5 - (view.result * step + step / 2)), 60);
    const done = setTimeout(onDone, 4300);
    return () => {
      clearTimeout(t);
      clearTimeout(done);
    };
  }, []);
  const r = 120;
  const arc = (i: number) => {
    const a0 = ((i * step - 90) * Math.PI) / 180;
    const a1 = (((i + 1) * step - 90) * Math.PI) / 180;
    return `M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`;
  };
  return (
    <div class="bb-wheel">
      <svg viewBox="-130 -136 260 266" aria-hidden="true">
        <g class="bb-wheel-spin" style={{ transform: `rotate(${turn}deg)` }}>
          {view.segments.map((v, i) => (
            <g key={i}>
              <path d={arc(i)} class={`bb-seg ${i % 2 ? 'b' : 'a'}${v >= 1000 ? ' top' : ''}`} />
              <text class="bb-seg-label" transform={`rotate(${i * step + step / 2}) translate(0 -${r * 0.68})`} text-anchor="middle" dominant-baseline="middle">
                {short(v)}
              </text>
            </g>
          ))}
          <circle r="18" class="bb-hub" />
        </g>
        <path d="M-11 -134 L11 -134 L0 -112 Z" class="bb-pointer" />
      </svg>
    </div>
  );
}

/** Chip drop: the chip bounces down the pegs along the server's path into its slot. */
function Plinko({ view, onDone }: { view: Extract<BuybackView, { game: 'plinko' }>; onDone: () => void }) {
  const chip = useRef<SVGCircleElement>(null);
  const s = 28; // spacing between pegs and slots
  const rowH = 30;
  const cx = 0;
  const top = 16;
  const slot = view.path.reduce((a, b) => a + b, 0);
  useEffect(() => {
    // Where the chip is after each bounce: right steps minus left steps, half a spacing each.
    let rights = 0;
    const frames: Keyframe[] = [{ transform: `translate(${cx}px, 0px)` }];
    view.path.forEach((b, r) => {
      rights += b;
      const x = cx + (2 * rights - (r + 1)) * (s / 2);
      const y = top + (r + 1) * rowH;
      frames.push({ transform: `translate(${x}px, ${y - 6}px)`, offset: (r + 0.6) / (view.rows + 1) });
      frames.push({ transform: `translate(${x}px, ${y}px)`, offset: (r + 1) / (view.rows + 1) });
    });
    const end = top + (view.rows + 1) * rowH;
    frames.push({ transform: `translate(${cx + (slot - view.rows / 2) * s}px, ${end}px)` });
    const anim = chip.current?.animate(frames, { duration: 2800, easing: 'linear', fill: 'forwards' });
    const t = setTimeout(onDone, 2900);
    return () => {
      anim?.cancel();
      clearTimeout(t);
    };
  }, []);
  const width = (view.rows + 1) * s;
  const end = top + (view.rows + 1) * rowH;
  return (
    <div class="bb-plinko">
      <svg viewBox={`${-width / 2 - 6} -6 ${width + 12} ${end + 40}`} aria-hidden="true">
        {Array.from({ length: view.rows }, (_, r) =>
          Array.from({ length: r + 2 }, (_, j) => (
            <circle key={`${r}-${j}`} class="bb-peg" r="3" cx={cx + (j - (r + 1) / 2) * s} cy={top + (r + 1) * rowH - rowH / 2} />
          )),
        )}
        {view.slots.map((v, k) => (
          <g key={k} transform={`translate(${cx + (k - view.rows / 2) * s} ${end + 14})`}>
            <rect x={-s / 2 + 1} y="-12" width={s - 2} height="26" rx="4" class={`bb-slot${v >= 1000 ? ' top' : ''}`} />
            <text class="bb-slot-label" text-anchor="middle" dominant-baseline="middle" y="1">
              {short(v)}
            </text>
          </g>
        ))}
        <circle ref={chip} class="bb-chip" r="8" cx="0" cy="0" />
      </svg>
    </div>
  );
}

/** Scratch card: nine covered panels; click three to reveal them, and keep the best. */
function Scratch({ view, move }: { view: Extract<BuybackView, { game: 'scratch' }>; move: (m: BuybackMove) => void }) {
  const best = view.done && view.payout !== null ? view.payout : null;
  return (
    <div class="bb-scratch">
      {view.cells.map((v, i) => {
        const picked = view.picks.includes(i);
        return (
          <button
            key={i}
            type="button"
            class={`bb-panel${v === null ? ' covered' : ''}${picked ? ' picked' : ''}${view.done && !picked ? ' dim' : ''}${picked && v === best ? ' best' : ''}`}
            disabled={view.done || v !== null}
            onClick={() => move({ kind: 'scratch', cell: i })}
            aria-label={v === null ? 'Reveal this panel' : money(v)}
          >
            {v === null ? '?' : short(v)}
          </button>
        );
      })}
    </div>
  );
}

/** High-low: guess the next card; each right guess climbs the ladder; cash out whenever. */
function HighLow({ view, move }: { view: Extract<BuybackView, { game: 'highlow' }>; move: (m: BuybackMove) => void }) {
  const note = view.last === 'right' ? 'Right!' : view.last === 'wrong' ? 'Wrong guess' : view.last === 'tie' ? 'Same rank: guess again' : 'Higher or lower than this card?';
  return (
    <div class="bb-highlow">
      <div class="bb-hl-main">
        <div class="bb-hl-card" style={{ '--cw': '96px' }}>
          <PlayingCard key={view.card.id} card={view.card} style={{ left: 0, top: 0 }} />
        </div>
        <ol class="bb-ladder" aria-label="Prize ladder">
          {[...view.ladder].reverse().map((v, i) => {
            const at = view.ladder.length - 1 - i;
            return (
              <li key={v} class={`${at === view.step ? 'at' : ''}${at < view.step ? ' passed' : ''}`}>
                {money(v)}
              </li>
            );
          })}
        </ol>
      </div>
      <p class={`bb-hl-note ${view.last ?? ''}`}>{note}</p>
      {!view.done && (
        <div class="bb-hl-actions">
          <button type="button" class="btn primary" onClick={() => move({ kind: 'guess', higher: false })}>
            Lower
          </button>
          <button type="button" class="btn primary" onClick={() => move({ kind: 'guess', higher: true })}>
            Higher
          </button>
          <button type="button" class="btn ghost" onClick={() => move({ kind: 'cashout' })}>
            Cash out {money(view.ladder[view.step])}
          </button>
        </div>
      )}
    </div>
  );
}

export function BuybackModal({
  view,
  onMove,
  onCollect,
  kicker = 'Buyback',
}: {
  view: BuybackView;
  onMove: (m: BuybackMove) => void;
  onCollect: () => void;
  /** The line above the game's name: "Buyback" at a table, "Weekly bonus" for the weekly game. */
  kicker?: string;
}) {
  // The wheel and chip drop arrive decided: the result shows once the animation lands.
  const animated = view.game === 'wheel' || view.game === 'plinko';
  const [landed, setLanded] = useState(!animated);
  const [collecting, setCollecting] = useState(false);
  const finished = view.done && landed;
  useEffect(() => {
    if (finished) playChipRiffle();
  }, [finished]);
  const move = onMove;
  const collect = () => {
    setCollecting(true);
    onCollect();
  };
  const hint =
    view.game === 'scratch'
      ? `Click ${view.picksLeft} more ${view.picksLeft === 1 ? 'panel' : 'panels'}; you keep the best.`
      : view.game === 'highlow'
        ? 'Each right guess climbs the ladder. A wrong one drops you to the bottom.'
        : view.game === 'wheel'
          ? 'Spinning…'
          : 'Dropping…';

  return (
    <div class="overlay buyback" role="dialog" aria-modal="true" aria-labelledby="buyback-title">
      <div class="unlock-card buyback-card">
        <p class="unlock-kicker">{kicker}</p>
        <h2 id="buyback-title" class="unlock-title">
          {BUYBACK_NAMES[view.game]}
        </h2>
        {view.game === 'wheel' && <Wheel view={view} onDone={() => setLanded(true)} />}
        {view.game === 'plinko' && <Plinko view={view} onDone={() => setLanded(true)} />}
        {view.game === 'scratch' && <Scratch view={view} move={move} />}
        {view.game === 'highlow' && <HighLow view={view} move={move} />}
        {finished && view.payout !== null ? (
          <>
            <p class="bb-result">
              You win <strong>{money(view.payout)}</strong>
            </p>
            <button type="button" class="btn primary bb-collect" onClick={collect} disabled={collecting} autoFocus>
              Collect {money(view.payout)}
            </button>
          </>
        ) : (
          <p class="unlock-text">{hint}</p>
        )}
      </div>
    </div>
  );
}
