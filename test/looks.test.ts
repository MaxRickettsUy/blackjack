import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { openTable, restoreTable } from '../server/games.ts';
import { HoldemRoom } from '../server/holdem/room.ts';
import { Room } from '../server/room.ts';
import { Wallets, findSecretTable, profitOf } from '../server/wallets.ts';
import { FIND_REWARD } from '../shared/themes.ts';
import { giveGifts } from '../server/gifts.ts';

/** Collected card backs as table looks (docs/casino-plan.md, part 3). */

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-08T15:00:00Z').getTime() });
  mock.method(Math, 'random', () => 0.99); // no NPCs
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('a table wearing a look', () => {
  test("is dressed in the theme but keeps normal stakes, can be listed, and isn't secret", () => {
    const wallets = new Wallets(() => false);
    const room = new Room('ABCD', () => {}, wallets, 'WEED');
    room.join('t-ana', 'Ana', 'UTC');
    room.connect('t-ana');
    const v = room.view();
    assert.equal(v.theme, 'WEED', 'dressed in the green table');
    assert.equal(v.secret, false);
    assert.equal(v.rules.minBet, 10, "not the green table's $420 minimum");
    assert.equal(v.public, true);
    room.setPublic('t-ana', false);
    room.setPublic('t-ana', true);
    assert.equal(room.view().public, true, 'it can be listed and unlisted like any table');
  });

  test('the lobby says only "Themed table", never which', () => {
    const wallets = new Wallets(() => false);
    const room = new Room('ABCD', () => {}, wallets, 'MEOW');
    room.join('t-ana', 'Ana', 'UTC');
    room.connect('t-ana');
    const l = room.listing()!;
    assert.equal(l.themed, true);
    assert.equal(l.theme, null, 'the theme is not named');
  });

  test('a secret table ignores a look and stays itself', () => {
    const wallets = new Wallets(() => false);
    const room = new Room('MEOW', () => {}, wallets, 'WEED');
    assert.equal(room.view().theme, 'MEOW');
    assert.equal(room.view().secret, true);
    assert.equal(room.look, null);
  });

  test('an unknown look is the classic table', () => {
    const wallets = new Wallets(() => false);
    assert.equal(new Room('ABCD', () => {}, wallets, 'NOPE').view().theme, null);
  });

  test('the look survives a restart, at blackjack and at Hold’em', () => {
    const wallets = new Wallets(() => false);
    const bj = openTable('blackjack', 'ABCD', () => {}, wallets, undefined, 'XMAS');
    bj.join('t-ana', 'Ana', 'UTC');
    const bjBack = restoreTable(JSON.parse(JSON.stringify(bj.snapshot())), () => {}, wallets)!;
    assert.equal(bjBack.view().theme, 'XMAS');
    assert.equal(bjBack.view().secret, false);

    const pk = openTable('holdem', 'POKR', () => {}, wallets, '5-10', 'WOOF') as HoldemRoom;
    pk.join('t-bo', 'Bo', 'UTC');
    const pkBack = restoreTable(JSON.parse(JSON.stringify(pk.snapshot())), () => {}, wallets) as HoldemRoom;
    assert.equal(pkBack.view().theme, 'WOOF');
    assert.equal(pkBack.stakes.big, 10, 'and its stakes');
  });
});

describe('finding a secret table', () => {
  test('the first visit adds its card back and $1,000, as money given; a second visit adds nothing', () => {
    const w = new Wallets(() => false).get('tok-finder-0000001');
    const profit = profitOf(w);
    assert.equal(FIND_REWARD, 1_000);
    assert.equal(findSecretTable(w, 'YINZ'), true);
    assert.deepEqual(w.backs, ['YINZ']);
    assert.equal(w.bankroll, 1_000 + FIND_REWARD);
    assert.equal(profitOf(w), profit, 'not counted as profit, so the leaderboard ranks play');
    assert.equal(w.stats.rebuys, 0, 'not a buyback');

    assert.equal(findSecretTable(w, 'YINZ'), false);
    assert.deepEqual(w.backs, ['YINZ']);
    assert.equal(w.bankroll, 1_000 + FIND_REWARD, 'paid once per table');

    assert.equal(findSecretTable(w, 'WOOF'), true, 'each table pays once');
    assert.equal(w.bankroll, 1_000 + 2 * FIND_REWARD);
  });
});

describe('the Christmas gift', () => {
  const at = (iso: string) => new Date(iso).getTime();

  test('from Christmas Day where you are, XMAS and $1,000, once', () => {
    const w = new Wallets(() => false).get('tok-christmas-00001');
    assert.deepEqual(giveGifts(w, 'America/New_York', at('2026-12-24T23:00:00-05:00')), [], 'not on Christmas Eve');
    assert.equal(w.bankroll, 1_000);
    assert.deepEqual(giveGifts(w, 'America/New_York', at('2026-12-25T00:30:00-05:00')), [{ theme: 'XMAS', kicker: 'Merry Christmas' }]);
    assert.deepEqual(w.backs, ['XMAS']);
    assert.equal(w.bankroll, 1_000 + FIND_REWARD);
    assert.deepEqual(giveGifts(w, 'America/New_York', at('2026-12-26T12:00:00-05:00')), [], 'once');
    assert.equal(w.bankroll, 1_000 + FIND_REWARD);
  });

  test('it goes by your own time zone, and later visits still get it', () => {
    const tokyo = new Wallets(() => false).get('tok-christmas-00002');
    const la = new Wallets(() => false).get('tok-christmas-00003');
    const moment = at('2026-12-25T02:00:00Z'); // Christmas morning in Tokyo, Christmas Eve in Los Angeles
    assert.equal(giveGifts(tokyo, 'Asia/Tokyo', moment).length, 1);
    assert.equal(giveGifts(la, 'America/Los_Angeles', moment).length, 0);
    assert.equal(giveGifts(la, 'America/Los_Angeles', at('2027-01-10T12:00:00Z')).length, 1, 'still there after Christmas');
  });

  test('someone who found the Holiday table already gets nothing more', () => {
    const w = new Wallets(() => false).get('tok-christmas-00004');
    findSecretTable(w, 'XMAS');
    const bank = w.bankroll;
    assert.deepEqual(giveGifts(w, 'UTC', at('2026-12-25T12:00:00Z')), []);
    assert.equal(w.bankroll, bank);
  });
});
