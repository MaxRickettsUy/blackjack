/** Blackjack's chips. */
export const DENOMINATIONS = [5, 25, 100, 500, 1000] as const;
/** Poker adds a $1 chip, for blinds like $1/$2. */
export const POKER_DENOMINATIONS = [1, 5, 25, 100, 500, 1000] as const;
export type Denomination = (typeof POKER_DENOMINATIONS)[number];

const LABEL: Record<Denomination, string> = { 1: '1', 5: '5', 25: '25', 100: '100', 500: '500', 1000: '1k' };

/** What a chip of this value says on its face ("1k" for $1,000). */
export const chipLabel = (value: Denomination) => LABEL[value];

/** Break an amount into chips, largest first. Odd dollars (from 3:2 payouts) round down to the nearest chip. */
export function toChips(amount: number, denominations: readonly Denomination[] = DENOMINATIONS): Denomination[] {
  const out: Denomination[] = [];
  let left = Math.floor(amount);
  for (const d of [...denominations].reverse()) {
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

/**
 * A short stack in a betting circle. Stacks are capped so a large bet doesn't tower over the cards:
 * at most `max` chips, each a step higher than the last (4px on a 46px chip, tighter on small ones).
 */
export function ChipStack({
  amount,
  size = 46,
  max = 9,
  denominations,
}: {
  amount: number;
  size?: number;
  max?: number;
  /** The chips to make it from; blackjack's by default. */
  denominations?: readonly Denomination[];
}) {
  const chips = toChips(amount, denominations);
  if (chips.length === 0) return null;
  // Show the largest chips at the bottom, smallest on top.
  const shown = chips.length > max ? chips.slice(chips.length - max) : chips;
  const step = Math.max(2, Math.round(size / 12));
  return (
    <div class="stack" style={{ '--chip': `${size}px`, height: `${size + (shown.length - 1) * step}px` }}>
      {shown.map((v, i) => (
        <span key={`${i}-${v}`} class={`chip chip-${v} in-stack`} style={{ bottom: `${i * step}px` }}>
          <span class="chip-face">{LABEL[v]}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * How a dealer would hand over an amount: not all big chips, but a few of each, so $1,000 is a
 * $500, four $100s, three $25s and five $5s. Each size keeps back enough to break the rest into
 * smaller ones. Odd dollars (from 3:2 payouts) round down to the nearest $5, or come in $1 chips
 * when poker's are given.
 */
export function toCasinoChips(amount: number, denominations: readonly Denomination[] = DENOMINATIONS): Map<Denomination, number> {
  const keepBack: Record<Denomination, number> = { 1000: 600, 500: 300, 100: 75, 25: 20, 5: 0, 1: 0 };
  const out = new Map<Denomination, number>();
  let left = Math.floor(amount);
  for (const d of [...denominations].reverse()) {
    const n = Math.max(0, Math.floor((left - keepBack[d]) / d));
    if (n) out.set(d, n);
    left -= n * d;
  }
  return out;
}

/**
 * A bankroll as stacks of chips, one per size, largest on the left, each at most `max` high so a
 * big bankroll doesn't tower over the table. With `onClick` it's a button (your own chips).
 */
export function BankStacks({
  amount,
  size = 22,
  max = 10,
  kinds = 5,
  label,
  onClick,
  denominations,
}: {
  amount: number;
  size?: number;
  max?: number;
  /** At most this many stacks, the largest chip sizes; the smallest change is left out. */
  kinds?: number;
  label: string;
  onClick?: () => void;
  /** The chips to make it from; blackjack's by default. */
  denominations?: readonly Denomination[];
}) {
  const counts = toCasinoChips(amount, denominations);
  if (counts.size === 0) return null;
  const step = Math.max(2, Math.round(size / 7));
  const stacks = [...counts].slice(0, kinds).map(([d, count]) => {
    const n = Math.min(count, max);
    return (
      <div key={d} class="stack" style={{ '--chip': `${size}px`, height: `${size + (n - 1) * step}px` }}>
        {Array.from({ length: n }, (_, i) => (
          <span key={i} class={`chip chip-${d} in-stack`} style={{ bottom: `${i * step}px` }}>
            <span class="chip-face">{LABEL[d]}</span>
          </span>
        ))}
      </div>
    );
  });
  return onClick ? (
    <button type="button" class="bank mine" onClick={onClick} aria-label={label} title={label}>
      {stacks}
    </button>
  ) : (
    <div class="bank" role="img" aria-label={label}>
      {stacks}
    </div>
  );
}
