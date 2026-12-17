import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { Room } from '../server/room.ts';
import { Wallets } from '../server/wallets.ts';
import { judgeBust, judgeLadies, judgePairs, sideProblem } from '../shared/sidebets.ts';
import type { Card, Rank, Suit } from '../shared/types.ts';

/** Blackjack's side bets: Perfect Pairs, Lucky Ladies and Bust It, judged and paid. */

let seq = 0;
const c = (s: string): Card => {
  const suit = s.slice(-1) as Suit;
  return { id: `t${seq++}`, rank: s.slice(0, -1) as Rank, suit };
};

describe('judging', () => {
  test('Perfect Pairs: mixed, coloured and perfect, by colour and suit', () => {
    assert.deepEqual(judgePairs(c('8H'), c('8S')), { pays: 6, label: 'Mixed pair' });
    assert.deepEqual(judgePairs(c('8H'), c('8D')), { pays: 12, label: 'Coloured pair' });
    assert.deepEqual(judgePairs(c('8C'), c('8C')), { pays: 25, label: 'Perfect pair' });
    assert.equal(judgePairs(c('KH'), c('QH')).pays, 0, 'two tens of different ranks are no pair');
  });

  test('Lucky Ladies: any 20, suited, matched, and two queens of hearts', () => {
    assert.equal(judgeLadies(c('KS'), c('QH'), false).pays, 4);
    assert.equal(judgeLadies(c('AD'), c('9C'), false).pays, 4, 'an ace and a nine make 20');
    assert.equal(judgeLadies(c('KS'), c('10S'), false).pays, 10);
    assert.equal(judgeLadies(c('JD'), c('JD'), false).pays, 25);
    assert.equal(judgeLadies(c('QH'), c('QH'), false).pays, 200);
    assert.equal(judgeLadies(c('QH'), c('QH'), true).pays, 1000, 'most of all with a dealer blackjack');
    assert.equal(judgeLadies(c('KS'), c('9H'), false).pays, 0, '19 loses');
    assert.equal(judgeLadies(c('AS'), c('KH'), false).pays, 0, 'a blackjack is 21, not 20');
  });

  test('Bust It: paid by the cards it took the dealer to bust; standing or a blackjack loses', () => {
    const hand = (...cs: string[]) => cs.map(c);
    assert.deepEqual(judgeBust(hand('10S', '6H', 'KD')), { pays: 1, label: 'Dealer bust with 3 cards' });
    assert.equal(judgeBust(hand('2S', '3H', '9D', 'KC')).pays, 2);
    assert.equal(judgeBust(hand('2S', '3H', '4D', '5C', 'KC')).pays, 9, '24 with five cards');
    assert.equal(judgeBust(hand('AS', '2H', '2D', '2C', '3S', '10H', '10D')).pays, 100, 'aces count as one once they must');
    assert.equal(judgeBust(hand('2S', '2H', '2D', '2C', '3S', '3H', '4D', 'KC')).pays, 250, '28 with eight cards');
    assert.equal(judgeBust(hand('10S', '7H')).pays, 0);
    assert.equal(judgeBust(hand('AS', 'KH')).pays, 0, 'a blackjack is no bust');
  });

  test('stakes are $5 to $100 in whole dollars, or 0 to take one off', () => {
    assert.equal(sideProblem('pairs', 5), null);
    assert.equal(sideProblem('bust', 0), null);
    assert.match(sideProblem('pairs', 4)!, /\$5 to \$100/);
    assert.match(sideProblem('ladies', 101)!, /\$5 to \$100/);
    assert.match(sideProblem('pairs', 7.5)!, /whole dollars/);
    assert.match(sideProblem('insurance', 5)!, /isn't a side bet/);
  });
});

// ─── At the table, with the shoe stacked ─────────────────────────────────

const START = new Date('2026-12-08T15:00:00Z').getTime();

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    mock.timers.tick(50);
    await new Promise((r) => setImmediate(r));
  }
}

/**
 * A table with one person, Ana, and the shoe stacked: cards come out in table order (Ana's first,
 * the dealer's up card, Ana's second, the dealer's hole card, then hits and the dealer's draws).
 */
function table(cards: string[]) {
  mock.method(Math, 'random', () => 0.99); // no NPCs
  const wallets = new Wallets(() => true, 1000);
  const room = new Room('SIDE', () => {}, wallets);
  const queue = cards.map(c);
  (room as unknown as { shoe: unknown }).shoe = {
    draw: () => queue.shift() ?? c('2C'),
    pastCut: false,
    remaining: 100,
    total: 312,
  };
  room.join('ana', 'Ana', 'UTC');
  room.connect('ana');
  return { room, ana: room.players.get('ana')! };
}

/** Plays the round out: Ana declines insurance and stands, until it settles. */
async function play(room: Room) {
  for (let i = 0; i < 400 && room.phase !== 'settling'; i++) {
    if (room.phase === 'insurance') room.insurance('ana', false);
    const turn = room.view().turn;
    if (turn?.options.stand) void room.act('ana', 'stand').catch(() => {});
    await pass(100);
  }
  assert.equal(room.phase, 'settling');
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('at the table', () => {
  test('two queens of hearts against a dealer who busts: every bet pays, each by its own table', async () => {
    // Ana: Q♥ Q♥ (20). Dealer: 6, 10, then draws a king and busts with three cards.
    const { room, ana } = table(['QH', '6S', 'QH', '10D', 'KC']);
    room.setBet('ana', 10);
    room.setSide('ana', 'pairs', 5);
    room.setSide('ana', 'ladies', 5);
    room.setSide('ana', 'bust', 5);
    room.setReady('ana', true);
    // Dealt, and the dealer can't have blackjack under a 6: Pairs and Ladies are settled already.
    for (let i = 0; i < 40 && room.phase !== 'playing'; i++) await pass(100);
    assert.equal(ana.wallet.bankroll, 1000 - 25 + 130 + 1005, 'perfect pair 25:1 and two queens of hearts 200:1, paid at once');
    assert.deepEqual(
      room.view().players[0].sideResults.map((r) => [r.kind, r.net]),
      [
        ['pairs', 125],
        ['ladies', 1000],
      ],
    );
    assert.equal(room.stakedFor('ana'), 10 + 5, 'the hand and Bust It still riding');
    await play(room);
    // 20 beats a bust (+10), and Bust It pays 1:1 for three cards (+5).
    assert.equal(ana.wallet.bankroll, 1000 + 10 + 125 + 1000 + 5);
    assert.equal(room.view().players[0].lastNet, 1140, "the round's result counts the side bets");
    assert.equal(room.stakedFor('ana'), 0);
    // Betting opens again: the side bets are still down, and last round's results are gone, so
    // nothing shows a lost or won circle while you bet.
    room.setRebet('ana', false);
    await pass(6_000);
    assert.equal(room.phase, 'betting');
    assert.deepEqual(room.view().players[0].sideResults, []);
    assert.deepEqual(room.view().players[0].sides, { pairs: 5, ladies: 5, bust: 5 });
  });

  test('Bust It makes the dealer draw out a hand nobody is still playing', async () => {
    // Ana: 10, 6, hits a king and busts. Dealer: 7, 9 (16): with Bust It down, draws a 10 and busts.
    const { room, ana } = table(['10S', '7H', '6D', '9C', 'KS', '10H']);
    room.setBet('ana', 10);
    room.setSide('ana', 'bust', 10);
    room.setReady('ana', true);
    for (let i = 0; i < 40 && room.phase !== 'playing'; i++) await pass(100);
    void room.act('ana', 'hit');
    for (let i = 0; i < 60 && room.phase !== 'settling'; i++) await pass(100);
    assert.equal(room.view().dealer.cards.length, 3, 'the dealer drew');
    assert.equal(ana.wallet.bankroll, 1000 - 10 - 10 + 20, 'hand lost, Bust It paid 1:1');
  });

  test("a dealer blackjack: Ladies' two queens of hearts pay 1000:1, Bust It loses", async () => {
    // Ana: Q♥ Q♥. Dealer: ace up, king in the hole.
    const { room, ana } = table(['QH', 'AS', 'QH', 'KD']);
    room.setBet('ana', 10);
    room.setSide('ana', 'ladies', 5);
    room.setSide('ana', 'bust', 5);
    room.setReady('ana', true);
    await play(room);
    assert.equal(ana.wallet.bankroll, 1000 - 20 + 5 * 1001, 'main bet lost, Ladies 1000:1, Bust It lost');
    assert.deepEqual(room.view().players[0].sideResults.map((r) => r.label), ['Two queens of hearts with a dealer blackjack', 'Dealer stood']);
  });

  test("side bets stay down with the main bet, come back with Same bet, and must fit the bankroll", async () => {
    const { room, ana } = table(['9S', '10H', '7D', '8C']); // Ana 16, dealer 18: lost
    room.setBet('ana', 10);
    room.setSide('ana', 'pairs', 25);
    assert.throws(() => room.setSide('ana', 'ladies', 3), /\$5 to \$100/);
    ana.wallet.bankroll = 40;
    assert.throws(() => room.setSide('ana', 'ladies', 10), /bankroll/);
    assert.throws(() => room.setBet('ana', 20), /bankroll/);
    ana.wallet.bankroll = 1000;
    room.setReady('ana', true);
    await play(room);
    assert.equal(ana.wallet.bankroll, 1000 - 35);
    room.setRebet('ana', true);
    await pass(6_000);
    assert.equal(room.phase === 'betting' || room.phase === 'dealing' || room.phase === 'playing', true);
    assert.deepEqual(room.view().players[0].sides, { pairs: 25 }, 'Same bet puts the side bet back too');
  });
});
