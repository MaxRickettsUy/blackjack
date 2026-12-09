import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HoldemHand } from '../server/holdem/hand.ts';
import { type Seen, advise } from '../shared/pokerOdds.ts';
import type { Card, Rank, Suit } from '../shared/types.ts';

/** Hold'em hints: what a sound player would do, from only what you can see. */

const card = (code: string): Card => ({ id: code, rank: code.slice(0, -1) as Rank, suit: code.slice(-1) as Suit });
const cards = (codes: string) => (codes ? codes.split(' ').map(card) : []);

/** A spot: preflop facing just the blinds unless told otherwise. */
function spot(hole: string, board = '', over: Partial<Seen> = {}): Seen {
  return {
    street: board ? (cards(board).length === 3 ? 'flop' : cards(board).length === 4 ? 'turn' : 'river') : 'preflop',
    hole: cards(hole),
    board: cards(board),
    toCall: 2,
    minTo: 4,
    maxTo: 200,
    currentBet: 2,
    pot: 3,
    bigBlind: 2,
    stack: 198,
    opponents: 2,
    position: 0.5,
    ...over,
  };
}

describe('before the flop', () => {
  test('raise aces, fold seven-deuce, play a middling hand on the button', () => {
    assert.equal(advise(spot('AS AH')).move, 'raise');
    assert.equal(advise(spot('7S 2D')).move, 'fold');
    assert.match(advise(spot('7S 2D')).why, /fold/);
    assert.equal(advise(spot('7S 2D', '', { toCall: 0 })).move, 'check', 'free in the big blind: check');
    assert.match(advise(spot('AS AH')).why, /top 1% starting hand/);
  });

  test('facing a raise: raise again with the best, call with strong, fold the rest', () => {
    const raised = { currentBet: 8, toCall: 8, minTo: 14, pot: 11 };
    assert.equal(advise(spot('AS AH', '', raised)).move, 'raise');
    assert.equal(advise(spot('KS QS', '', raised)).move, 'call');
    assert.equal(advise(spot('9S 4D', '', raised)).move, 'fold');
  });
});

describe('after the flop', () => {
  test('a set facing a bet: raise; nothing facing a big bet: fold', () => {
    const facing = { toCall: 20, currentBet: 20, minTo: 40, pot: 40, opponents: 1 };
    assert.equal(advise(spot('KS KH', 'KD 7C 2H', facing)).move, 'raise');
    assert.equal(advise(spot('3S 4D', 'KD QC 9H', facing)).move, 'fold');
    assert.match(advise(spot('3S 4D', 'KD QC 9H', facing)).why, /You win about \d+% of the time against one player\. Calling costs \d+%/);
  });

  test('a flush draw at a good price: call', () => {
    // Nine outs twice is about 35%; a $5 call into $45 needs 10%.
    const a = advise(spot('AH 5H', 'KH 9H 2C', { toCall: 5, currentBet: 5, minTo: 10, pot: 45, opponents: 1 }));
    assert.equal(a.move, 'call');
  });

  test('checked to you: bet a strong hand with a size, check a weak one', () => {
    const free = { toCall: 0, currentBet: 0, minTo: 2, pot: 20, opponents: 1 };
    const strong = advise(spot('AS AH', 'AD 7C 2H', free));
    assert.equal(strong.move, 'bet');
    assert.ok(strong.size, 'with a suggested size');
    assert.equal(advise(spot('3S 4D', 'KD QC 9H', free)).move, 'check');
  });
});

test('the advice is always a move you can make, over 2,000 random spots from real hands', () => {
  const allowed = (s: Seen, move: string) => {
    if (move === 'fold') return s.toCall > 0;
    if (move === 'check') return s.toCall === 0;
    if (move === 'call') return s.toCall > 0;
    if (move === 'allin') return true;
    if (move === 'bet' || move === 'raise') return s.minTo !== null;
    return false;
  };
  let checked = 0;
  for (let h = 0; checked < 2000; h++) {
    const n = 2 + (h % 5);
    const hand = new HoldemHand(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, seat: i, stack: 20 + ((h * 37 + i * 11) % 300) })), 0, { small: 1, big: 2 });
    for (let guard = 0; hand.step !== 'done' && guard < 200; guard++) {
      if (hand.step === 'deal') hand.nextStreet();
      else if (hand.step === 'showdown') hand.showdown();
      else {
        const p = hand.toAct!;
        const o = hand.options(p.id)!;
        const seen: Seen = {
          street: hand.street,
          hole: p.hole,
          board: hand.board,
          toCall: o.toCall,
          minTo: o.minTo,
          maxTo: o.maxTo,
          currentBet: hand.currentBet,
          pot: hand.potTotal,
          bigBlind: 2,
          stack: p.stack,
          opponents: hand.players.filter((q) => !q.folded && q.id !== p.id).length,
          position: 0.5,
        };
        const a = advise(seen, 40);
        assert.ok(allowed(seen, a.move), `advised ${a.move} when it couldn't be made (${JSON.stringify({ toCall: o.toCall, minTo: o.minTo })})`);
        checked++;
        hand.act(p.id, { kind: o.toCall ? 'call' : 'check' });
      }
    }
  }
});
