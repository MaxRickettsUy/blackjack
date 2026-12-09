import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Wallets } from '../server/wallets.ts';

/** The leaderboard overall and by game (docs/casino-plan.md, 2d). */

function wallets() {
  const ws = new Wallets(() => false);
  // Ana: blackjack only, up $300. Bo: Hold'em only, up $500. Cy: both, blackjack -$100, Hold'em +$150.
  const ana = ws.get('t-ana');
  Object.assign(ana, { name: 'Ana', bankroll: 1300 });
  ana.stats.hands = 40;
  const bo = ws.get('t-bo');
  Object.assign(bo, { name: 'Bo', bankroll: 900, onTables: 600, games: { holdem: { hands: 30, won: 12, showdowns: 8, biggestPot: 400, net: 500 } } });
  const cy = ws.get('t-cy');
  Object.assign(cy, { name: 'Cy', bankroll: 1050, games: { holdem: { hands: 25, won: 9, showdowns: 6, biggestPot: 120, net: 150 } } });
  cy.stats.hands = 25;
  return ws;
}

test('overall: profit from everything, chips on tables included', () => {
  const b = wallets().leaderboard('t-cy', 10, 'all');
  assert.equal(b.game, 'all');
  assert.deepEqual(b.top.map((r) => [r.name, r.profit, r.hands]), [['Bo', 500, 30], ['Ana', 300, 40], ['Cy', 50, 50]]);
  assert.equal(b.you?.name, 'Cy');
});

test("Hold'em: ranked by Hold'em net, among those with 20 Hold'em hands", () => {
  const b = wallets().leaderboard('t-ana', 10, 'holdem');
  assert.deepEqual(b.top.map((r) => [r.name, r.profit]), [['Bo', 500], ['Cy', 150]]);
  assert.equal(b.you, null, "Ana has played no Hold'em");
  assert.equal(b.yourHands, 0);
});

test("blackjack: everything but Hold'em, among those with 20 blackjack hands", () => {
  const b = wallets().leaderboard(null, 10, 'blackjack');
  assert.deepEqual(b.top.map((r) => [r.name, r.profit]), [['Ana', 300], ['Cy', -100]]);
});

test("the profile shows Hold'em stats once there are some", () => {
  const ws = wallets();
  assert.equal(ws.profile('t-ana')!.holdem, null);
  assert.equal(ws.profile('t-bo')!.holdem!.hands, 30);
  assert.equal(ws.profile('t-bo')!.profit, 500, 'chips on the table count');
});
