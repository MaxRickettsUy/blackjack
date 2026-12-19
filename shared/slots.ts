import type { TableCommon } from './types.ts';

export const BETS = [1, 2, 5, 10, 20, 25, 50];
export const FOODS = ['apple', 'corn', 'onion', 'carrot', 'cheese', 'cabbage', 'ribs'] as const;
export type Food = typeof FOODS[number];
export type Tile = Food | 'wild' | 'double';
export const COLS = 6;
export const ROWS = 5;
export const FREE_SPINS = 10;
export const MAX_WIN = 1000;
export const MAX_MULT = 12;
export const MATCH = 9;
export const PAYS: Record<Food, number> = { apple: 1, corn: 1, onion: 1, carrot: 1, cheese: 2, cabbage: 2, ribs: 4 };
/** Shared progressive jackpot: starts at $500, grows by 3% of every paid spin, won at bet / 150,000 (~3.33% jackpot RTP). */
export const JACKPOT_SEED = 500;
export const JACKPOT_CONTRIB_CENTS = 3;
export const JACKPOT_ODDS = 150_000;

export interface JackpotLast {
  name: string;
  amount: number;
  at: number;
}

export interface JackpotView {
  amount: number;
  last: JackpotLast | null;
}

export interface Bonus {
  grand: boolean;
  left: number;
  bet: number;
  mult: number;
  total: number;
}

export interface Step {
  grid: Tile[]; // row major, before removal
  hits: Food[];
  mult: number;
  paid: number;
}

export interface Spin {
  bet: number;
  free: boolean;
  grand: boolean;
  steps: Step[];
  paid: number;
  total: number; // the entire round, including previous free spins
  bonus: Bonus | null;
  /** Progressive jackpot awarded on this spin (paid on top of the 1,000× reel cap). */
  jackpot?: number;
}

export interface SlotStats {
  spins: number;
  freeSpins: number;
  bonuses: number;
  won: number;
  biggestWin: number;
  net: number;
}

export interface SlotPlayer {
  id: string;
  name: string;
  emoji: string | null;
  seat: number;
  npc: false;
  connected: boolean;
  bank: number;
  serial: number;
  bonus: Bonus | null;
  last: Spin | null;
}

export interface SlotsView extends TableCommon {
  game: 'slots';
  players: SlotPlayer[];
  seats: number;
  jackpot: JackpotView;
}

export function removed(step: Step, tile: Tile) {
  return step.hits.length > 0 && (tile === 'wild' || tile === 'double' || step.hits.includes(tile));
}

/** How far each incoming tile falls, including replacements above the top row. */
export function falls(step: Step) {
  const drop = Array<number>(COLS * ROWS);
  for (let x = 0; x < COLS; x++) {
    let dest = x + (ROWS - 1) * COLS;
    for (let i = dest; i >= 0; i -= COLS) {
      if (removed(step, step.grid[i])) continue;
      drop[dest] = (dest - i) / COLS;
      dest -= COLS;
    }
    const gap = Math.floor(dest / COLS) + 1;
    for (; dest >= 0; dest -= COLS) drop[dest] = gap;
  }
  return drop;
}
