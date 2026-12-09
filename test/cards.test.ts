import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Shoe } from '../server/cards.ts';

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
