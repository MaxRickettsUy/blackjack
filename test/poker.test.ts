import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { bestHand, buildPots, category5, describeHand, score5, splitPot } from '../shared/poker.ts';
import type { Card, Rank, Suit } from '../shared/types.ts';

/** Hand ranking and pots (docs/casino-plan.md, 2.5). */

const card = (code: string): Card => ({ id: code, rank: code.slice(0, -1) as Rank, suit: code.slice(-1) as Suit });
const cards = (codes: string) => codes.split(' ').map(card);

describe('hand ranking', () => {
  test('every five-card hand, counted by category, matches the known totals', () => {
    const ranks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const deck = (['S', 'H', 'D', 'C'] as Suit[]).flatMap((s) => ranks.map((r) => ({ id: r + s, rank: r, suit: s })));
    const counts = new Map<string, number>();
    const five: Card[] = Array(5);
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++)
        for (let c = b + 1; c < 52; c++)
          for (let d = c + 1; d < 52; d++)
            for (let e = d + 1; e < 52; e++) {
              five[0] = deck[a];
              five[1] = deck[b];
              five[2] = deck[c];
              five[3] = deck[d];
              five[4] = deck[e];
              const k = category5(five);
              counts.set(k, (counts.get(k) ?? 0) + 1);
            }
    assert.deepEqual(Object.fromEntries(counts), {
      'High card': 1_302_540,
      Pair: 1_098_240,
      'Two pair': 123_552,
      'Three of a kind': 54_912,
      Straight: 10_200,
      Flush: 5_108,
      'Full house': 3_744,
      'Four of a kind': 624,
      'Straight flush': 40,
    });
  });

  test('names read the way players say them', () => {
    const names: [string, string][] = [
      ['AS KD 9C 7H 3S', 'Ace high'],
      ['JH JS 9C 4D 2S', 'Pair of jacks'],
      ['KH KS 7C 7D 2S', 'Two pair, kings and sevens'],
      ['JH JS JD KH 9S', 'Three jacks'],
      ['5H 6S 7C 8D 9S', 'Straight, nine high'],
      ['AH 2S 3C 4D 5S', 'Straight, five high'],
      ['AH 9H 7H 4H 2H', 'Flush, ace high'],
      ['JH JS JD 4H 4S', 'Full house, jacks full of fours'],
      ['KH KS KD KC 2S', 'Four kings'],
      ['5H 6H 7H 8H 9H', 'Straight flush, nine high'],
      ['10S JS QS KS AS', 'Royal flush'],
    ];
    for (const [hand, name] of names) assert.equal(bestHand(cards(hand)).name, name, hand);
  });

  test('the wheel is the lowest straight, its ace played low', () => {
    const wheel = bestHand(cards('AH 2S 3C 4D 5S'));
    const six = bestHand(cards('2H 3S 4C 5D 6S'));
    assert.ok(six.score > wheel.score);
    assert.deepEqual(wheel.cards.map((c) => c.rank), ['5', '4', '3', '2', 'A']);
    assert.equal(bestHand(cards('QH KS AC 2D 3S')).category, 'High card', 'no wrapping around the ace');
  });

  test('kickers break ties; equal hands tie', () => {
    assert.ok(score5(cards('AH AS KC 9D 4S')) > score5(cards('AD AC KH 9S 3H')), 'fourth kicker');
    assert.ok(score5(cards('KH KS 7C 7D AS')) > score5(cards('KD KC 7H 7S QS')), 'two pair kicker');
    assert.equal(score5(cards('AH KS QC JD 9S')), score5(cards('AD KC QH JS 9H')), 'same values, different suits');
    assert.ok(score5(cards('2H 2S 2C 3D 3S')) > score5(cards('AH KH QH JH 9H')), 'a full house beats a flush');
  });

  test('the best five of seven: a flush beats the straight on the same board', () => {
    const h = bestHand(cards('9H 2H KH 7H 8S 6C 5H'));
    assert.equal(h.category, 'Flush');
    assert.equal(h.cards.length, 5);
    assert.ok(h.cards.every((c) => c.suit === 'H'));
  });

  test('the board can play: both players split', () => {
    const board = cards('AS KS QS JS 10S');
    assert.equal(bestHand([...cards('2H 3D'), ...board]).score, bestHand([...cards('4C 5C'), ...board]).score);
    assert.equal(bestHand([...cards('2H 3D'), ...board]).name, 'Royal flush');
  });

  test('what you hold before and after the flop', () => {
    assert.equal(describeHand(cards('JH JS'), []), 'Pair of jacks');
    assert.equal(describeHand(cards('AH 9S'), []), 'Ace high');
    assert.equal(describeHand(cards('JH JS'), cards('KH JD 4C')), 'Three jacks');
  });
});

describe('pots', () => {
  test('everyone in for the same: one pot', () => {
    const pots = buildPots([
      { id: 'a', amount: 50, folded: false },
      { id: 'b', amount: 50, folded: false },
      { id: 'c', amount: 50, folded: true },
    ]);
    assert.deepEqual(pots, [{ amount: 150, eligible: ['a', 'b'] }]);
  });

  test('three all-in at different sizes make a main pot and two side pots', () => {
    const pots = buildPots([
      { id: 'a', amount: 30, folded: false },
      { id: 'b', amount: 80, folded: false },
      { id: 'c', amount: 200, folded: false },
      { id: 'd', amount: 200, folded: false },
    ]);
    assert.deepEqual(pots, [
      { amount: 120, eligible: ['a', 'b', 'c', 'd'] },
      { amount: 150, eligible: ['b', 'c', 'd'] },
      { amount: 240, eligible: ['c', 'd'] },
    ]);
    assert.equal(pots.reduce((s, p) => s + p.amount, 0), 510, 'every chip is in a pot');
  });

  test("a folded player's chips stay in the pots they reached", () => {
    const pots = buildPots([
      { id: 'a', amount: 20, folded: false },
      { id: 'b', amount: 60, folded: true },
      { id: 'c', amount: 100, folded: false },
      { id: 'd', amount: 100, folded: false },
    ]);
    assert.deepEqual(pots, [
      { amount: 80, eligible: ['a', 'c', 'd'] },
      { amount: 200, eligible: ['c', 'd'] },
    ]);
  });

  test('odd chips go one each to the first winners left of the button', () => {
    assert.deepEqual([...splitPot(101, ['x', 'y'])], [['x', 51], ['y', 50]]);
    assert.deepEqual([...splitPot(100, ['x', 'y', 'z'])], [['x', 34], ['y', 33], ['z', 33]]);
  });
});
