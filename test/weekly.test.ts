import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { creditWeekly, weeklyAvailable } from '../server/weekly.ts';
import { buybacksLeft, noteBuyback } from '../server/buyback.ts';
import { Wallets, profitOf } from '../server/wallets.ts';
import { STARTING_BANKROLL, moneyIn } from '../shared/types.ts';

const at = (iso: string) => new Date(iso).getTime();
const DAY = 24 * 60 * 60 * 1000;

describe('the weekly game', () => {
  test('a wallet saved when it was the daily game keeps its date', () => {
    const wallets = new Wallets(() => false, 1000);
    const w = { ...wallets.get('tok-weekly-player-1'), token: 'tok-weekly-player-2', dailyAt: at('2026-12-08T14:00:00Z') };
    delete (w as { weeklyAt?: number }).weeklyAt;
    wallets.put(w);
    const back = wallets.get('tok-weekly-player-2');
    assert.equal(back.weeklyAt, at('2026-12-08T14:00:00Z'));
    assert.equal('dailyAt' in back, false);
  });

  test("a new player's first comes a week on; a player from before the weekly game can play now", () => {
    const w = new Wallets(() => false, 1000).get('tok-weekly-player-1');
    assert.equal(weeklyAvailable(w, 'America/New_York'), false, "the welcome is the first week's");
    assert.equal(weeklyAvailable(w, 'America/New_York', Date.now() + 6 * DAY), false, 'six days on');
    assert.equal(weeklyAvailable(w, 'America/New_York', Date.now() + 7 * DAY), true, 'a week on');
    delete w.weeklyAt;
    assert.equal(weeklyAvailable(w, 'America/New_York'), true);
  });

  test('back on the seventh calendar day in your own time zone', () => {
    const w = new Wallets(() => false, 1000).get('tok-weekly-player-1');
    w.weeklyAt = at('2026-12-08T14:00:00Z'); // a Tuesday, 9am in New York
    assert.equal(weeklyAvailable(w, 'America/New_York', at('2026-12-09T14:00:00Z')), false, 'the next day');
    assert.equal(weeklyAvailable(w, 'America/New_York', at('2026-12-15T04:00:00Z')), false, '11pm on the Monday');
    assert.equal(weeklyAvailable(w, 'America/New_York', at('2026-12-15T06:00:00Z')), true, '1am the next Tuesday, six days and 16 hours on');
  });

  test('whatever time zone you claim, never under six days apart', () => {
    const w = new Wallets(() => false, 1000).get('tok-weekly-player-1');
    w.weeklyAt = at('2026-12-10T23:30:00Z');
    for (const zone of ['Pacific/Pago_Pago', 'America/Los_Angeles', 'Europe/London', 'Asia/Tokyo', 'Pacific/Kiritimati'])
      assert.equal(weeklyAvailable(w, zone, w.weeklyAt + 6 * DAY - 60_000), false, zone);
    // 11:30pm in London, then 12:30am in London six days and an hour on: a new week there.
    assert.equal(weeklyAvailable(w, 'Europe/London', at('2026-12-17T00:30:00Z')), true);
  });

  test('an unknown time zone counts as UTC', () => {
    const w = new Wallets(() => false, 1000).get('tok-weekly-player-1');
    w.weeklyAt = at('2026-12-10T01:00:00Z');
    assert.equal(weeklyAvailable(w, 'Not/AZone', at('2026-12-16T23:00:00Z')), false);
    assert.equal(weeklyAvailable(w, 'Not/AZone', at('2026-12-17T00:30:00Z')), true);
  });

  test('winnings go to the bankroll as money given, not profit, and not as a buyback', () => {
    const w = new Wallets(() => false, 1000).get('tok-weekly-player-1');
    const profit = profitOf(w);
    creditWeekly(w, 250);
    assert.equal(w.bankroll, 1250);
    assert.equal(profitOf(w), profit, 'profit unchanged');
    assert.equal(w.stats.rebuys, 0, 'not counted as a buyback');
  });
});

describe('buybacks a day', () => {
  test('three a calendar day in your own time zone, counted as they start', () => {
    const w = new Wallets(() => false, 1000).get('tok-buyback-player-1');
    w.tz = 'America/New_York';
    const morning = at('2026-12-10T14:00:00Z'); // 9am on the 10th
    assert.deepEqual(buybacksLeft(w, morning), { left: 3, day: '2026-12-10' });
    noteBuyback(w, morning);
    noteBuyback(w, morning + 1000);
    assert.equal(buybacksLeft(w, morning).left, 1);
    noteBuyback(w, morning + 2000);
    assert.equal(buybacksLeft(w, at('2026-12-11T04:59:00Z')).left, 0, '11:59pm the same day');
    assert.deepEqual(buybacksLeft(w, at('2026-12-11T05:00:00Z')), { left: 3, day: '2026-12-11' }, 'midnight: three more');
    assert.equal(w.buybacks?.length, 3);
    noteBuyback(w, at('2026-12-11T15:00:00Z'));
    assert.equal(w.buybacks?.length, 3, 'only the last three are kept');
    assert.equal(buybacksLeft(w, at('2026-12-11T16:00:00Z')).left, 2);
  });

  test('without a time zone, the day is UTC', () => {
    const w = new Wallets(() => false, 1000).get('tok-buyback-player-1');
    noteBuyback(w, at('2026-12-10T23:00:00Z'));
    assert.deepEqual(buybacksLeft(w, at('2026-12-10T23:30:00Z')), { left: 2, day: '2026-12-10' });
    assert.equal(buybacksLeft(w, at('2026-12-11T00:30:00Z')).left, 3);
  });
});

describe('the starting bankroll', () => {
  test('a new wallet starts with $500, counted as money put in', () => {
    const w = new Wallets(() => false).get('tok-new-player-0001');
    assert.equal(STARTING_BANKROLL, 500);
    assert.equal(w.bankroll, 500);
    assert.equal(w.stats.start, 500);
    assert.equal(profitOf(w), 0);
  });

  test("a wallet from before 1.0 started with $1,000, and each old rebuy gave $1,000", () => {
    const stats = { hands: 0, won: 0, lost: 0, pushed: 0, blackjacks: 0, peak: 1000, rebuys: 2 };
    assert.equal(moneyIn(stats), 3000);
    assert.equal(moneyIn({ ...stats, granted: 400 }), 1400);
  });
});
