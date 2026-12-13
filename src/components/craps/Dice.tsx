import { useEffect, useState } from 'preact/hooks';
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
