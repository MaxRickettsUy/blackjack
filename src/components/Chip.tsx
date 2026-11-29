export const DENOMINATIONS = [5, 25, 100, 500, 1000] as const;
export type Denomination = (typeof DENOMINATIONS)[number];

const LABEL: Record<Denomination, string> = { 5: '5', 25: '25', 100: '100', 500: '500', 1000: '1k' };

/** Break an amount into chips, largest first. Odd dollars (from 3:2 payouts) round down to the nearest chip. */
export function toChips(amount: number): Denomination[] {
  const out: Denomination[] = [];
  let left = Math.floor(amount);
  for (const d of [...DENOMINATIONS].reverse()) {
    while (left >= d) {
      out.push(d);
      left -= d;
    }
  }
  return out;
}

export function Chip({ value, size = 56 }: { value: Denomination; size?: number }) {
  return (
    <span class={`chip chip-${value}`} style={{ '--chip': `${size}px` }} aria-hidden="true">
      <span class="chip-face">{LABEL[value]}</span>
    </span>
  );
}

/** A short stack in a betting circle. Stacks are capped so a large bet doesn't tower over the cards. */
export function ChipStack({ amount, size = 46 }: { amount: number; size?: number }) {
  const chips = toChips(amount);
  if (chips.length === 0) return null;
  // Show the largest chips at the bottom, smallest on top, at most 9 high.
  const shown = chips.length > 9 ? chips.slice(chips.length - 9) : chips;
  return (
    <div class="stack" style={{ '--chip': `${size}px`, height: `${size + (shown.length - 1) * 4}px` }}>
      {shown.map((v, i) => (
        <span key={`${i}-${v}`} class={`chip chip-${v} in-stack`} style={{ bottom: `${i * 4}px` }}>
          <span class="chip-face">{LABEL[v]}</span>
        </span>
      ))}
    </div>
  );
}
