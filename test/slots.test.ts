import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOODS, JACKPOT_ODDS, JACKPOT_SEED, MAX_WIN, type Tile } from '../shared/slots.ts';
import { Jackpot } from '../server/slots/jackpot.ts';
import { SlotsRoom } from '../server/slots/room.ts';
import { spin, symbol } from '../server/slots/spin.ts';
import { openTable, restoreTable, saveTable } from '../server/games.ts';
import { Wallets } from '../server/wallets.ts';

function script(...tiles: Tile[]) {
  let i = 0;
  return () => tiles.shift() ?? FOODS[i++ % FOODS.length];
}

test('the opening weights give each dome 0.95%, then only food refills', () => {
  const initial = Array.from({ length: 10000 }, (_, i) => symbol(i, true));
  assert.equal(initial.filter(x => x === 'wild').length, 95);
  assert.equal(initial.filter(x => x === 'double').length, 95);
  for (const t of FOODS) {
    const count = initial.filter(x => x === t).length;
    assert.ok(count === 1401 || count === 1402, `expected 1401 or 1402 for ${t}, got ${count}`);
  }
  for (let i = 0; i < 10000; i++) assert.ok(FOODS.includes(symbol(i, false) as typeof FOODS[number]));
});

test('gravity preserves survivors and a second match pays double', () => {
  const board = [
    'apple', 'apple', 'corn', 'onion', 'carrot', 'cheese',
    'ribs', 'onion', 'apple', 'apple', 'apple', 'apple',
    'apple', 'onion', 'carrot', 'corn', 'corn', 'corn',
    'cheese', 'cabbage', 'apple', 'onion', 'carrot', 'cheese',
    'apple', 'ribs', 'onion', 'corn', 'corn', 'cabbage',
  ] as Tile[];
  const result = spin(5, null, script(...board, 'corn', 'corn', 'corn', 'carrot', 'cheese', 'ribs', 'ribs', 'ribs', 'ribs'));
  const [a,b] = result.steps;
  assert.deepEqual(a.hits, ['apple']);
  assert.equal(a.paid, 5);
  assert.deepEqual(b.grid.filter((_,i) => i % 6 === 0), ['corn', 'ribs', 'ribs', 'ribs', 'cheese']);
  assert.deepEqual(b.hits, ['corn']);
  assert.equal(b.paid, 10);
  assert.equal(result.paid, result.steps.reduce((n,s) => n + s.paid, 0));
});

test('a wild helps multiple matches and each dome doubles just the first board', () => {
  const result = spin(2, null, script(...Array(8).fill('ribs'), ...Array(8).fill('corn'), 'wild', 'double', 'double'));
  assert.deepEqual(result.steps[0].hits, ['corn', 'ribs']);
  assert.equal(result.steps[0].paid, 40);
  assert.equal(result.steps[1].mult, 2);
  assert.equal(result.bonus?.mult, 1);
  assert.equal(result.bonus?.left, 10);
});

test('Grand Buffet carries the multiplier through misses, without retriggering, and caps total returns', () => {
  const result = spin(5, null, script('double', 'double', 'double', 'double'));
  assert.equal(result.bonus?.grand, true);
  assert.equal(result.bonus?.mult, 5);
  const free = spin(5, result.bonus, script(...Array(9).fill('ribs')));
  assert.equal(free.steps[0].paid, 100);
  assert.equal(free.bonus?.mult, 6);
  const miss = spin(5, free.bonus, script('double','double','double'));
  assert.equal(miss.bonus?.mult, 6);
  assert.equal(miss.bonus?.left, 8);
  const capped = spin(5, miss.bonus, script(...Array(15).fill('double'), ...Array(15).fill('ribs')));
  assert.equal(capped.total, 5 * MAX_WIN);
  assert.equal(capped.paid, 5 * MAX_WIN - miss.total);
  assert.equal(capped.bonus, null);
});

test('duplicate, stale, unaffordable, invalid and unseated moves cannot spend chips', () => {
  const wallets = new Wallets(() => false, 5);
  const room = new SlotsRoom('PIGS', () => {}, wallets, null, script(), new Jackpot(undefined, () => JACKPOT_ODDS));
  const a = room.join('a','Ana');
  room.connect('a');
  const b = room.join('b','Bea');
  room.connect('b');
  // Session profit starts at the first view, which the socket sends when someone joins.
  assert.equal(room.view().nets[a.id], 0);
  for (const bet of [0, -1, 3, 5.1, NaN, Infinity, 10]) assert.throws(() => room.play('a',bet,0,false));
  assert.throws(() => room.play('c',1,0,false));
  assert.throws(() => room.play('a',5,0,true));
  room.play('a',5,0,false);
  assert.throws(() => room.play('a',5,0,false));
  assert.equal(a.wallet.bankroll, 0);
  assert.equal(b.wallet.bankroll, 5);
  assert.equal(room.view().nets[a.id], -5);
  assert.deepEqual(room.view().players.find(p => p.id === a.id)?.last?.paid, 0);
  assert.equal(wallets.leaderboard('a',10,'slots').yourHands, 1);
  assert.equal(wallets.profile('a')?.slots?.net, -5);
});

test('a bonus survives a save, another lounge and zero balance, with one paid stake only', () => {
  const wallets = new Wallets(() => false, 5);
  const room = new SlotsRoom('PIGS', () => {}, wallets, null, script('double','double','double'), new Jackpot(undefined, () => JACKPOT_ODDS));
  room.join('a','Ana');
  room.connect('a');
  room.play('a',5,0,false);
  const saved = JSON.parse(JSON.stringify(saveTable(room)));
  const loaded = new Wallets(() => false);
  loaded.put(JSON.parse(JSON.stringify(wallets.snapshot(() => 0)[0])));
  const restored = restoreTable(saved, () => {}, loaded);
  assert.ok(restored instanceof SlotsRoom);
  const w = loaded.get('a');
  assert.equal(w.bankroll, 0);
  assert.deepEqual(restored.view().players[0].bonus, w.slotBonus);
  assert.equal(restored.view().players[0].last?.bonus?.left, 10);
  assert.ok(openTable('slots', 'SLOP', () => {}, loaded) instanceof SlotsRoom);
  const other = new SlotsRoom('PORK', () => {}, loaded, null, script(), new Jackpot(undefined, () => JACKPOT_ODDS));
  other.join('a','Ana');
  other.connect('a');
  assert.throws(() => other.play('a',1,1,true));
  assert.throws(() => other.play('a',5,1,false));
  for (let serial = 1; serial <= 10; serial++) other.play('a',5,serial,true);
  assert.equal(w.bankroll, 0);
  assert.equal(w.slotBonus, undefined);
  assert.deepEqual(w.games?.slots, { spins: 1, freeSpins: 10, won: 0, bonuses: 1, net: -5, biggestWin: 0 });
  assert.throws(() => other.play('a',5,11,true));
});

test('progressive jackpot grows across lounges, pays on top of reels/bonuses, reseeds and restores', () => {
  let nextRoll = JACKPOT_ODDS;
  const jackpot = new Jackpot(undefined, () => nextRoll);
  const wallets = new Wallets(() => false, 500);
  const loungeA = new SlotsRoom('PIGA', () => {}, wallets, null, script(), jackpot);
  const loungeB = new SlotsRoom('PIGB', () => {}, wallets, null, script(...Array(9).fill('ribs')), jackpot);
  loungeA.join('a', 'Ana');
  loungeB.join('b', 'Bea');

  assert.equal(loungeA.view().jackpot.amount, JACKPOT_SEED);
  // $50 paid spin adds 3% ($1.50 -> +$1 whole dollar) and is visible in every lounge.
  loungeA.play('a', 50, 0, false);
  assert.equal(loungeA.view().jackpot.amount, JACKPOT_SEED + 1);
  assert.equal(loungeB.view().jackpot.amount, JACKPOT_SEED + 1);

  // Roll proportional to bet: roll=49 wins on $50 bet (second $50 spin brings contrib to $3.00, plus $200 ribs win).
  nextRoll = 49;
  loungeB.play('b', 50, 0, false);
  const bLast = loungeB.view().players[0].last!;
  assert.equal(bLast.jackpot, JACKPOT_SEED + 3);
  assert.equal(bLast.paid, 200 + JACKPOT_SEED + 3);
  assert.equal(wallets.get('b').bankroll, 500 - 50 + 200 + JACKPOT_SEED + 3);
  assert.equal(wallets.get('b').games?.slots?.biggestWin, 200 + JACKPOT_SEED + 3 - 50);
  assert.equal(jackpot.amount, JACKPOT_SEED);
  assert.equal(loungeA.view().jackpot.last?.name, 'Bea');
  assert.equal(loungeA.view().jackpot.last?.amount, JACKPOT_SEED + 3);

  // Snapshot and restore keep both cents and last winner; corrupt values fall back to seed.
  const restored = new Jackpot(JSON.parse(JSON.stringify(jackpot.snapshot())), () => JACKPOT_ODDS);
  assert.deepEqual(restored.view(), jackpot.view());
  assert.equal(new Jackpot({ cents: 10 }).amount, JACKPOT_SEED);

  // Winning jackpot on the same $1 spin that triggers a bonus never breaks subsequent free spins.
  const combo = new SlotsRoom('PIGC', () => {}, wallets, null, script('double', 'double', 'double'), jackpot);
  combo.join('c', 'Cal');
  nextRoll = 0;
  combo.play('c', 1, 0, false);
  assert.equal(combo.view().players[0].last?.jackpot, JACKPOT_SEED);
  assert.equal(combo.view().players[0].bonus?.left, 10);
  // Free spins neither feed nor win the jackpot, and reel wins still pay normally.
  nextRoll = 0;
  const before = jackpot.snapshot().cents;
  combo.play('c', 1, 1, true);
  assert.equal(combo.view().players[0].last?.jackpot, undefined);
  assert.equal(jackpot.snapshot().cents, before);
});
