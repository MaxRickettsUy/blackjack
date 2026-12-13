import { useEffect, useRef, useState } from 'preact/hooks';
import type { Dice as DicePair } from '../../../shared/craps.ts';

/**
 * The dice (docs/craps-plan.md, 5.7). A die is ivory with dark pips, as casino dice are read
 * across a table. While the dice are out the client doesn't know how they'll land (the server
 * sends nothing until they have), so they tumble through random faces and settle on the real ones
 * when the view brings them.
 */

/** Which of the nine pip spots show for each face, reading across from the top left. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function Die({ face, size = 40, class: cls = '' }: { face: number; size?: number; class?: string }) {
  const on = PIPS[face] ?? [];
  return (
    <span class={`cp-die ${cls}`} style={{ '--die': `${size}px` }} role="img" aria-label={String(face)}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} class={`cp-pip${on.includes(i) ? ' on' : ''}${face === 1 && i === 4 ? ' red' : ''}`} />
      ))}
    </span>
  );
}

const randomFace = () => 1 + Math.floor(Math.random() * 6);

/**
 * Two dice on the felt: tumbling while they're out, at rest on their faces once they've landed, or
 * nothing before the first throw.
 */
export function DicePair({ dice, rolling, size = 40, throwKey }: { dice: DicePair | null; rolling: boolean; size?: number; throwKey: number }) {
  const [faces, setFaces] = useState<[number, number]>([randomFace(), randomFace()]);
  useEffect(() => {
    if (!rolling) return;
    const t = setInterval(() => setFaces([randomFace(), randomFace()]), 90);
    return () => clearInterval(t);
  }, [rolling]);
  if (!rolling && !dice) return null;
  const [a, b] = rolling ? faces : dice!;
  return (
    // A new key for each throw restarts the tumble and the settle.
    <div key={`${throwKey}-${rolling}`} class={`cp-dice${rolling ? ' rolling' : ' landed'}`}>
      <Die face={a} size={size} class="first" />
      <Die face={b} size={size} class="second" />
    </div>
  );
}

/** A small seeded random number generator, so a throw's path is the same for everyone at the table. */
function seeded(seed: number) {
  let a = seed * 2654435761;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where each die goes on throw `n`, as positions in the felt's box, travelling east to west:
 * thrown in from past the felt's right-hand edge (the shooter's end), off the far edge on the left,
 * its left side, a bounce back, and where it rests, somewhere on the left of the layout. The second
 * die follows the first, a little apart.
 */
function pathFor(n: number) {
  const r = seeded(n + 1);
  const y0 = 38 + r() * 24;
  const wall = 22 + r() * 50;
  const rest = Math.min(68, Math.max(22, wall + (r() - 0.5) * 24));
  const restX = 10 + r() * 18;
  return [0, 1].map((i) => {
    const spread = i === 0 ? 0 : 1;
    return {
      '--x0': `calc(100% + ${30 + spread * 10}px)`,
      '--y0': `calc(${y0}% + ${spread * 26}px)`,
      '--x1': `${2 + r() * 2}%`,
      '--y1': `calc(${wall}% + ${spread * (14 + r() * 20)}px)`,
      '--xb': `${restX + 8 + r() * 6}%`,
      '--yb': `calc(${(wall + rest) / 2}% + ${spread * 30}px)`,
      '--x2': `calc(${restX}% + ${spread * (r() * 22 - 11)}px)`,
      '--y2': `calc(${rest}% + ${spread * (34 + r() * 16)}px)`,
      '--spin': `${(r() < 0.5 ? -1 : 1) * ((2 + Math.floor(r() * 2)) * 360)}deg`,
      '--rest': `${Math.floor(r() * 50) - 25}deg`,
      '--delay': `${spread * 0.05}s`,
    };
  });
}

/**
 * The dice thrown across the felt (useDiceOnFelt): they fly in from the shooter's end on the right,
 * bounce off the far edge on the left and settle on the layout, tumbling through random faces until the real ones
 * arrive. They stay while the throw is called, then are drawn away as betting opens, so they never
 * sit over a bet someone wants. Laid over the felt, they let every tap through.
 */
export function FeltDice({ dice, phase, throws, size }: { dice: DicePair | null; phase: 'betting' | 'throwing' | 'result'; throws: number; size: number }) {
  const rolling = phase === 'throwing';
  // The throw these dice belong to: the server counts it once it has landed.
  const id = rolling ? throws + 1 : throws;
  const [faces, setFaces] = useState<[number, number]>([randomFace(), randomFace()]);
  const [gone, setGone] = useState(phase === 'betting');
  // Only a throw seen leaving the hand flies in; dice already down when you arrive just sit there.
  const flown = useRef<number | null>(null);
  if (rolling) flown.current = id;
  useEffect(() => {
    if (!rolling) return;
    const t = setInterval(() => setFaces([randomFace(), randomFace()]), 90);
    return () => clearInterval(t);
  }, [rolling]);
  useEffect(() => {
    if (phase !== 'betting') return setGone(false);
    const t = setTimeout(() => setGone(true), 550);
    return () => clearTimeout(t);
  }, [phase, id]);
  if (gone || (!rolling && !dice)) return null;
  const shown = rolling ? faces : dice!;
  const path = pathFor(id);
  return (
    <div key={id} class={`cp-felt-dice${flown.current === id ? ' thrown' : ''}${phase === 'betting' ? ' leaving' : ''}`} aria-hidden="true">
      {path.map((style, i) => (
        <span key={i} class={`cp-felt-die${rolling ? '' : ' landed'}`} style={style}>
          <Die face={shown[i]} size={size} />
        </span>
      ))}
    </div>
  );
}
