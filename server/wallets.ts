import type { PlayerStats } from '../shared/types.ts';
import { RULES } from './room.ts';

/**
 * A player's money, kept per browser token rather than per table, so the same bankroll follows
 * them to any table they sit at. Bet history and stats travel with it.
 */
export interface Wallet {
  token: string;
  bankroll: number;
  /** Bankroll after each settled round or rebuy, oldest first. */
  history: number[];
  stats: PlayerStats;
  /** When the wallet was last used, so long-abandoned ones can be forgotten. */
  lastSeen: number;
}

/** Wallets nobody has touched in this long are forgotten. */
const WALLET_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export class Wallets {
  private readonly map = new Map<string, Wallet>();

  /** The wallet for this token, opened with the starting bankroll the first time it's seen. */
  get(token: string): Wallet {
    let w = this.map.get(token);
    if (!w) {
      w = {
        token,
        bankroll: RULES.startingBankroll,
        history: [RULES.startingBankroll],
        stats: { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: RULES.startingBankroll, rebuys: 0 },
        lastSeen: Date.now(),
      };
      this.map.set(token, w);
    }
    return w;
  }

  has(token: string) {
    return this.map.has(token);
  }

  /** Adopt a wallet from saved data, e.g. on restart or when migrating per-table bankrolls. */
  put(w: Wallet) {
    this.map.set(w.token, w);
  }

  /**
   * Saved form. `onTables` gives the money a token has staked in rounds still being played, which
   * goes back into the wallet so a restart mid-hand never costs anyone.
   */
  snapshot(onTables: (token: string) => number): Wallet[] {
    return [...this.map.values()].map((w) => ({ ...w, bankroll: w.bankroll + onTables(w.token) }));
  }

  /** Forget wallets idle for months that aren't sitting at any table. */
  prune(inUse: (token: string) => boolean) {
    const cutoff = Date.now() - WALLET_TTL_MS;
    for (const [token, w] of this.map) if (w.lastSeen < cutoff && !inUse(token)) this.map.delete(token);
  }
}
