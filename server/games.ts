import { type GameKind, isGameKind } from '../shared/types.ts';
import { STAKES } from '../shared/holdem.ts';
import { DEFAULT_STAKES, HoldemRoom, type HoldemSnapshot } from './holdem/room.ts';
import { GameError, Room, type RoomSnapshot } from './room.ts';
import { CrapsRoom, type CrapsSnapshot } from './craps/room.ts';
import { RouletteRoom, type RouletteSnapshot } from './roulette/room.ts';
import { ShoveltossRoom, type ShoveltossSnapshot } from './shoveltoss/room.ts';
import { BaccaratRoom, type BaccaratSnapshot } from './baccarat/room.ts';
import { SlotsRoom, type SlotsSnapshot } from './slots/room.ts';
import type { Jackpot } from './slots/jackpot.ts';
import type { Wallets } from './wallets.ts';

/**
 * The casino's games, and where each game's tables are made (docs/casino-plan.md, 1.3). Every
 * table shares one space of four-letter codes, and each code names exactly one table playing one
 * game, for its whole life.
 */

/** A table of any game. */
export type AnyTable = Room | HoldemRoom | RouletteRoom | CrapsRoom | ShoveltossRoom | BaccaratRoom | SlotsRoom;

/**
 * A saved table of any game. One without a game is from before the casino: blackjack. `lastActive`
 * is when someone last sat down there, so an empty table's idle half hour carries on across a restart
 * rather than starting again; saves from before it was kept count from the restart.
 */
export type TableSnapshot = (RoomSnapshot | HoldemSnapshot | RouletteSnapshot | CrapsSnapshot | ShoveltossSnapshot | BaccaratSnapshot | SlotsSnapshot) & { lastActive?: number };

/** A table as saved: its game's own snapshot, and when it was last in use. */
export function saveTable(table: AnyTable): TableSnapshot {
  return { ...table.snapshot(), lastActive: table.lastActive };
}

/** The games a new table can be opened for. A game not listed here is refused, and its saved tables left out. */
export const OPEN_GAMES: readonly GameKind[] = ['blackjack', 'holdem', 'roulette', 'craps', 'shoveltoss', 'baccarat', 'slots'];

export const GAME_NAMES: Record<GameKind, string> = { blackjack: 'Blackjack', holdem: "Texas Hold'em", roulette: 'Roulette', craps: 'Craps', shoveltoss: 'Shoveltoss', baccarat: 'Baccarat', slots: 'Le Shoppe De Sloppe' };

/** A new table playing `game`, or a GameError if that game can't be played yet. */
export function openTable(
  game: GameKind,
  code: string,
  onChange: (table: AnyTable) => void,
  wallets: Wallets,
  /** A Hold'em table's stakes, by id (shared/holdem.ts STAKES); the lowest if unknown. */
  stakes?: string,
  /** A look from the opener's collection (checked by the caller). */
  look?: string | null,
  /** Shared casino-wide slots progressive jackpot. */
  jackpot?: Jackpot,
): AnyTable {
  if (!OPEN_GAMES.includes(game)) throw new GameError(`${GAME_NAMES[game]} isn't open yet.`);
  switch (game) {
    case 'blackjack':
      return new Room(code, onChange, wallets, look ?? null);
    case 'holdem':
      return new HoldemRoom(code, onChange, wallets, STAKES.find((s) => s.id === stakes) ?? DEFAULT_STAKES, { look: look ?? null });
    case 'roulette':
      return new RouletteRoom(code, onChange, wallets, { look: look ?? null });
    case 'craps':
      return new CrapsRoom(code, onChange, wallets, { look: look ?? null });
    case 'shoveltoss':
      return new ShoveltossRoom(code, onChange, wallets, { look: look ?? null });
    case 'slots':
      return new SlotsRoom(code, onChange, wallets, look, undefined, jackpot);
    case 'baccarat':
      return new BaccaratRoom(code, onChange, wallets, { look: look ?? null });
  }
}

/**
 * Reads PERMANENT_TABLES: comma-separated four-letter codes, each optionally followed by its game
 * (`HOME,POKR:holdem`), blackjack when left out. Returns the tables to keep open, and a warning for
 * each entry that can't be used.
 */
export function parsePermanent(spec: string): { tables: Map<string, GameKind>; warnings: string[] } {
  const tables = new Map<string, GameKind>();
  const warnings: string[] = [];
  for (const raw of spec.split(',')) {
    const entry = raw.trim();
    if (!entry) continue;
    const [codePart, gamePart, ...extra] = entry.split(':');
    const code = codePart.trim().toUpperCase();
    const game = (gamePart ?? 'blackjack').trim().toLowerCase();
    if (!/^[A-Z]{4}$/.test(code) || extra.length) {
      warnings.push(`Ignoring permanent table "${entry}": codes are exactly four letters, optionally followed by :game`);
    } else if (!isGameKind(game)) {
      warnings.push(`Ignoring permanent table "${entry}": "${game}" isn't a game (blackjack, holdem, roulette, craps, shoveltoss, baccarat or slots)`);
    } else if (!OPEN_GAMES.includes(game)) {
      warnings.push(`Ignoring permanent table "${entry}": ${GAME_NAMES[game]} isn't open yet`);
    } else if (tables.has(code) && tables.get(code) !== game) {
      warnings.push(`Ignoring permanent table "${entry}": ${code} is already a ${GAME_NAMES[tables.get(code)!].toLowerCase()} table`);
    } else tables.set(code, game);
  }
  return { tables, warnings };
}

/**
 * A saved table brought back, or null if its game can't be played here (it's left out; anyone's
 * chips held there go back to their bankroll through reconcileChips).
 */
export function restoreTable(s: TableSnapshot, onChange: (table: AnyTable) => void, wallets: Wallets, jackpot?: Jackpot): AnyTable | null {
  if (!OPEN_GAMES.includes(s.game ?? 'blackjack')) return null;
  const table =
    s.game === 'holdem'
      ? HoldemRoom.restore(s, onChange, wallets)
      : s.game === 'roulette'
        ? RouletteRoom.restore(s, onChange, wallets)
        : s.game === 'craps'
          ? CrapsRoom.restore(s, onChange, wallets)
          : s.game === 'shoveltoss'
            ? ShoveltossRoom.restore(s, onChange, wallets)
            : s.game === 'baccarat'
              ? BaccaratRoom.restore(s, onChange, wallets)
              : s.game === 'slots'
                ? SlotsRoom.restore(s, onChange, wallets, jackpot)
                : Room.restore(s, onChange, wallets);
  // Picks up its idle time where it left off (never in the future, whatever the clock did).
  if (typeof s.lastActive === 'number' && s.lastActive <= Date.now()) table.lastActive = s.lastActive;
  return table;
}

/**
 * After a restart, makes each wallet's chips on tables match the tables that came back. Chips a
 * wallet says are on a table that's gone (closed, or its game not open here) go back into the
 * bankroll, so nothing is ever lost. Returns how much went back, by token.
 */
export function reconcileChips(wallets: Wallets, tables: Iterable<AnyTable>): Map<string, number> {
  const list = [...tables];
  const refunded = new Map<string, number>();
  for (const w of wallets.all()) {
    const held = list.reduce((sum, t) => sum + t.chipsHeld(w.token), 0);
    const owed = (w.onTables ?? 0) - held;
    if (owed > 0) {
      w.bankroll += owed;
      refunded.set(w.token, owed);
    }
    if (held > 0) w.onTables = held;
    else delete w.onTables;
  }
  return refunded;
}
