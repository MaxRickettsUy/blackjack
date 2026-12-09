import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { openTable, parsePermanent } from '../server/games.ts';
import { Wallets } from '../server/wallets.ts';

describe('permanent tables (PERMANENT_TABLES)', () => {
  test('bare codes are blackjack tables', () => {
    const { tables, warnings } = parsePermanent('HOME, maxx');
    assert.deepEqual([...tables], [
      ['HOME', 'blackjack'],
      ['MAXX', 'blackjack'],
    ]);
    assert.deepEqual(warnings, []);
  });

  test('a code can name its game', () => {
    const { tables } = parsePermanent('HOME:blackjack,DEAL:Blackjack');
    assert.equal(tables.get('HOME'), 'blackjack');
    assert.equal(tables.get('DEAL'), 'blackjack');
  });

  test("Hold'em tables are refused until the game is open", () => {
    const { tables, warnings } = parsePermanent('POKR:holdem');
    assert.equal(tables.size, 0);
    assert.match(warnings[0], /Texas Hold'em isn't open yet/);
  });

  test('bad entries are skipped with a warning; the rest still open', () => {
    const { tables, warnings } = parsePermanent('HOME,TOOLONG,AB,POKR:chess,A1B2,HOME:holdem,,');
    assert.deepEqual([...tables.keys()], ['HOME']);
    assert.equal(warnings.length, 5);
    assert.match(warnings.find((w) => w.includes('chess'))!, /isn't a game/);
  });
});

describe('opening tables', () => {
  test('a blackjack table plays blackjack; other games refuse until they open', () => {
    const wallets = new Wallets(() => false);
    const t = openTable('blackjack', 'ABCD', () => {}, wallets);
    assert.equal(t.game, 'blackjack');
    assert.equal(t.code, 'ABCD');
    assert.throws(() => openTable('holdem', 'POKR', () => {}, wallets), /isn't open yet/);
  });
});
