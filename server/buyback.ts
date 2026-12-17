import { randomInt } from 'node:crypto';
import { BUYBACK_MAX, BUYBACKS_PER_DAY, type BuybackGame, type BuybackMove, type BuybackView, HIGHLOW_RANKS } from '../shared/buyback.ts';
import type { Card, Suit } from '../shared/types.ts';
import { dayOf } from './daily.ts';
import { validTimeZone } from './npc.ts';
import type { Wallet } from './wallets.ts';

/**
 * The server side of the buyback mini games. Every outcome is decided here, from a secure random
 * source; a game in progress keeps its hidden state (the scratch card's panels, the high–low
 * deck) on the server and shows the browser only what's been revealed.
 *
 * One game per player at a time: asking again returns the same one, so leaving halfway can't
 * reroll it. One left untouched for ABANDON_MS is settled at whatever it had secured.
 */

const GAMES: BuybackGame[] = ['wheel', 'plinko', 'scratch', 'highlow'];
const ABANDON_MS = 15 * 60 * 1000;

const pick = <T>(list: readonly T[]) => list[randomInt(list.length)];

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

interface Session {
  game: BuybackGame;
  floor: number;
  touched: number;
  view: BuybackView;
  /** Scratch card: every panel's value. High–low: the shuffled deck still to come. */
  hidden: { cells?: number[]; deck?: Card[] };
}

/** At least the floor ($10), at most $1,000. */
const prize = (value: number, floor: number) => Math.min(BUYBACK_MAX, Math.max(floor, value));

function start(game: BuybackGame, floor: number): Session {
  const base = { game, floor, touched: Date.now(), hidden: {} as Session['hidden'] };
  switch (game) {
    case 'wheel': {
      // Twelve segments, small and big prizes spread around the wheel: about $146 on average,
      // and one segment in twelve is $1,000.
      const segments = [1000, 25, 50, 100, 25, 50, 250, 25, 50, 100, 25, 50].map((v) => prize(v, floor));
      const result = randomInt(segments.length);
      return { ...base, view: { game, segments, result, payout: segments[result], done: true } };
    }
    case 'plinko': {
      // Eight rows of pegs: each bounce is a fair coin, so the middle slots are the likeliest and
      // the $1,000 edges come up once in 128 drops. About $144 on average.
      const rows = 8;
      const slots = [1000, 500, 250, 100, 25, 100, 250, 500, 1000].map((v) => prize(v, floor));
      const path = Array.from({ length: rows }, () => randomInt(2));
      const slot = path.reduce((a, b) => a + b, 0);
      return { ...base, view: { game, rows, slots, path, payout: slots[slot], done: true } };
    }
    case 'scratch': {
      // Keep the best of three panels: mostly small prizes, with a top panel of $250, or $1,000 on
      // one card in eight (so a $1,000 win about once in 24 cards). About $157 on average.
      const top = randomInt(8) === 0 ? 1000 : 250;
      const cells = shuffle([top, 100, 50, 50, 25, 25, 10, 10, 10].map((v) => prize(v, floor)));
      return {
        ...base,
        hidden: { cells },
        view: { game, cells: Array(9).fill(null), picks: [], picksLeft: 3, payout: null, done: false },
      };
    }
    case 'highlow': {
      const suits: Suit[] = ['S', 'H', 'D', 'C'];
      const deck = shuffle(suits.flatMap((suit) => HIGHLOW_RANKS.map((rank): Card => ({ id: `hl-${rank}${suit}`, rank, suit }))));
      const card = deck.pop()!;
      // The minimum is guaranteed; each right guess climbs to the next prize. Six right guesses
      // reach $1,000; about $178 on average with perfect play, less in practice.
      const ladder = [floor, ...[25, 50, 100, 250, 500, 1000].filter((v) => v > floor)];
      return { ...base, hidden: { deck }, view: { game, card, ladder, step: 0, last: null, payout: null, done: false } };
    }
  }
}

const rankOf = (c: Card) => HIGHLOW_RANKS.indexOf(c.rank as (typeof HIGHLOW_RANKS)[number]);

/** Plays a move; returns true if it was a valid one. */
function play(s: Session, move: BuybackMove): boolean {
  const v = s.view;
  if (v.done) return false;
  if (v.game === 'scratch' && move.kind === 'scratch') {
    const cell = Math.floor(move.cell);
    if (!(cell >= 0 && cell < 9) || v.picks.includes(cell) || v.picksLeft === 0) return false;
    v.cells[cell] = s.hidden.cells![cell];
    v.picks.push(cell);
    v.picksLeft--;
    if (v.picksLeft === 0) {
      v.payout = Math.max(...v.picks.map((i) => s.hidden.cells![i]));
      v.cells = [...s.hidden.cells!]; // show what was under the rest
      v.done = true;
    }
    return true;
  }
  if (v.game === 'highlow' && move.kind === 'guess') {
    const next = s.hidden.deck!.pop();
    if (!next) return false;
    const diff = rankOf(next) - rankOf(v.card);
    v.card = next;
    if (diff === 0) v.last = 'tie'; // same rank: no change, guess again
    else if (diff > 0 === move.higher) {
      v.step++;
      v.last = 'right';
      if (v.step === v.ladder.length - 1) {
        v.payout = v.ladder[v.step]; // top of the ladder: banked
        v.done = true;
      }
    } else {
      v.last = 'wrong';
      v.payout = v.ladder[0];
      v.done = true;
    }
    return true;
  }
  if (v.game === 'highlow' && move.kind === 'cashout') {
    v.payout = v.ladder[v.step];
    v.done = true;
    return true;
  }
  return false;
}

/** What a game left halfway has secured: the scratch card's best panel so far, the ladder's step. */
function settle(s: Session): number {
  const v = s.view;
  if (v.game === 'scratch') return v.picks.length ? Math.max(...v.picks.map((i) => s.hidden.cells![i])) : s.floor;
  if (v.game === 'highlow') return v.ladder[v.step];
  return v.payout ?? s.floor;
}

/**
 * How many buybacks a wallet can still start today, BUYBACKS_PER_DAY a calendar day in the time
 * zone it last sat down in (UTC if unknown), and that day (like 2026-12-10) for the browser, which
 * counts a new day of its own as a fresh three. A buyback counts when it starts, not when it's
 * collected, so leaving one can't free its place.
 */
export function buybacksLeft(wallet: Wallet, now = Date.now()): { left: number; day: string } {
  const zone = validTimeZone(wallet.tz) ? wallet.tz : 'UTC';
  const day = dayOf(now, zone);
  const used = (wallet.buybacks ?? []).filter((t) => dayOf(t, zone) === day).length;
  return { left: Math.max(0, BUYBACKS_PER_DAY - used), day };
}

/** Counts a buyback just started. Only the last BUYBACKS_PER_DAY are kept: no more are needed. */
export function noteBuyback(wallet: Wallet, now = Date.now()) {
  wallet.buybacks = [...(wallet.buybacks ?? []), now].slice(-BUYBACKS_PER_DAY);
}

export class Buybacks {
  private readonly sessions = new Map<string, Session>();

  /**
   * The player's game: the one not yet collected (finished or not), or a new random one paying at
   * least `floor`. A finished game stays until it's collected, so asking again can't reroll a
   * wheel or chip drop, which arrive already decided. With `game` (development only, to try
   * each), a new game of that kind replaces any open one.
   */
  begin(token: string, floor: number, game?: BuybackGame): BuybackView {
    let s = this.sessions.get(token);
    if (game || !s) {
      s = start(game ?? pick(GAMES), floor);
      this.sessions.set(token, s);
    }
    s.touched = Date.now();
    return s.view;
  }

  /** The player's game as it stands, without starting one. */
  current(token: string): BuybackView | null {
    return this.sessions.get(token)?.view ?? null;
  }

  /** A move in the player's game, or null if there's no game or the move isn't valid. */
  move(token: string, move: BuybackMove): BuybackView | null {
    const s = this.sessions.get(token);
    if (!s || !play(s, move)) return null;
    s.touched = Date.now();
    return s.view;
  }

  /**
   * The winnings of a finished game, once: the game is closed and its payout returned, for the
   * room to credit. Null if there's nothing finished to collect.
   */
  collect(token: string): number | null {
    const s = this.sessions.get(token);
    if (!s || !s.view.done || s.view.payout === null) return null;
    this.sessions.delete(token);
    return s.view.payout;
  }

  /** Games untouched for 15 minutes, settled at what they'd secured: token and payout for each. */
  abandoned(): [string, number][] {
    const cutoff = Date.now() - ABANDON_MS;
    const out: [string, number][] = [];
    for (const [token, s] of this.sessions) {
      if (s.touched < cutoff) {
        out.push([token, s.view.done && s.view.payout !== null ? s.view.payout : settle(s)]);
        this.sessions.delete(token);
      }
    }
    return out;
  }
}
