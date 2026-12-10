import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { creditDaily, dailyAvailable } from '../server/daily.ts';
import { Wallets, profitOf } from '../server/wallets.ts';

const at = (iso: string) => new Date(iso).getTime();
const HOUR = 60 * 60 * 1000;

describe('the daily game', () => {
  test("a new player's first comes the next day; a player from before the daily game can play now", () => {
    const w = new Wallets(() => false).get('tok-daily-player-01');
    assert.equal(dailyAvailable(w, 'America/New_York'), false, 'the welcome is the first day\'s');
    assert.equal(dailyAvailable(w, 'America/New_York', Date.now() + 24 * HOUR), true);
    delete w.dailyAt;
    assert.equal(dailyAvailable(w, 'America/New_York'), true);
  });

  test('once a calendar day in your own time zone', () => {
    const w = new Wallets(() => false).get('tok-daily-player-01');
    w.dailyAt = at('2026-12-10T14:00:00Z'); // 9am in New York
    assert.equal(dailyAvailable(w, 'America/New_York', at('2026-12-10T23:00:00Z')), false, '6pm the same day');
    assert.equal(dailyAvailable(w, 'America/New_York', at('2026-12-11T06:00:00Z')), true, '1am the next day, 16 hours on');
  });

  test('at least 12 hours apart, so a new day straight after midnight waits', () => {
    const w = new Wallets(() => false).get('tok-daily-player-01');
    w.dailyAt = at('2026-12-11T04:00:00Z'); // 11pm in New York
    assert.equal(dailyAvailable(w, 'America/New_York', at('2026-12-11T06:00:00Z')), false, '1am, a new day but 2 hours on');
    assert.equal(dailyAvailable(w, 'America/New_York', at('2026-12-11T04:00:00Z') + 12 * HOUR), true, '12 hours on');
  });

  test("changing time zone can't fit in a second game the same day", () => {
    const w = new Wallets(() => false).get('tok-daily-player-01');
    w.dailyAt = at('2026-12-10T23:30:00Z'); // 11:30pm in London
    // Claiming to be in Tokyo, where it's already the 11th, 30 minutes on.
    assert.equal(dailyAvailable(w, 'Asia/Tokyo', at('2026-12-11T00:00:00Z')), false);
  });

  test('an unknown time zone counts as UTC', () => {
    const w = new Wallets(() => false).get('tok-daily-player-01');
    w.dailyAt = at('2026-12-10T01:00:00Z');
    assert.equal(dailyAvailable(w, 'Not/AZone', at('2026-12-10T20:00:00Z')), false);
    assert.equal(dailyAvailable(w, 'Not/AZone', at('2026-12-11T13:00:00Z')), true);
  });

  test('winnings go to the bankroll as money given, not profit, and not as a buyback', () => {
    const w = new Wallets(() => false).get('tok-daily-player-01');
    const profit = profitOf(w);
    creditDaily(w, 250);
    assert.equal(w.bankroll, 1250);
    assert.equal(profitOf(w), profit, 'profit unchanged');
    assert.equal(w.stats.rebuys, 0, 'not counted as a buyback');
  });
});
