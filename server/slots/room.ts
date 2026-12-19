import { randomInt } from 'node:crypto';
import { BETS, type SlotsView, type Spin } from '../../shared/slots.ts';
import { noteObjectives } from '../objectives.ts';
import { GameError, Table, type Seat } from '../table.ts';
import type { Wallets } from '../wallets.ts';
import { Jackpot } from './jackpot.ts';
import { spin, symbol, type Draw } from './spin.ts';

interface Machine extends Seat {
  last: Spin | null;
  lastSerial: number;
}

export interface SlotsSnapshot {
  game: 'slots';
  code: string;
  look: string | null;
  public: boolean;
  players: Pick<Machine, 'token' | 'id' | 'name' | 'seat' | 'last' | 'lastSerial'>[];
}

const seats = 6;

/** Each person spins independently. A whole cascade settles in one transaction, before
 * any animation. Free spins travel with the wallet, even if this lounge closes. */
export class SlotsRoom extends Table<Machine, never> {
  readonly game = 'slots';

  constructor(code: string, private readonly onChange: (room: SlotsRoom) => void, wallets: Wallets,
    look: string | null = null, private readonly draw: Draw = initial => symbol(randomInt(10000), initial),
    private readonly jackpot: Jackpot = new Jackpot()) {
    super(code, wallets, { seats, npcs: false, npcBankroll: 0 }, look);
  }

  protected get betweenHands() { return true; }
  protected newPlayer(seat: Seat): Machine { return { ...seat, last: null, lastSerial: 0 }; }
  protected newNpc(): never { throw new Error('Only people play slots.'); }
  protected vacate(p: Machine) { p.last = null; }
  protected leaveMidHand() {}
  protected changed() { this.onChange(this); }
  stakedFor() { return 0; }

  play(token: string, bet: number, serial: number, free: boolean) {
    const p = this.seated(token);
    const w = p.wallet;
    const stats = w.games?.slots ?? { spins: 0, freeSpins: 0, bonuses: 0, won: 0, biggestWin: 0, net: 0 };
    // Reject stale taps and retries. In particular, a delayed free spin must never charge.
    if (serial !== stats.spins + stats.freeSpins || free !== !!w.slotBonus)
      throw new GameError('That spin is already settled. Refresh to see the latest result.');
    if (!BETS.includes(bet) || (w.slotBonus && w.slotBonus.bet !== bet)) throw new GameError('Choose a valid slot bet.');
    const cost = free ? 0 : bet;
    if (w.bankroll < cost) throw new GameError('You don’t have enough for that bet.');
    const result = spin(bet, w.slotBonus ?? null, this.draw);
    const wonJackpot = free ? 0 : this.jackpot.spin(bet, p.name);
    if (wonJackpot) {
      result.jackpot = wonJackpot;
      result.paid += wonJackpot;
      result.total += wonJackpot;
    }
    p.last = result;
    p.lastSerial = serial + 1;
    w.slotBonus = result.bonus ?? undefined;
    w.bankroll += result.paid - cost;
    w.games ??= {};
    w.games.slots = stats;
    stats.net += result.paid - cost;
    if (free) stats.freeSpins++;
    else {
      stats.spins++;
      if (result.bonus) stats.bonuses++;
    }
    if (wonJackpot) stats.biggestWin = Math.max(stats.biggestWin, result.paid - cost);
    if (!result.bonus) {
      if (result.total > bet) stats.won++;
      stats.biggestWin = Math.max(stats.biggestWin, result.total - bet);
    }
    noteObjectives(w, [
      ...(!free ? (['slots.spin'] as const) : []),
      ...(!free && result.bonus ? (['slots.bonus'] as const) : []),
      ...(!result.bonus && result.total > bet ? (['slots.ahead'] as const) : []),
    ]);
    w.lastSeen = Date.now();
    w.stats.peak = Math.max(w.stats.peak, w.bankroll);
    w.history.push(w.bankroll);
    if (w.history.length > 80) w.history.splice(0, w.history.length - 80);
    this.emit();
  }

  view(): SlotsView {
    return {
      game: this.game, code: this.code, seats, deadline: null, now: Date.now(), waiting: [],
      public: this.isPublic, theme: this.dressedIn, secret: !!this.theme, nets: this.sessionNets(),
      jackpot: this.jackpot.view(),
      players: this.seatedPlayers().map(p => {
        const stats = p.wallet.games?.slots;
        const serial = (stats?.spins ?? 0) + (stats?.freeSpins ?? 0);
        return {
          id: p.id, name: p.name, emoji: p.wallet.emoji ?? null, seat: p.seat!, npc: false,
          connected: p.sockets > 0, bank: p.wallet.bankroll, last: serial === p.lastSerial ? p.last : null,
          serial, bonus: p.wallet.slotBonus ?? null,
        };
      }),
    };
  }

  snapshot(): SlotsSnapshot {
    return {
      game: this.game, code: this.code, look: this.look, public: this.isPublic,
      players: this.seatedPlayers().map(({ token, id, name, seat, last, lastSerial }) => ({ token, id, name, seat, last, lastSerial })),
    };
  }

  static restore(saved: SlotsSnapshot, onChange: (room: SlotsRoom) => void, wallets: Wallets, jackpot: Jackpot = new Jackpot()) {
    const room = new SlotsRoom(saved.code, onChange, wallets, saved.look, undefined, jackpot);
    room.isPublic = saved.public && !room.theme;
    for (const p of saved.players) {
      room.players.set(p.token, { ...p, wallet: wallets.get(p.token), sockets: 0, inRound: false,
        leaving: false, npc: null, waitingForSeat: false, awaySince: Date.now() });
    }
    return room;
  }
}
