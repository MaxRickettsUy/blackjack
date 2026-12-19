import { COLS, FOODS, FREE_SPINS, MATCH, MAX_MULT, MAX_WIN, PAYS, ROWS, falls, type Bonus, type Spin, type Step, type Tile } from '../../shared/slots.ts';

export type Draw = (initial: boolean) => Tile;

export function symbol(n: number, initial: boolean): Tile {
  if (initial && n < 200) return n < 100 ? 'wild' : 'double';
  return FOODS[Math.floor((n - (initial ? 200 : 0)) * 7 / (initial ? 9800 : 10000))];
}

/** Domes appear only on the opening board. A wild counts once for each matching ingredient. */
export function spin(bet: number, bonus: Bonus | null, draw: Draw): Spin {
  let grid = Array.from({ length: COLS * ROWS }, () => draw(true));
  const domes = grid.filter(t => t === 'wild' || t === 'double').length;
  const grand = bonus?.grand ?? domes >= 4;
  let mult = bonus?.mult ?? 1;
  let paid = 0;
  const steps: Step[] = [];
  const limit = bet * MAX_WIN - (bonus?.total ?? 0);

  for (;;) {
    const counts: Record<Tile, number> = { apple: 0, corn: 0, onion: 0, carrot: 0, cheese: 0, cabbage: 0, ribs: 0, wild: 0, double: 0 };
    for (const t of grid) counts[t]++;
    const hits = FOODS.filter(t => counts[t] + counts.wild >= MATCH);
    const factor = mult * 2 ** counts.double;
    const win = Math.min(limit - paid, hits.reduce((sum, t) => sum + PAYS[t], 0) * factor * bet);
    const step = { grid, hits, mult: factor, paid: win };
    steps.push(step);
    paid += win;
    if (!hits.length || paid >= limit || steps.length === 20) break;
    mult = Math.min(MAX_MULT, mult + 1);
    const distances = falls(step);
    grid = distances.map((d, i) => i < d * COLS ? draw(false) : grid[i - d * COLS]);
  }
  const total = paid + (bonus?.total ?? 0);
  const left = bonus ? bonus.left - 1 : domes >= 3 ? FREE_SPINS : 0;
  return { bet, free: !!bonus, grand, steps, paid, total,
    bonus: left && paid < limit ? { grand, left, bet, mult: bonus ? mult : grand ? 5 : 1, total } : null };
}
