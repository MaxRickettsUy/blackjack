import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HoldemHand, type HandSeat } from '../server/holdem/hand.ts';
import type { Card, Rank, Suit } from '../shared/types.ts';

/** One hand of Hold'em, by the rules (docs/casino-plan.md, 2.1 and 2.9: phase 2a). */

const card = (code: string): Card => ({ id: code, rank: code.slice(0, -1) as Rank, suit: code.slice(-1) as Suit });
const BLINDS = { small: 1, big: 2 };

/**
 * A deck stacked so each player gets the hole cards given (in seat order) and the board comes out
 * as given. Cards are dealt one at a time from left of the button, twice round; then burn, flop,
 * burn, turn, burn, river.
 */
function stacked(seats: HandSeat[], button: number, holes: string[][], board: string[]): Card[] {
  const n = seats.length;
  const b = [...seats].sort((x, y) => x.seat - y.seat).findIndex((s) => s.seat === button);
  const deal: string[] = [];
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i <= n; i++) deal.push(holes[(b + i) % n][pass]);
  const order = [...deal, '2D', board[0], board[1], board[2], '3D', board[3], '4D', board[4]];
  const used = new Set(order);
  const rest = ['5D', '6D', '7C', '8C', '9D', '10C', 'JC', 'QC', 'KC', 'AC'].filter((c) => !used.has(c));
  return [...order, ...rest].map(card);
}

const seats = (...stacks: number[]): HandSeat[] => stacks.map((stack, i) => ({ id: 'abcdef'[i], seat: i, stack }));
const stackOf = (h: HoldemHand, id: string) => h.players.find((p) => p.id === id)!.stack;

/** Plays the board out to the end with everyone checking. */
function checkDown(h: HoldemHand) {
  for (let guard = 0; guard < 50 && h.step !== 'done'; guard++) {
    if (h.step === 'act') h.act(h.toAct!.id, { kind: h.options(h.toAct!.id)!.toCall ? 'call' : 'check' });
    else if (h.step === 'deal') h.nextStreet();
    else h.showdown();
  }
}

describe('turn order', () => {
  test('heads-up: the button posts the small blind, acts first before the flop and last after', () => {
    const h = new HoldemHand(seats(100, 100), 0, BLINDS);
    assert.deepEqual(h.players.map((p) => p.bet), [1, 2]);
    assert.equal(h.toAct!.id, 'a', 'button acts first preflop');
    h.act('a', { kind: 'call' });
    assert.equal(h.toAct!.id, 'b', 'the big blind gets its option');
    h.act('b', { kind: 'check' });
    assert.equal(h.step, 'deal');
    h.nextStreet();
    assert.equal(h.board.length, 3);
    assert.equal(h.toAct!.id, 'b', 'the big blind acts first after the flop');
  });

  test("the big blind's option: nothing to call, but the blind is the bet, so it raises (the dock's button says Raise)", () => {
    const h = new HoldemHand(seats(100, 100), 0, BLINDS);
    h.act('a', { kind: 'call' });
    assert.equal(h.options('b')!.toCall, 0);
    assert.throws(() => h.act('b', { kind: 'bet', to: 6 }), /already a bet: raise/);
    h.act('b', { kind: 'raise', to: 6 });
    assert.equal(h.toAct!.id, 'a');
    assert.equal(h.options('a')!.toCall, 4);
  });

  test('three-handed: blinds left of the button, then the button acts first; after the flop, left of the button', () => {
    const h = new HoldemHand(seats(100, 100, 100), 0, BLINDS);
    assert.deepEqual(h.players.map((p) => p.bet), [0, 1, 2]);
    assert.equal(h.toAct!.id, 'a');
    h.act('a', { kind: 'call' });
    h.act('b', { kind: 'call' });
    assert.equal(h.toAct!.id, 'c', 'big blind option');
    assert.throws(() => h.act('a', { kind: 'check' }), /isn't your turn/);
    h.act('c', { kind: 'check' });
    h.nextStreet();
    assert.equal(h.toAct!.id, 'b');
  });
});

describe('betting', () => {
  test('a raise must be at least the size of the last bet or raise', () => {
    const h = new HoldemHand(seats(100, 100, 100), 0, BLINDS);
    assert.equal(h.options('a')!.minTo, 4, 'min raise preflop is to two big blinds');
    h.act('a', { kind: 'raise', to: 6 });
    assert.equal(h.options('b')!.minTo, 10, 'the next raise must add at least 4 more');
    assert.throws(() => h.act('b', { kind: 'raise', to: 8 }), /least you can raise to is \$10/);
    h.act('b', { kind: 'raise', to: 10 });
    assert.equal(h.currentBet, 10);
  });

  test("an all-in short of a full raise doesn't reopen the betting for someone who has acted", () => {
    const h = new HoldemHand(seats(100, 14, 100), 0, BLINDS); // b is the small blind with 14
    h.act('a', { kind: 'raise', to: 10 }); // a raise of 8
    h.act('b', { kind: 'allin' }); // to 14: only 4 more, short of a full raise
    assert.equal(h.currentBet, 14);
    h.act('c', { kind: 'call' });
    assert.equal(h.toAct!.id, 'a');
    assert.equal(h.options('a')!.minTo, null, 'a can only call or fold');
    assert.throws(() => h.act('a', { kind: 'raise', to: 30 }), /not open to you/);
    h.act('a', { kind: 'call' });
    assert.equal(h.step, 'deal');
  });

  test('an uncalled bet goes back, and the last player in takes the blinds', () => {
    const h = new HoldemHand(seats(100, 100, 100), 0, BLINDS);
    h.act('a', { kind: 'raise', to: 50 });
    h.act('b', { kind: 'fold' });
    h.act('c', { kind: 'fold' });
    assert.equal(h.step, 'done');
    assert.ok(h.uncontested);
    assert.deepEqual([stackOf(h, 'a'), stackOf(h, 'b'), stackOf(h, 'c')], [103, 99, 98]);
  });

  test('check, call and bet are refused when they make no sense', () => {
    const h = new HoldemHand(seats(100, 100), 0, BLINDS);
    assert.throws(() => h.act('a', { kind: 'check' }), /to call/);
    assert.throws(() => h.act('a', { kind: 'bet', to: 10 }), /raise instead/);
    assert.throws(() => h.act('a', { kind: 'raise', to: 500 }), /more than you have/);
    h.act('a', { kind: 'call' });
    assert.throws(() => h.act('b', { kind: 'call' }), /nothing to call/);
  });
});

describe('showdown and pots', () => {
  test('three all-in: the main pot and side pots each go to the best hand eligible, and the excess goes back', () => {
    const s = seats(30, 80, 200);
    // a: aces, b: kings, c: nothing. Button c, so a is the small blind and b the big.
    const deck = stacked(s, 2, [['AS', 'AH'], ['KS', 'KH'], ['2C', '7D']], ['AD', 'KD', '9C', '4S', '3H']);
    const h = new HoldemHand(s, 2, BLINDS, deck);
    h.act('c', { kind: 'allin' });
    h.act('a', { kind: 'allin' });
    h.act('b', { kind: 'allin' });
    assert.equal(h.step, 'deal', 'everyone is all in: the board runs out');
    while (h.step === 'deal') h.nextStreet();
    assert.equal(h.board.length, 5);
    h.showdown();
    assert.deepEqual([stackOf(h, 'a'), stackOf(h, 'b'), stackOf(h, 'c')], [90, 100, 120]);
    assert.equal(h.players.find((p) => p.id === 'a')!.best!.name, 'Three aces');
  });

  test('a split pot gives the odd chip to the first winner left of the button', () => {
    const s = seats(100, 100, 100);
    // The board is a royal flush: everyone plays it.
    const deck = stacked(s, 0, [['2H', '3H'], ['4C', '5C'], ['6H', '7H']], ['10S', 'JS', 'QS', 'KS', 'AS']);
    const h = new HoldemHand(s, 0, BLINDS, deck);
    h.act('a', { kind: 'call' }); // 2
    h.act('b', { kind: 'fold' }); // leaves 1 in
    h.act('c', { kind: 'check' }); // pot 5 between a and c
    checkDown(h);
    // Left of the button (a): b, then c, then a. c gets the odd chip.
    assert.equal(stackOf(h, 'c'), 101);
    assert.equal(stackOf(h, 'a'), 100);
    assert.equal(stackOf(h, 'b'), 99);
  });

  test('a short blind posts what it has and plays for the main pot only', () => {
    const s = seats(100, 1, 100); // b, the small blind, has one chip
    const h = new HoldemHand(s, 0, BLINDS);
    assert.ok(h.players[1].allIn);
    h.act('a', { kind: 'call' });
    h.act('c', { kind: 'check' });
    checkDown(h);
    const total = h.players.reduce((sum, p) => sum + p.stack, 0);
    assert.equal(total, 201);
  });
});

describe('every chip accounted for', () => {
  test('3,000 random hands between bots: no chip appears or vanishes, and only players still in win', () => {
    const rnd = (n: number) => Math.floor(Math.random() * n);
    for (let hand = 0; hand < 3000; hand++) {
      const n = 2 + rnd(5);
      const big = [2, 10][rnd(2)];
      const s = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, seat: i * 2 + rnd(2), stack: 1 + rnd(rnd(2) ? 40 : 400) }));
      const total = s.reduce((sum, p) => sum + p.stack, 0);
      const h = new HoldemHand(s, s[rnd(n)].seat, { small: big / 2, big });
      const check = () => {
        const now = h.players.reduce((sum, p) => sum + p.stack + p.put, 0);
        assert.equal(now, total, `hand ${hand}: chips changed from ${total} to ${now}`);
        assert.ok(h.players.every((p) => p.stack >= 0), 'no negative stacks');
      };
      for (let guard = 0; h.step !== 'done'; guard++) {
        assert.ok(guard < 500, `hand ${hand} never ended`);
        if (h.step === 'deal') h.nextStreet();
        else if (h.step === 'showdown') h.showdown();
        else {
          const me = h.toAct!;
          const o = h.options(me.id)!;
          const roll = rnd(10);
          if (roll === 0) h.act(me.id, { kind: 'fold' });
          // All in: as a raise when the betting is open to them, or as a call for everything they have.
          else if (roll === 1 && (o.minTo !== null || o.toCall >= me.stack)) h.act(me.id, { kind: 'allin' });
          else if (roll < 4 && o.minTo !== null) h.act(me.id, { kind: h.currentBet ? 'raise' : 'bet', to: o.minTo + rnd(o.maxTo - o.minTo + 1) });
          else h.act(me.id, { kind: o.toCall ? 'call' : 'check' });
        }
        check();
      }
      const end = h.players.reduce((sum, p) => sum + p.stack, 0);
      assert.equal(end, total, `hand ${hand}: ended with ${end} of ${total}`);
      for (const p of h.players) if (p.won > 0) assert.ok(!p.folded, 'a folded player never wins');
      assert.ok(h.players.some((p) => p.won > 0), 'somebody wins');
    }
  });
});
