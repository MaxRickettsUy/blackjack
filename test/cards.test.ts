import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Shoe, isPair } from '../server/cards.ts';

test("a card's id says nothing about what it is", () => {
  // The same position in two shoes is a different card: ids follow the shuffle, not the deck order.
  const ranks = new Set<string>();
  for (let n = 0; n < 40; n++) {
    const shoe = new Shoe(6);
    const all: { id: string; rank: string; suit: string }[] = [];
    while (shoe.remaining) all.push(shoe.draw());
    const first = all.find((c) => c.id.endsWith('.0'))!;
    ranks.add(first.rank + first.suit);
  }
  assert.ok(ranks.size > 10, `card .0 was ${ranks.size} different cards across 40 shoes`);
});

test('only two cards of the same rank split: not a king and a jack, though both count 10', () => {
  const c = (rank: string, suit = 'S') => ({ id: `${rank}${suit}`, rank, suit }) as Parameters<typeof isPair>[0][number];
  assert.equal(isPair([c('8'), c('8', 'H')]), true);
  assert.equal(isPair([c('K'), c('K', 'D')]), true);
  assert.equal(isPair([c('10'), c('10', 'C')]), true);
  assert.equal(isPair([c('A'), c('A', 'H')]), true);
  assert.equal(isPair([c('K'), c('J', 'H')]), false);
  assert.equal(isPair([c('10'), c('Q', 'H')]), false);
  assert.equal(isPair([c('7'), c('8', 'H')]), false);
  assert.equal(isPair([c('8'), c('8', 'H'), c('2')]), false, 'only a first two cards');
});
