import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { Room, type RoomSnapshot, RULES } from '../server/room.ts';
import { Wallets } from '../server/wallets.ts';
import type { TableView } from '../shared/types.ts';

/**
 * Blackjack's behaviour, pinned down before the casino refactor (docs/casino-plan.md, 1.1) moves
 * the shared table code out of server/room.ts: seating, NPCs, rounds and money, stacks, away
 * seats, listing, and saving. Time runs on mocked timers, so a whole round takes no real time.
 */

const START = new Date('2026-12-08T15:00:00Z').getTime();

/** Lets mocked time pass in small steps, running whatever the room awaits along the way. */
async function pass(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    mock.timers.tick(50);
    await new Promise((r) => setImmediate(r));
  }
}

/** A room and wallets, with every change recorded. `npcs: false` keeps house players away. */
function setup({ code = 'TEST', npcs = false } = {}) {
  // With Math.random at 0.99, no NPC ever sits down; at 0.01, they fill the table.
  mock.method(Math, 'random', () => (npcs ? 0.01 : 0.99));
  const rooms = new Map<string, Room>();
  const wallets = new Wallets((t) => [...rooms.values()].some((r) => r.players.get(t)?.seat != null));
  const views: TableView[] = [];
  const room = new Room(code, (r) => views.push(r.view()), wallets);
  rooms.set(code, room);
  const sit = (token: string, name = token) => {
    room.join(token, name, 'UTC');
    room.connect(token);
    return room.players.get(token)!;
  };
  return { room, wallets, views, sit };
}

/** Plays one round for everyone who's ready: stand every hand, run it to settling. */
async function playRound(room: Room) {
  for (let guard = 0; guard < 400 && room.phase !== 'settling'; guard++) {
    if (room.phase === 'insurance') {
      for (const p of room.players.values()) if (p.inRound && !p.insuranceDecided && !p.npc) room.insurance(p.token, false);
    }
    const turn = room.view().turn;
    const p = turn && [...room.players.values()].find((q) => q.id === turn.playerId);
    // Not awaited: an action waits on the dealing clock, which only moves as this loop moves it.
    if (p && !p.npc && turn.options.stand) void room.act(p.token, 'stand').catch(() => {});
    await pass(100);
  }
  assert.equal(room.phase, 'settling', 'the round reaches settling');
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('seating', () => {
  test('the first person sits in the middle seat, with a $1,000 wallet', () => {
    const { room, sit } = setup();
    const p = sit('t-ana', 'Ana');
    assert.equal(p.seat, 2);
    assert.equal(room.view().game, 'blackjack');
    assert.equal(p.wallet.bankroll, RULES.startingBankroll);
    assert.equal(room.view().players.length, 1);
  });

  test('people fill from the middle out, and a sixth is turned away', () => {
    const { room, sit } = setup();
    const seats = ['a', 'b', 'c', 'd', 'e'].map((t) => sit(`t-${t}`).seat);
    assert.deepEqual(seats, [2, 1, 3, 0, 4]);
    assert.throws(() => room.join('t-f', 'F', 'UTC'), /full/);
  });

  test('leaving between rounds frees the seat; joining again sits you back down', () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.leave('t-ana');
    assert.equal(room.players.get('t-ana')!.seat, null);
    sit('t-ana', 'Ana');
    assert.equal(room.players.get('t-ana')!.seat, 2);
  });

  test('a seat held by someone away for five minutes is freed between rounds', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.disconnect('t-ana');
    assert.equal(room.freeAwaySeats(5 * 60_000), false, 'not yet');
    await pass(5 * 60_000 + 100);
    assert.equal(room.freeAwaySeats(5 * 60_000), true);
    assert.equal(room.players.get('t-ana')!.seat, null);
  });

  test('icons live in the wallet and show on the table', () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.setEmoji('t-ana', '🦊');
    assert.equal(room.view().players[0].emoji, '🦊');
    assert.throws(() => room.setEmoji('t-ana', 'not-an-icon'));
  });
});

describe('NPCs', () => {
  test('a busy table fills with NPCs around the first person', () => {
    const { room, sit } = setup({ npcs: true });
    sit('t-ana', 'Ana');
    const npcs = room.view().players.filter((p) => p.npc);
    assert.ok(npcs.length >= 1, `NPCs sat down (${npcs.length})`);
    assert.ok(room.view().players.length <= RULES.seats);
  });

  test('when people need seats, NPCs give theirs up, until the table is all people', () => {
    const { room, sit } = setup({ npcs: true });
    sit('t-ana', 'Ana');
    assert.ok(room.view().players.some((p) => p.npc));
    for (const t of ['b', 'c', 'd', 'e']) assert.notEqual(sit(`t-${t}`).seat, null, `${t} is seated`);
    assert.equal(room.view().players.filter((p) => p.npc).length, 0, 'every NPC gave up a seat');
    assert.throws(() => room.join('t-f', 'F', 'UTC'), /full/);
  });

  test('when the last person leaves, the NPCs go too', () => {
    const { room, sit } = setup({ npcs: true });
    sit('t-ana', 'Ana');
    room.leave('t-ana');
    assert.equal(room.view().players.length, 0);
  });
});

describe('rounds and money', () => {
  test('a round deals, settles, and moves the bankroll by exactly what the hands won or lost', async () => {
    const { room, sit } = setup();
    const p = sit('t-ana', 'Ana');
    room.setBet('t-ana', 50);
    room.setReady('t-ana', true);
    await playRound(room);
    const me = room.view().players[0];
    const net = me.hands.reduce((s, h) => s + (h.net ?? 0), 0) - (p.insurance ?? 0);
    assert.equal(p.wallet.bankroll, RULES.startingBankroll + net);
    assert.equal(me.lastNet, net);
    assert.equal(p.wallet.stats.hands, me.hands.length);
    // Next round: the same bet again automatically, unless you choose otherwise while it settles.
    assert.equal(room.view().players[0].rebet, true);
    await pass(6000);
    assert.equal(room.round, 2, 'dealt again at the same bet');
  });

  test('turning off the repeat bet leaves you betting after the round', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.setBet('t-ana', 50);
    room.setReady('t-ana', true);
    await playRound(room);
    room.setRebet('t-ana', false);
    await pass(6000);
    assert.equal(room.phase, 'betting');
    assert.equal(room.players.get('t-ana')!.bet, 50, 'the last bet stays in the circle');
    assert.equal(room.players.get('t-ana')!.ready, false);
  });

  test('bets must be whole dollars within the limits and what you have', () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    assert.throws(() => room.setBet('t-ana', 12.5), /whole dollars/);
    assert.throws(() => room.setBet('t-ana', 6000), /maximum/);
    assert.throws(() => room.setReady('t-ana', true), /at least/);
    room.setBet('t-ana', 5);
    assert.throws(() => room.setReady('t-ana', true), /at least/);
  });

  test('leaving mid-round keeps the hand in play and frees the seat when it ends', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    room.setBet('t-ana', 20);
    room.setBet('t-bo', 20);
    room.setReady('t-ana', true);
    room.setReady('t-bo', true);
    await pass(50);
    assert.notEqual(room.phase, 'betting');
    room.leave('t-bo');
    assert.notEqual(room.players.get('t-bo')!.seat, null, 'still seated mid-round');
    await playRound(room);
    await pass(6000);
    assert.equal(room.players.get('t-bo')!.seat, null, 'seat freed once the round is over');
  });

  test('a themed table has its own minimum and stays private', () => {
    const { room, sit } = setup({ code: 'WEED' });
    sit('t-ana', 'Ana');
    assert.equal(room.view().rules.minBet, 420);
    assert.equal(room.view().theme, 'green', 'its look, by name');
    assert.equal(room.view().public, false);
    assert.throws(() => room.setPublic('t-ana', true), /private/);
    room.setBet('t-ana', 100);
    assert.throws(() => room.setReady('t-ana', true), /\$420/);
  });

  test('buybacks open only under $10', () => {
    const { room, sit } = setup();
    const p = sit('t-ana', 'Ana');
    assert.throws(() => room.buybackFloor('t-ana'), /below \$10/);
    p.wallet.bankroll = 5;
    assert.equal(room.buybackFloor('t-ana'), 10);
    assert.equal(room.grantBuyback('t-ana', 150), true);
    assert.equal(p.wallet.bankroll, 155);
    assert.equal(p.wallet.stats.granted, 150);
  });
});

describe('how you are doing at this table', () => {
  test('starts even when you sit down, follows each round, and ignores money the house gives', async () => {
    const { room, sit, wallets } = setup();
    const p = sit('t-ana', 'Ana');
    const net = () => room.view().nets[p.id];
    assert.equal(net(), 0, 'even when you sit down');

    room.setBet('t-ana', 50);
    room.setReady('t-ana', true);
    let mid: number | undefined;
    for (let guard = 0; guard < 400 && room.phase !== 'settling'; guard++) {
      // Mid-round, the bet on the table still counts as yours: nothing moves until it settles.
      if (room.phase === 'playing' && mid === undefined) mid = net();
      if (room.phase === 'insurance' && !p.insuranceDecided) room.insurance('t-ana', false);
      const turn = room.view().turn;
      if (turn?.playerId === p.id && turn.options.stand) void room.act('t-ana', 'stand').catch(() => {});
      await pass(100);
    }
    if (mid !== undefined) assert.equal(mid, 0, 'a bet in play is still yours');
    assert.equal(net(), p.lastNet, 'after the round, what it won or lost');

    // Down to $5 (as if lost elsewhere), then a $150 buyback: the loss shows, the buyback doesn't.
    p.wallet.bankroll = 5;
    assert.equal(net(), 5 - 1000);
    room.grantBuyback('t-ana', 150);
    assert.equal(net(), 5 - 1000, 'a buyback is money given, not a win');

    // Someone already down $500 from other tables starts this one even.
    wallets.get('t-bo').bankroll = 500;
    const bo = sit('t-bo', 'Bo');
    assert.equal(room.view().nets[bo.id], 0, 'counted from when you sit down here');
  });
});

describe('table stacks', () => {
  test('a stack caps bets, moves with wins and losses, and reloads from the bankroll', async () => {
    const { room, sit } = setup();
    const p = sit('t-ana', 'Ana');
    room.setStack('t-ana', 100);
    assert.equal(room.view().players[0].bankroll, 100, 'the table shows the stack');
    assert.equal(room.view().players[0].bank, 1000);
    assert.throws(() => room.setBet('t-ana', 150), /table stack/);
    room.setBet('t-ana', 100);
    room.setReady('t-ana', true);
    await playRound(room);
    const net = p.lastNet!;
    assert.equal(p.stack, 100 + net);
    assert.equal(p.wallet.bankroll, 1000 + net);
    if (p.rebet) room.setRebet('t-ana', false); // stay between rounds, to try reloading
    await pass(6000);
    if (p.stack < 10) {
      room.reload('t-ana');
      assert.equal(p.stack, 100);
    } else assert.throws(() => room.reload('t-ana'), /below the minimum/);
  });
});

describe('the lobby', () => {
  test('a public table is listed, empty or not, while a seat is free; private ones only in development', () => {
    const { room, sit } = setup();
    assert.deepEqual(room.listing()?.people, [], 'an empty public table is listed, for the next person to find');
    assert.equal(room.listing()?.open, RULES.seats);
    sit('t-ana', 'Ana');
    assert.deepEqual(room.listing()?.people, [{ name: 'Ana', emoji: null }]);
    assert.equal(room.listing()?.game, 'blackjack', 'the lobby knows which game it plays');
    room.disconnect('t-ana');
    assert.deepEqual(room.listing()?.people, [], 'still listed once everyone has gone');

    // Full of people: nobody could join, so it isn't listed (development lists it anyway).
    room.connect('t-ana');
    for (let i = 1; i < RULES.seats; i++) sit(`t-p${i}`, `P${i}`);
    assert.equal(room.listing(), null);
    assert.equal(room.listing(true)?.open, 0);
    room.leave('t-p1');
    assert.equal(room.listing()?.open, 1, 'listed again once a seat frees');

    room.setPublic('t-ana', false);
    assert.equal(room.listing(), null);
    assert.equal(room.listing(true)?.private, true);
  });
});

describe('saving', () => {
  test('a snapshot restores seats, bets, stacks and visibility, with nobody connected', () => {
    const { room, wallets, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    room.setStack('t-bo', 250);
    room.setBet('t-ana', 40);
    room.setPublic('t-ana', false);
    const saved: RoomSnapshot = JSON.parse(JSON.stringify(room.snapshot()));
    const back = Room.restore(saved, () => {}, wallets);
    assert.equal(back.code, 'TEST');
    assert.equal(back.isPublic, false);
    assert.equal(back.players.get('t-ana')!.seat, 2);
    assert.equal(back.players.get('t-ana')!.bet, 40);
    assert.equal(back.players.get('t-bo')!.stackLimit, 250);
    assert.equal(back.players.get('t-bo')!.stack, 250);
    assert.equal(back.connectedCount, 0);
    assert.notEqual(back.players.get('t-ana')!.awaySince, null, 'away until they reconnect');
  });

  test('money staked mid-round is refunded by the snapshot', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    room.setStack('t-ana', 100);
    room.setBet('t-ana', 30);
    room.setReady('t-ana', true);
    await pass(50);
    assert.equal(room.stakedFor('t-ana'), 30);
    assert.equal(room.snapshot().players[0].stack, 100, 'the stake goes back into the stack');
  });
});
