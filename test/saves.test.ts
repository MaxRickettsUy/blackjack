import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { OPEN_GAMES, openTable, reconcileChips, restoreTable, saveTable, type TableSnapshot } from '../server/games.ts';
import { Room } from '../server/room.ts';
import { Wallets, profitOf } from '../server/wallets.ts';

/** Saving and restoring across games (docs/casino-plan.md, 1.4). */

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-08T15:00:00Z').getTime() });
  mock.method(Math, 'random', () => 0.99); // no NPCs
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

const v2Room: TableSnapshot = {
  code: 'OLDS',
  round: 12,
  public: true,
  players: [{ token: 'tok-old-player-0001', id: 'p1', name: 'Ana', seat: 2, bet: 25 }],
};

describe('saved tables', () => {
  test('a table saved before the casino (no game) comes back as blackjack', () => {
    const wallets = new Wallets(() => false, 1000);
    const t = restoreTable(v2Room, () => {}, wallets);
    assert.ok(t instanceof Room);
    assert.equal(t!.game, 'blackjack');
    assert.equal(t!.players.get('tok-old-player-0001')!.seat, 2);
  });

  test('a blackjack table saves its game', () => {
    const wallets = new Wallets(() => false, 1000);
    const room = new Room('ABCD', () => {}, wallets);
    room.join('tok-new-player-0001', 'Bo', 'UTC');
    const saved = room.snapshot();
    assert.equal(saved.game, 'blackjack');
    const back = restoreTable(JSON.parse(JSON.stringify(saved)), () => {}, wallets)!;
    assert.equal(back.game, 'blackjack');
    assert.equal(back.code, 'ABCD');
  });

  test("a saved Hold'em table comes back where Hold'em is open, and is left out where it isn't", () => {
    const wallets = new Wallets(() => false, 1000);
    const poker = { game: 'holdem', code: 'POKR', hand: 4, public: true, stakes: { small: 1, big: 2 }, button: 2, players: [] } as TableSnapshot;
    const back = restoreTable(poker, () => {}, wallets);
    if (OPEN_GAMES.includes('holdem')) assert.equal(back?.game, 'holdem');
    else assert.equal(back, null);
  });
});

describe('chips on tables', () => {
  test('chips on a table that did not come back return to the bankroll', () => {
    const wallets = new Wallets(() => false, 1000);
    const w = wallets.get('tok-poker-player-01');
    w.bankroll = 800;
    w.onTables = 200;
    const refunded = reconcileChips(wallets, []);
    assert.equal(refunded.get('tok-poker-player-01'), 200);
    assert.equal(w.bankroll, 1000);
    assert.equal(w.onTables, undefined);
  });

  test('wallets with nothing on tables are left alone', () => {
    const wallets = new Wallets(() => false, 1000);
    const w = wallets.get('tok-plain-player-01');
    const refunded = reconcileChips(wallets, []);
    assert.equal(refunded.size, 0);
    assert.equal(w.bankroll, 1000);
  });

  test('profit and the buyback check count chips on tables', () => {
    const wallets = new Wallets(() => false, 1000);
    const room = new Room('ABCD', () => {}, wallets);
    const p = room.join('tok-poker-player-02', 'Cy', 'UTC');
    p.wallet.bankroll = 5;
    p.wallet.onTables = 100;
    assert.equal(profitOf(p.wallet), 105 - 1000);
    assert.throws(() => room.buybackFloor('tok-poker-player-02'), /below \$10/, 'chips on a poker table block a buyback');
    p.wallet.onTables = 0;
    assert.equal(room.buybackFloor('tok-poker-player-02'), 10);
  });
});

describe("a table's idle time", () => {
  const HOUR = 60 * 60 * 1000;

  test('carries on across a restart, so an empty table is still forgotten on time after its last use', () => {
    for (const game of ['blackjack', 'holdem', 'roulette'] as const) {
      const wallets = new Wallets(() => false, 1000);
      const table = openTable(game, 'IDLE', () => {}, wallets);
      table.lastActive = Date.now() - 20 * 60 * 1000;
      const saved = JSON.parse(JSON.stringify(saveTable(table))) as TableSnapshot;
      const back = restoreTable(saved, () => {}, new Wallets(() => false, 1000))!;
      assert.equal(back.lastActive, table.lastActive, `${game}: twenty minutes idle, not none`);
      table.destroy();
      back.destroy();
    }
  });

  test('a save from before it was kept counts from the restart, and a time in the future is ignored', () => {
    const wallets = new Wallets(() => false, 1000);
    const table = openTable('blackjack', 'IDLE', () => {}, wallets);
    const { lastActive: _, ...old } = saveTable(table);
    const fromOld = restoreTable(old as TableSnapshot, () => {}, wallets)!;
    assert.ok(Date.now() - fromOld.lastActive < 1000);
    const ahead = restoreTable({ ...saveTable(table), lastActive: Date.now() + HOUR }, () => {}, wallets)!;
    assert.ok(ahead.lastActive <= Date.now());
    for (const t of [table, fromOld, ahead]) t.destroy();
  });
});
