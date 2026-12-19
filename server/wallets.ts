import type { Bonus, SlotStats } from '../shared/slots.ts';
import { type CrapsStats, type HoldemStats, type LeaderGame, type RouletteStats, type Leaderboard, type LeaderRow, type PlayerRecord, type PlayerStats, type Profile, type ShoveltossStats, type BaccaratStats, OLD_GRANT, STARTING_BANKROLL, moneyIn } from '../shared/types.ts';
import { createHash } from 'node:crypto';
import { isOffensiveName } from './names.ts';
import { FIND_REWARD } from '../shared/looks.ts';
import { isThemeCode, lookOf } from './secrets.ts';
import type { ObjectiveProgress } from './objectives.ts';
import { GameError } from './table.ts';

/**
 * A player's money, kept per browser token rather than per table, so the same bankroll follows
 * them to any table they sit at. Bet history and stats travel with it.
 */
/** Crockford's base32: no I, L, O or U, so an ID reads aloud and copies without mix-ups. */
const BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * A player's public ID, like K7Q2-M9XD: the same every visit, safe to show anyone. It's a one-way
 * hash of the token (the first 40 bits of its SHA-256), so it can't be turned back into the token,
 * which is the player's password. 40 bits keeps collisions out of reach for this many players.
 */
export function publicId(token: string): string {
  const bytes = createHash('sha256').update(`buddies.casino player ${token}`).digest();
  let bits = 0n;
  for (let i = 0; i < 5; i++) bits = (bits << 8n) | BigInt(bytes[i]);
  let id = '';
  for (let i = 7; i >= 0; i--) id += BASE32[Number((bits >> BigInt(i * 5)) & 31n)];
  return `${id.slice(0, 4)}-${id.slice(4)}`;
}

export interface Wallet {
  token: string;
  bankroll: number;
  /** Bankroll after each settled round or rebuy, oldest first. */
  history: number[];
  stats: PlayerStats;
  /** When the wallet was last used, so long-abandoned ones can be forgotten. */
  lastSeen: number;
  /** The icon they show beside their name. Missing in older saves. */
  emoji?: string | null;
  /** The name they last sat down with, for the leaderboard. Missing in older saves. */
  name?: string;
  /**
   * Their username (server/accounts.ts): theirs alone, matched ignoring case and spaces, and the
   * name the tables show (`name` follows it). Missing until they pick one.
   */
  username?: string;
  /** Their password's salted scrypt hash, if they set one, so they can log in on other devices. */
  password?: { salt: string; hash: string };
  /** Themed card backs collected by finding their secret tables (theme codes). */
  backs?: string[];
  /**
   * Chips sitting on Hold'em tables right now: bought in from the bankroll, back into it on
   * leaving. Counted in profit and the buyback check. Missing (none) in saves from before poker.
   */
  onTables?: number;
  /** Each game's record beside blackjack's `stats`. Missing until a player plays that game. */
  games?: { holdem?: HoldemStats; roulette?: RouletteStats; craps?: CrapsStats; shoveltoss?: ShoveltossStats; baccarat?: BaccaratStats; slots?: SlotStats };
  slotBonus?: Bonus;
  /**
   * When their weekly game's clock last started (server/weekly.ts): when they last played it, or
   * when the wallet opened, so a new player's first weekly game comes a week on (the welcome's
   * money is that week's). Missing in wallets from before the weekly game: theirs is ready.
   */
  weeklyAt?: number;
  /** When they started their most recent buybacks (the last BUYBACKS_PER_DAY), oldest first. */
  buybacks?: number[];
  /** Their time zone, from the last time they sat down, for counting buybacks by their own day. */
  tz?: string;
  /** Today's daily objectives, as far as they've got (server/objectives.ts). Missing until they play. */
  objectives?: ObjectiveProgress;
  /** Daily objectives done, all time. */
  objectivesDone?: number;
}

/** Everything a wallet holds: its bankroll and its chips on tables. */
export const holdings = (w: Wallet) => w.bankroll + (w.onTables ?? 0);

/** Profit: everything held, less everything put in (the starting bankroll, rebuys and buybacks). */
export const profitOf = (w: Wallet) => holdings(w) - moneyIn(w.stats);

/** A new wallet's stats: nothing played yet, and its starting bankroll put in. */
const freshStats = (start: number): PlayerStats => ({ hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: start, rebuys: 0, start });

/** A username as it's matched: case, spaces at the ends and runs of spaces don't count. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Wallets nobody has touched in this long are forgotten. */
const WALLET_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** Most wallets kept at once. A wallet is about 1 KB saved, so this bounds the save file too. */
const MAX_WALLETS = 10_000;
/** Hands needed before you're ranked, so one lucky blackjack can't top the board. */
const MIN_HANDS = 20;
const LEADERBOARD_SIZE = 10;

export class Wallets {
  private readonly map = new Map<string, Wallet>();
  /** Every username taken, by nameKey, and whose it is (a token). */
  private readonly names = new Map<string, string>();

  /**
   * `inUse` says whether a token is seated at any table; those wallets are never evicted. `start`
   * is what a new wallet holds: STARTING_BANKROLL, but the tests' sums were worked out on $1,000.
   */
  constructor(
    private readonly inUse: (token: string) => boolean,
    private readonly start = STARTING_BANKROLL,
  ) {}

  /** The wallet for this token, opened with the starting bankroll the first time it's seen. */
  get(token: string): Wallet {
    let w = this.map.get(token);
    if (!w) {
      if (this.map.size >= MAX_WALLETS) this.evictOldest();
      w = {
        token,
        bankroll: this.start,
        history: [this.start],
        stats: freshStats(this.start),
        lastSeen: Date.now(),
        weeklyAt: Date.now(),
      };
      this.map.set(token, w);
    }
    return w;
  }

  /**
   * Makes room for a new wallet by dropping the one used longest ago that isn't at a table and has
   * no password. At the cap that's almost always an abandoned or throwaway wallet, never someone
   * playing now, and never an account someone can log back in to.
   */
  private evictOldest() {
    let oldest: Wallet | undefined;
    for (const w of this.map.values()) if (!this.inUse(w.token) && !w.password && (!oldest || w.lastSeen < oldest.lastSeen)) oldest = w;
    if (!oldest) throw new GameError('The server is full right now. Try again later.');
    this.forget(oldest);
  }

  /** Drops a wallet, freeing its username. */
  private forget(w: Wallet) {
    this.map.delete(w.token);
    if (w.username && this.names.get(nameKey(w.username)) === w.token) this.names.delete(nameKey(w.username));
  }

  /** Whose username this is (a token), or null if it's free. */
  holderOf(name: string): string | null {
    return this.names.get(nameKey(name)) ?? null;
  }

  /**
   * Gives a token's wallet a username, opening the wallet if it's new and releasing its old name.
   * The caller checks the name is allowed and free (server/accounts.ts).
   */
  setUsername(token: string, name: string): Wallet {
    const w = this.get(token);
    if (w.username && this.names.get(nameKey(w.username)) === token) this.names.delete(nameKey(w.username));
    w.username = name;
    w.name = name;
    this.names.set(nameKey(name), token);
    return w;
  }

  has(token: string) {
    return this.map.has(token);
  }

  /**
   * Adopt a wallet from saved data, e.g. on restart or when migrating per-table bankrolls. Its
   * username goes back in the index; should two saved wallets somehow share one, the second
   * loses it and is asked for a new one, as someone without a username is.
   */
  put(w: Wallet) {
    // Saved before the weekly game had its own name.
    const old = w as Wallet & { dailyAt?: number };
    if (old.dailyAt !== undefined) {
      w.weeklyAt ??= old.dailyAt;
      delete old.dailyAt;
    }
    this.map.set(w.token, w);
    if (!w.username) return;
    const holder = this.names.get(nameKey(w.username));
    if (holder && holder !== w.token) delete w.username;
    else this.names.set(nameKey(w.username), w.token);
  }

  /**
   * Saved form. `staked` gives the money a token has riding on rounds still being played, which
   * goes back into the wallet so a restart mid-hand never costs anyone.
   */
  snapshot(staked: (token: string) => number): Wallet[] {
    return [...this.map.values()].map((w) => ({ ...w, bankroll: w.bankroll + staked(w.token) }));
  }

  /** Every wallet, for checks across them all (see reconcileChips in server/games.ts). */
  all(): IterableIterator<Wallet> {
    return this.map.values();
  }

  /** Forget wallets idle for months that aren't sitting at any table. */
  prune() {
    const cutoff = Date.now() - WALLET_TTL_MS;
    for (const [token, w] of this.map) if (w.lastSeen < cutoff && !this.inUse(token)) this.forget(w);
  }

  get size() {
    return this.map.size;
  }

  /**
   * Development only (see /api/dev/reset): forget the card backs you've collected, or with
   * `everything`, also start your bankroll, history and stats over, or with `broke`, drop your
   * bankroll to $5. False if there's no wallet.
   */
  reset(token: string, everything: boolean, broke = false) {
    const w = this.map.get(token);
    if (!w) return false;
    if (broke) {
      // Down to $5, under any table minimum, to try the buyback games.
      w.bankroll = 5;
      w.history.push(5);
      return true;
    }
    w.backs = [];
    if (everything) {
      w.bankroll = this.start;
      w.history = [this.start];
      w.stats = freshStats(this.start);
      delete w.buybacks;
      delete w.games;
      delete w.slotBonus;
    }
    return true;
  }

  /**
   * Your own profile, for the profile panel; null if this token has never sat down. `staked` is
   * money you have riding on rounds still being played, counted in your total.
   */
  profile(token: string, staked = 0): Profile | null {
    const w = this.map.get(token);
    if (!w) return null;
    // Your own finds, each with its code, so its card back takes you back to its table.
    const backs = (w.backs ?? []).filter(isThemeCode).map((code) => ({ look: lookOf(code), code }));
    return { ...record(w), name: w.name ?? null, username: w.username ?? null, hasPassword: !!w.password, total: holdings(w) + staked, bankroll: w.bankroll, backs };
  }

  /**
   * Anyone's record, by their public ID, for their profile page: only players with a name (as
   * the leaderboard lists them), and never their money or which secret tables they've found.
   */
  player(id: string): PlayerRecord | null {
    if (!/^[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(id)) return null;
    // Public IDs are one-way, so they're worked out once for each wallet and kept.
    if (this.ids.size !== this.map.size || !this.ids.has(id)) {
      this.ids.clear();
      for (const token of this.map.keys()) this.ids.set(publicId(token), token);
    }
    const w = this.map.get(this.ids.get(id) ?? '');
    return w?.name ? record(w) : null;
  }
  private readonly ids = new Map<string, string>();

  /**
   * The all-time top `size` players by profit, and where `token` stands: across everything (rebuys
   * and buybacks count as money put in), or for one game. Each game but blackjack ranks its own
   * net; blackjack's is everything else. Each needs MIN_HANDS hands (or spins, or tosses) of what
   * it ranks; a craps hand is one shooter's turn with the dice.
   */
  leaderboard(token: string | null, size = LEADERBOARD_SIZE, game: LeaderGame = 'all'): Leaderboard {
    const profit = (w: Wallet) => (game === 'all' ? profitOf(w) : game === 'blackjack' ? blackjackNet(w) : (OTHER_GAMES[game](w)?.net ?? 0));
    const played = (w: Wallet, g: Exclude<LeaderGame, 'all'>) => (g === 'blackjack' ? w.stats.hands : roundsOf(g, w));
    const hands = (w: Wallet) => (game === 'all' ? (['blackjack', ...OTHER_GAME_KINDS] as const).reduce((n, g) => n + played(w, g), 0) : played(w, game));
    const ranked = [...this.map.values()]
      .filter((w) => w.name && hands(w) >= MIN_HANDS)
      .sort((a, b) => profit(b) - profit(a) || hands(b) - hands(a));
    const row = (w: Wallet, i: number): LeaderRow => ({
      rank: i + 1,
      id: publicId(w.token),
      // A name saved before the name check existed doesn't make it onto the board.
      name: isOffensiveName(w.name!) ? 'Player' : w.name!,
      emoji: w.emoji ?? null,
      profit: profit(w),
      hands: hands(w),
      you: w.token === token,
    });
    const mine = token ? ranked.findIndex((w) => w.token === token) : -1;
    const own = token ? this.map.get(token) : undefined;
    return {
      game,
      top: ranked.slice(0, size).map(row),
      you: mine >= 0 ? row(ranked[mine], mine) : null,
      yourHands: own ? hands(own) : 0,
      minHands: MIN_HANDS,
    };
  }
}

/** Each game but blackjack, and its record in a wallet (blackjack's is the wallet's own stats). */
const OTHER_GAMES = {
  holdem: (w: Wallet) => w.games?.holdem,
  roulette: (w: Wallet) => w.games?.roulette,
  craps: (w: Wallet) => w.games?.craps,
  shoveltoss: (w: Wallet) => w.games?.shoveltoss,
  slots: (w: Wallet) => w.games?.slots,
  baccarat: (w: Wallet) => w.games?.baccarat,
} as const;

const OTHER_GAME_KINDS = Object.keys(OTHER_GAMES) as (keyof typeof OTHER_GAMES)[];

/** How many rounds of a game a wallet has played: hands, or spins at roulette, or tosses, or rounds of baccarat. */
function roundsOf(game: keyof typeof OTHER_GAMES, w: Wallet): number {
  if (game === 'holdem') return w.games?.holdem?.hands ?? 0;
  if (game === 'slots') return w.games?.slots?.spins ?? 0;
  if (game === 'roulette') return w.games?.roulette?.spins ?? 0;
  if (game === 'craps') return w.games?.craps?.hands ?? 0;
  if (game === 'baccarat') return w.games?.baccarat?.rounds ?? 0;
  return w.games?.shoveltoss?.tosses ?? 0;
}

/** Blackjack's share of a player's profit: everything the other games' nets don't account for. */
export function blackjackNet(w: Wallet) {
  return OTHER_GAME_KINDS.reduce((n, g) => n - (OTHER_GAMES[g](w)?.net ?? 0), profitOf(w));
}

/** A player's record as anyone can see it (a name that fails the name check shows as Player). */
function record(w: Wallet): PlayerRecord {
  return {
    id: publicId(w.token),
    name: w.name ? (isOffensiveName(w.name) ? 'Player' : w.name) : null,
    emoji: w.emoji ?? null,
    profit: profitOf(w),
    stats: w.stats,
    blackjackNet: blackjackNet(w),
    holdem: w.games?.holdem ?? null,
    roulette: w.games?.roulette ?? null,
    craps: w.games?.craps ?? null,
    shoveltoss: w.games?.shoveltoss ?? null,
    slots: w.games?.slots ?? null,
    baccarat: w.games?.baccarat ?? null,
    found: (w.backs ?? []).filter(isThemeCode).length,
    objectives: w.objectivesDone ?? 0,
  };
}

/**
 * Money the house gives (the weekly game's winnings, a secret table's reward): into the bankroll,
 * counted as money put in, like a buyback's, so the leaderboard still ranks what people win at
 * the tables.
 */
export function creditGift(wallet: Wallet, amount: number) {
  wallet.stats.granted = (wallet.stats.granted ?? wallet.stats.rebuys * OLD_GRANT) + amount;
  wallet.bankroll += amount;
  wallet.history.push(wallet.bankroll);
}

/**
 * Your first visit to a secret themed table: its card back joins your collection and FIND_REWARD
 * goes in your bankroll. False if you'd found it before, and nothing changes.
 */
export function findSecretTable(wallet: Wallet, theme: string): boolean {
  if (wallet.backs?.includes(theme)) return false;
  wallet.backs = [...(wallet.backs ?? []), theme];
  creditGift(wallet, FIND_REWARD);
  return true;
}

/** Adds a buyback's winnings to a wallet, counted as money put in for profit. */
export function creditBuyback(wallet: Wallet, amount: number) {
  wallet.stats.granted = (wallet.stats.granted ?? wallet.stats.rebuys * OLD_GRANT) + amount;
  wallet.stats.rebuys++;
  wallet.bankroll += amount;
  wallet.history.push(wallet.bankroll);
}
