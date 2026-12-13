import { type Bets, type Point, addChip } from '../../../shared/craps.ts';
import type { Placing } from './CrapsDock.tsx';

/**
 * What a tap on a felt target asks for, as changes to your bets: the chip added at the next
 * amount its steps allow, or with the eraser, the bet taken down (a Don't Come strip's odds first,
 * then the bet itself). Null if the tap does nothing.
 *
 * A tap that can't grow a bet (odds with nothing behind them, a bet at its most) still asks, so
 * the table's checks can say why rather than the tap doing nothing.
 */
export function tapChanges(bets: Bets, target: string, placing: Placing, point: Point | null): Bets | null {
  if (placing === 'eraser') {
    if (bets[target]) return { [target]: 0 };
    const dc = /^odds-dontcome(\d+)$/.exec(target);
    if (dc && bets[`dontcome${dc[1]}`]) return { [`dontcome${dc[1]}`]: 0 };
    return null;
  }
  const next = addChip(bets, target, placing, point);
  return { [target]: next ?? (bets[target] ?? 0) + placing };
}

/** Two sets of bets the same, zeros aside. */
export function sameBets(a: Bets, b: Bets) {
  const ka = Object.keys(a).filter((k) => a[k]);
  return ka.length === Object.keys(b).filter((k) => b[k]).length && ka.every((k) => a[k] === b[k]);
}

/** The changes that take `from` to `to`, zeros for what comes off. */
export function diff(from: Bets, to: Bets): Bets {
  const out: Bets = {};
  for (const id of new Set([...Object.keys(from), ...Object.keys(to)])) if ((from[id] ?? 0) !== (to[id] ?? 0)) out[id] = to[id] ?? 0;
  return out;
}

/** Bets with some changed. */
export const apply = (bets: Bets, changes: Bets): Bets =>
  Object.fromEntries(Object.entries({ ...bets, ...changes }).filter(([, v]) => v > 0));
