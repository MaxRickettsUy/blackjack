import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { HoldemHand } from '../server/holdem/hand.ts';
import { type PokerKind, type PokerNpc, type Seen, decide, equity, pokerNpcOf, startingRank } from '../server/holdem/npc.ts';
import { HoldemRoom } from '../server/holdem/room.ts';
import { Wallets } from '../server/wallets.ts';
import type { Card, Rank, Suit } from '../shared/types.ts';

/** Hold'em NPCs: a poker brain with personalities (docs/casino-plan.md, 2.6 and 2.9: phase 2b). */

const card = (code: string): Card => ({ id: code, rank: code.slice(0, -1) as Rank, suit: code.slice(-1) as Suit });
const cards = (codes: string) => codes.split(' ').map(card);
const BLINDS = { small: 1, big: 2 };

/** What a player sees on their turn, built from the hand (as the table does). */
function seen(hand: HoldemHand, id: string): Seen {
  const n = hand.players.length;
  const i = hand.players.findIndex((q) => q.id === id);
  const me = hand.players[i];
  const o = hand.options(id)!;
  return {
    street: hand.street,
    hole: me.hole,
    board: hand.board,
    toCall: o.toCall,
    minTo: o.minTo,
    maxTo: o.maxTo,
    currentBet: hand.currentBet,
    pot: hand.potTotal,
    bigBlind: 2,
    stack: me.stack,
    opponents: hand.players.filter((q) => !q.folded && q.id !== id).length,
    position: (((i - hand.button + n) % n || n) - 1) / Math.max(1, n - 1),
  };
}

/**
 * Plays `hands` hands between NPCs of the given kinds, every move through the rules engine (which
 * refuses anything illegal), and counts each kind's preflop play.
 */
function playHands(kinds: PokerKind[], hands: number) {
  const npcs = new Map<string, PokerNpc>(kinds.map((k, i) => [`p${i}`, pokerNpcOf(k)]));
  const stats = new Map<PokerKind, { dealt: number; played: number; raised: number }>();
  for (const k of kinds) stats.set(k, { dealt: 0, played: 0, raised: 0 });
  let button = 0;
  for (let h = 0; h < hands; h++) {
    const seats = kinds.map((_, i) => ({ id: `p${i}`, seat: i, stack: 200 }));
    const hand = new HoldemHand(seats, button, BLINDS);
    button = (button + 1) % kinds.length;
    const acted = new Set<string>();
    for (const p of hand.players) stats.get(npcs.get(p.id)!.kind)!.dealt++;
    for (let guard = 0; hand.step !== 'done'; guard++) {
      assert.ok(guard < 300, 'the hand ends');
      if (hand.step === 'deal') hand.nextStreet();
      else if (hand.step === 'showdown') hand.showdown();
      else {
        const p = hand.toAct!;
        const npc = npcs.get(p.id)!;
        const move = decide(npc, seen(hand, p.id), Math.random, 30);
        // Each player's first preflop choice: did they put money in, and did they raise?
        if (hand.street === 'preflop' && !acted.has(p.id)) {
          acted.add(p.id);
          const st = stats.get(npc.kind)!;
          if (move.kind !== 'fold' && move.kind !== 'check') st.played++;
          if (move.kind === 'raise' || move.kind === 'bet' || (move.kind === 'allin' && hand.options(p.id)!.minTo !== null)) st.raised++;
        }
        hand.act(p.id, move); // throws on anything the rules don't allow
      }
    }
    const total = hand.players.reduce((s, p) => s + p.stack, 0);
    assert.equal(total, 200 * kinds.length, 'every chip accounted for');
  }
  return stats;
}

describe('the brain', () => {
  test('starting hands rank sensibly', () => {
    const r = (h: string) => startingRank(cards(h));
    assert.equal(r('AS AH'), 0, 'aces are the best');
    assert.ok(r('KS KH') < r('AS KD'));
    assert.ok(r('AS KS') < r('AS KD'), 'suited beats offsuit');
    assert.ok(r('JS 10S') < r('JS 6D'), 'connected beats gapped');
    assert.ok(r('7S 2D') > 0.9, 'seven-deuce is near the bottom');
  });

  test('equity: aces win about 85% against one random hand; a set is a big favourite', () => {
    const aa = equity(cards('AS AH'), [], 1, 3000);
    assert.ok(aa > 0.81 && aa < 0.89, `aces ${aa.toFixed(3)}`);
    const set = equity(cards('KS KH'), cards('KD 7C 2H'), 2, 1500);
    assert.ok(set > 0.85, `a set of kings ${set.toFixed(3)}`);
    const air = equity(cards('3S 4D'), cards('KD QC 9H'), 1, 1500);
    assert.ok(air < 0.2, `nothing ${air.toFixed(3)}`);
  });

  test('every move an NPC makes is one the rules allow, over 300 hands of all five kinds', () => {
    playHands(['rock', 'shark', 'regular', 'station', 'maniac', 'regular'], 300);
  });

  test('personalities differ: how many hands they play and how often they raise', () => {
    const stats = playHands(['rock', 'shark', 'regular', 'station', 'maniac', 'regular'], 1200);
    const vpip = (k: PokerKind) => stats.get(k)!.played / stats.get(k)!.dealt;
    const pfr = (k: PokerKind) => stats.get(k)!.raised / stats.get(k)!.dealt;
    const line = (['rock', 'shark', 'regular', 'station', 'maniac'] as PokerKind[])
      .map((k) => `${k} plays ${(vpip(k) * 100).toFixed(0)}% raises ${(pfr(k) * 100).toFixed(0)}%`)
      .join(', ');
    assert.ok(vpip('rock') < vpip('regular') && vpip('regular') < vpip('station') && vpip('station') < vpip('maniac'), `hands played: ${line}`);
    assert.ok(pfr('maniac') > pfr('shark') && pfr('shark') > pfr('regular') && pfr('regular') > pfr('station'), `raises: ${line}`);
    console.log(`      ${line}`);
  });
});

describe('at the table', () => {
  // Saturday night: the casino is at its busiest, so NPCs fill the table.
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-12T23:00:00Z').getTime() }));
  afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  async function pass(ms: number) {
    for (let t = 0; t < ms; t += 100) {
      mock.timers.tick(100);
      await new Promise((r) => setImmediate(r));
    }
  }

  test('a busy table fills with NPCs who play around one person, and never make a move the table refuses', async () => {
    const errors = mock.method(console, 'error', () => {});
    const wallets = new Wallets(() => true);
    const room = new HoldemRoom('POKR', () => {}, wallets);
    room.join('t-max', 'Max', 'UTC');
    room.connect('t-max');
    const npcs = room.view().players.filter((p) => p.npc);
    assert.ok(npcs.length >= 2, `${npcs.length} NPCs sat down`);
    assert.ok(
      npcs.every((p) => p.stack >= 80 && p.stack <= 200 && p.stack % 2 === 0),
      `each buys in for 40 to 100 big blinds, in whole big blinds: ${npcs.map((p) => p.stack).join(', ')}`,
    );
    for (let guard = 0; guard < 6000 && room.view().hand < 30; guard++) {
      const v = room.view('t-max');
      const me = v.players.find((p) => p.name === 'Max');
      // Max plays cheaply: calls small bets, folds big ones, and tops up when short.
      if (v.turn && v.turn.playerId === me?.id) room.act('t-max', { kind: v.turn.toCall > 10 ? 'fold' : v.turn.toCall ? 'call' : 'check' });
      const max = room.players.get('t-max')!;
      if (!max.inRound && max.chips < 40) room.topUp('t-max');
      await pass(500);
    }
    if (room.view().hand < 30) {
      for (const q of room.players.values()) console.log('   ', q.name, { seat: q.seat, chips: q.chips, out: q.sittingOut, npc: !!q.npc, inRound: q.inRound });
      console.log('    log:', room.view().log.slice(-6).map((l) => l.text).join(' | '));
    }
    assert.ok(room.view().hand >= 30, `played ${room.view().hand} hands`);
    assert.equal(errors.mock.callCount(), 0, 'no NPC move was refused');
    assert.ok(room.view().log.some((l) => / (checks|calls|bets|raises to|folds)/.test(l.text) && !l.text.startsWith('Max')), 'NPCs act');
  });

  test('when the person leaves, the NPCs go too', async () => {
    const wallets = new Wallets(() => true);
    const room = new HoldemRoom('POKR', () => {}, wallets);
    room.join('t-max', 'Max', 'UTC');
    room.connect('t-max');
    assert.ok(room.view().players.some((p) => p.npc));
    room.leave('t-max');
    // Between hands they go at once; mid-hand, when it ends.
    await pass(30_000);
    assert.equal(room.view().players.filter((p) => p.npc).length, 0);
  });
});
