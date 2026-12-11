import { useEffect, useRef } from 'preact/hooks';
import { WHEEL, colourOf } from '../../../shared/roulette.ts';

/**
 * The wheel and its ball (docs/casino-plan.md, 4.6 and 4.7). While `spinning` it turns with the
 * ball running the other way and no idea where it'll stop; once `result` arrives the ball eases
 * into that pocket, rides the wheel as it slows, and stays there until the next spin.
 */

const POCKET = 360 / WHEEL.length;
/** How long the ball takes to fall into its pocket once the number is known, in ms. */
const DROP_MS = 1_800;

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** A pocket's angle on the wheel, clockwise from the top. */
const pocketAngle = (n: number) => WHEEL.indexOf(n) * POCKET;

const COLOURS = { red: '#a8262b', black: '#1e1b19', green: '#1f7a46' } as const;

function polar(r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)] as const;
}

function wedge(r1: number, r2: number, from: number, to: number) {
  const [a, b] = [polar(r2, from), polar(r2, to)];
  const [c, d] = [polar(r1, to), polar(r1, from)];
  return `M${a[0]} ${a[1]}A${r2} ${r2} 0 0 1 ${b[0]} ${b[1]}L${c[0]} ${c[1]}A${r1} ${r1} 0 0 0 ${d[0]} ${d[1]}Z`;
}

/** The wheel's face: pockets, numbers and the turret, drawn once. */
const FACE = (
  <g>
    <circle cx="50" cy="50" r="48" fill="var(--rail-hi)" />
    <circle cx="50" cy="50" r="45.5" fill="var(--rail-lo)" />
    {WHEEL.map((n, i) => (
      <path key={n} d={wedge(27, 41, i * POCKET - POCKET / 2, i * POCKET + POCKET / 2)} fill={COLOURS[colourOf(n)]} stroke="var(--brass-lo)" stroke-width="0.35" />
    ))}
    {WHEEL.map((n, i) => {
      const [x, y] = polar(37.6, i * POCKET);
      return (
        <text key={n} x={x} y={y} transform={`rotate(${i * POCKET} ${x} ${y})`} class="rl-wheel-num">
          {n}
        </text>
      );
    })}
    <circle cx="50" cy="50" r="27" fill="none" stroke="var(--brass)" stroke-width="0.6" />
    <circle cx="50" cy="50" r="22" fill="var(--rail)" stroke="var(--brass-lo)" stroke-width="0.5" />
    <circle cx="50" cy="50" r="12" fill="url(#rl-cone)" />
    {[0, 90, 180, 270].map((a) => {
      const [x, y] = polar(15, a);
      return <line key={a} x1="50" y1="50" x2={x} y2={y} stroke="var(--brass-hi)" stroke-width="1.6" stroke-linecap="round" />;
    })}
    <circle cx="50" cy="50" r="3" fill="var(--brass-hi)" />
  </g>
);

/** The ball's distance from the centre: running the track, and settled in a pocket. */
const TRACK = 44.2;
const IN_POCKET = 31;

export function Wheel({ spinning, result, size = 260 }: { spinning: boolean; result: number | null; size?: number }) {
  const face = useRef<SVGGElement>(null);
  const ball = useRef<SVGCircleElement>(null);
  // Everything the animation needs between frames, kept out of renders.
  const s = useRef({
    wheel: 0,
    wheelSpeed: 8,
    /** The ball's angle relative to the wheel, so it rides along once it's in a pocket. */
    rel: 0,
    radius: TRACK,
    mode: (result === null ? 'hidden' : 'rest') as 'hidden' | 'spin' | 'drop' | 'rest',
    drop: { at: 0, from: 0, to: 0, r: TRACK },
  });
  const props = useRef({ spinning, result });
  props.current = { spinning, result };

  // A ball already resting when the wheel first appears sits in its pocket.
  if (s.current.mode === 'rest' && result !== null && s.current.drop.at === 0) s.current.rel = pocketAngle(result);

  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = s.current;
      const { spinning, result } = props.current;

      if (spinning && result === null && st.mode !== 'spin') {
        st.mode = 'spin';
        st.radius = TRACK;
      }
      if (result !== null && st.mode === 'spin') {
        // The number is out: from where the ball is now, a lap or so more, ending in its pocket.
        const from = st.rel;
        const target = pocketAngle(result);
        // The ball runs backwards round the wheel; ease-out starts at three times its average speed,
        // so about this far keeps it moving as fast as it was.
        const want = (660 * DROP_MS) / 1000 / 3;
        let to = from - mod(from - target, 360);
        while (from - to < want - 180) to -= 360;
        st.mode = 'drop';
        st.drop = { at: now, from, to, r: st.radius };
      }
      if (result === null && !spinning && st.mode !== 'hidden') st.mode = 'hidden';
      if (result !== null && st.mode === 'hidden') {
        st.mode = 'rest';
        st.rel = pocketAngle(result);
      }

      const fast = st.mode === 'spin' || st.mode === 'drop';
      const goal = fast ? 140 : 8;
      // The wheel winds up quickly and runs down slowly.
      st.wheelSpeed += (goal - st.wheelSpeed) * Math.min(1, dt * (goal > st.wheelSpeed ? 2.5 : 0.6));
      if (!reduced) st.wheel = mod(st.wheel + st.wheelSpeed * dt, 360);

      if (st.mode === 'spin') st.rel -= 660 * dt;
      if (st.mode === 'drop') {
        const t = reduced ? 1 : Math.min(1, (now - st.drop.at) / DROP_MS);
        st.rel = st.drop.from + (st.drop.to - st.drop.from) * easeOut(t);
        // It leaves the track almost at once and hops over the frets on its way in: from 0.18s to
        // 1.8s after the number comes, in step with the recorded spin's bounces (src/sound.ts).
        const fall = Math.max(0, (t - 0.1) / 0.9);
        st.radius = st.drop.r + (IN_POCKET - st.drop.r) * easeOut(fall) + Math.sin(fall * Math.PI * 3) * (1 - fall) * 1.6;
        if (t >= 1) {
          st.mode = 'rest';
          st.rel = st.drop.to;
          st.radius = IN_POCKET;
        }
      }
      if (st.mode === 'rest') st.radius = IN_POCKET;

      face.current?.setAttribute('transform', `rotate(${st.wheel} 50 50)`);
      if (ball.current) {
        const [x, y] = polar(st.radius, st.wheel + st.rel);
        ball.current.setAttribute('cx', String(x));
        ball.current.setAttribute('cy', String(y));
        ball.current.style.opacity = st.mode === 'hidden' ? '0' : '1';
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <svg class="rl-wheel" viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={result === null ? 'The wheel' : `The ball is in ${result}`}>
      <defs>
        <radialGradient id="rl-cone" cx="45%" cy="40%">
          <stop offset="0" stop-color="var(--brass-hi)" />
          <stop offset="1" stop-color="var(--brass-lo)" />
        </radialGradient>
        <radialGradient id="rl-ball" cx="35%" cy="30%">
          <stop offset="0" stop-color="#fff" />
          <stop offset="1" stop-color="#cfc8bb" />
        </radialGradient>
      </defs>
      <g ref={face}>{FACE}</g>
      <circle ref={ball} r="1.9" fill="url(#rl-ball)" stroke="rgb(0 0 0 / 0.35)" stroke-width="0.3" style={{ opacity: 0 }} />
    </svg>
  );
}
