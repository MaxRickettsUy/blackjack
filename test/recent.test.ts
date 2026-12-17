import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { Room } from '../server/room.ts';
import { Wallets } from '../server/wallets.ts';
import type { Card, Rank, Suit } from '../shared/types.ts';

/** The win/loss tracker over your seat: each round's net since you sat down, the latest ten. */

let seq = 0;
const c = (s: string): Card => ({ id: `r${seq++}`, rank: s.slice(0, -1) as Rank, suit: s.slice(-1) as Suit });

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    mock.timers.tick(50);
    await new Promise((r) => setImmediate(r));
  }
}

/** Ana alone at a table, the shoe stacked in table order (Ana, dealer up, Ana, dealer hole, then draws). */
function table(cards: string[]) {
  mock.method(Math, 'random', () => 0.99); // no NPCs
  const room = new Room('RCNT', () => {}, new Wallets(() => true, 1000));
  const queue = cards.map(c);
  (room as unknown as { shoe: unknown }).shoe = { draw: () => queue.shift() ?? c('2C'), pastCut: false, remaining: 100, total: 312 };
  room.join('ana', 'Ana', 'UTC');
  room.connect('ana');
  return { room, ana: room.players.get('ana')! };
}

/** One $10 round: Ana stands on what she's dealt, then betting opens again. */
async function round(room: Room) {
  room.setBet('ana', 10);
  room.setReady('ana', true);
  for (let i = 0; i < 400 && room.phase !== 'settling'; i++) {
    if (room.view().turn?.options.stand) void room.act('ana', 'stand').catch(() => {});
    await pass(100);
  }
  assert.equal(room.phase, 'settling');
  room.setRebet('ana', false);
  await pass(6_000);
  assert.equal(room.phase, 'betting');
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-11T15:00:00Z').getTime() }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

test('each round adds its net, wins, losses and pushes alike; sitting down again starts afresh', async () => {
  // 20 beats 17; 17 loses to 19; 18 pushes against 18.
  const { room } = table(['10S', '10D', 'KH', '7C', '10S', '10D', '7H', '9C', '10S', '10D', '8H', '8C']);
  assert.deepEqual(room.view().players[0].recent, [], 'nothing before the first round');
  await round(room);
  await round(room);
  await round(room);
  assert.deepEqual(room.view().players[0].recent, [10, -10, 0]);

  room.leave('ana');
  room.join('ana', 'Ana', 'UTC');
  assert.deepEqual(room.view().players[0].recent, [], 'a fresh tracker each time you sit down');
});

test('only the latest ten are kept', async () => {
  const { room, ana } = table(['10S', '10D', 'KH', '7C']);
  ana.recent = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  await round(room);
  assert.deepEqual(room.view().players[0].recent, [2, 3, 4, 5, 6, 7, 8, 9, 10, 10]);
});
