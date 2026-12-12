import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { openTable, reconcileChips } from '../server/games.ts';
import { HoldemRoom } from '../server/holdem/room.ts';
import { Wallets, holdings } from '../server/wallets.ts';
import { type HoldemView, dealTime } from '../shared/holdem.ts';

/** A Hold'em table: buy-ins, dealing, clocks, leaving, hidden cards and saving (docs/casino-plan.md, 2a). */

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 100) {
    mock.timers.tick(100);
    await new Promise((r) => setImmediate(r));
  }
}

/** From sitting down to the first turn: the 3 seconds before a deal, then the cards going round `players`. */
const untilFirstTurn = (players: number) => pass(3100 + dealTime(players) + 300);

function setup() {
  const wallets = new Wallets(() => true);
  const room = new HoldemRoom('POKR', () => {}, wallets, undefined, { npcs: false });
  const sit = (token: string, name = token) => {
    room.join(token, name, 'UTC');
    room.connect(token);
    return room.players.get(token)!;
  };
  return { room, wallets, sit };
}

/** Everyone's money: bankrolls plus chips on the table. Never changes. */
const money = (wallets: Wallets) => [...wallets.all()].reduce((s, w) => s + holdings(w), 0);

/** The player whose turn it is acts: call or check (or `move`). */
function actFor(room: HoldemRoom, move?: 'fold' | 'allin') {
  const v = room.view();
  const p = [...room.players.values()].find((q) => q.id === v.turn?.playerId);
  if (!p || !v.turn) return false;
  room.act(p.token, move ? { kind: move } : { kind: v.turn.toCall ? 'call' : 'check' });
  return true;
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-08T15:00:00Z').getTime() }));
afterEach(() => mock.timers.reset());

describe('sitting down', () => {
  test('sitting buys in for 100 big blinds from the bankroll; the chips count as on the table', () => {
    const { room, sit } = setup();
    const p = sit('t-ana', 'Ana');
    assert.equal(p.chips, 200);
    assert.equal(p.wallet.bankroll, 800);
    assert.equal(p.wallet.onTables, 200);
    assert.equal(room.view().players[0].stack, 200);
  });

  test('you see your chips here "of" everything you have; nobody else\'s total is sent', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const v = room.view('t-ana');
    assert.equal(v.players.find((p) => p.name === 'Ana')!.bank, 1000, '$200 on the table of $1,000');
    assert.equal(v.players.find((p) => p.name === 'Bo')!.bank, null);
    await pass(3100);
    const during = room.view('t-ana').players.find((p) => p.name === 'Ana')!;
    assert.equal(during.bank, 1000, 'blinds in front of you still count');
    assert.equal(during.stack + during.bet, 200);
  });

  test('a short bankroll buys in for what it has', () => {
    const { room, wallets } = setup();
    wallets.get('t-bo').bankroll = 70;
    room.join('t-bo', 'Bo', 'UTC');
    assert.equal(room.players.get('t-bo')!.chips, 70);
    assert.equal(wallets.get('t-bo').bankroll, 0);
  });

  test('leaving between hands cashes out', () => {
    const { room, sit } = setup();
    const p = sit('t-ana', 'Ana');
    room.leave('t-ana');
    assert.equal(p.chips, 0);
    assert.equal(p.wallet.bankroll, 1000);
    assert.equal(p.wallet.onTables, undefined);
  });

  test('nobody is dealt in alone, and no hand starts without a person connected', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    await pass(5000);
    assert.equal(room.view().street, 'waiting');
    sit('t-bo', 'Bo');
    await pass(3100);
    assert.equal(room.view().street, 'preflop');
  });
});

describe('stakes, sitting out and topping up', () => {
  test('a $5/$10 table buys in for up to $1,000, and the lobby lists its blinds', () => {
    const wallets = new Wallets(() => true);
    const room = openTable('holdem', 'BIGS', () => {}, wallets, '5-10') as HoldemRoom;
    room.join('t-ana', 'Ana', 'UTC');
    room.connect('t-ana');
    assert.equal(room.players.get('t-ana')!.chips, 1000);
    assert.deepEqual(room.view().buyIn, { min: 400, max: 1000 });
    assert.equal(room.listing()?.stakes, '$5/$10');
    assert.equal((openTable('holdem', 'ODDS', () => {}, wallets, 'nonsense') as HoldemRoom).stakes.big, 2, 'unknown stakes are the lowest');
  });

  test('sitting out deals you out until you come back; topping up refills you from your bankroll', async () => {
    const { room, sit } = setup();
    const ana = sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    room.setSittingOut('t-ana', true);
    await pass(3100);
    assert.equal(room.view().street, 'waiting', 'Bo alone is not dealt in');
    room.setSittingOut('t-ana', false);
    await pass(3100);
    assert.equal(room.view().street, 'preflop');
    assert.throws(() => room.topUp('t-ana'), /Top up between hands|already at the most/);
    for (let guard = 0; guard < 100 && room.view().street !== 'showdown'; guard++) {
      actFor(room, 'fold');
      await pass(500);
    }
    await pass(5100);
    if (ana.chips < 200) {
      room.topUp('t-ana');
      assert.equal(ana.chips, 200);
    }
  });
});

describe('your total', () => {
  test("leaving mid-hand, your chips still count in your profile's total until they're cashed out", async () => {
    const { room, sit, wallets } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    await untilFirstTurn(2);
    assert.notEqual(room.view().street, 'waiting', 'a hand is under way');
    room.leave('t-ana');
    const mid = wallets.profile('t-ana')!;
    assert.equal(mid.bankroll, 800, 'the bankroll alone is missing the $200 on the table');
    assert.equal(mid.total, 1000, 'the total has it');
    for (let guard = 0; guard < 50 && room.players.get('t-ana')?.seat !== null; guard++) {
      actFor(room, 'fold');
      await pass(1000);
    }
    const after = wallets.profile('t-ana')!;
    assert.equal(after.total, after.bankroll, 'cashed out: everything is back in the bankroll');
  });
});

describe('buybacks', () => {
  test('out of chips with under $10 to your name, you can play for a buyback; the winnings come back as chips', () => {
    const { room, sit } = setup();
    const ana = sit('t-ana', 'Ana');
    assert.throws(() => room.buybackFloor('t-ana'), /below \$10/, 'not while you have chips here');
    // Ana loses her stack and has $3 left in her bankroll; she sits out, out of chips.
    ana.chips = 0;
    ana.wallet.onTables = 0;
    ana.wallet.bankroll = 3;
    ana.sittingOut = true;
    assert.equal(room.buybackFloor('t-ana'), 10);
    room.grantBuyback('t-ana', 250, 'Prize wheel');
    assert.equal(ana.chips, 200, 'bought back in, up to the most she can bring');
    assert.equal(ana.wallet.bankroll, 53, 'the rest stays in her bankroll');
    assert.equal(ana.wallet.onTables, 200);
    assert.equal(ana.sittingOut, false, 'dealt back in');
  });

  test('a small buyback still buys in, and deals you in if it covers the big blind', () => {
    const { room, sit } = setup();
    const ana = sit('t-ana', 'Ana');
    ana.chips = 0;
    ana.wallet.onTables = 0;
    ana.wallet.bankroll = 0;
    ana.sittingOut = true;
    room.grantBuyback('t-ana', 10, 'Chip drop');
    assert.equal(ana.chips, 10);
    assert.equal(ana.wallet.bankroll, 0);
    assert.equal(ana.sittingOut, false);
  });
});

describe('a hand', () => {
  test('each player sees only their own hole cards; ids of hidden cards match nothing shown', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    await pass(3100);
    const ana: HoldemView = room.view('t-ana');
    const anaSelf = ana.players.find((p) => p.name === 'Ana')!;
    const anaBo = ana.players.find((p) => p.name === 'Bo')!;
    assert.ok(anaSelf.cards.every((c) => !('hidden' in c)), 'Ana sees her cards');
    assert.ok(anaBo.cards.every((c) => 'hidden' in c), "Ana doesn't see Bo's");
    assert.ok(anaSelf.best?.name, 'and what she holds is spelled out');
    assert.equal(anaBo.best, null);
    const spectator = room.view(null);
    assert.ok(spectator.players.every((p) => p.cards.every((c) => 'hidden' in c)), 'nobody else sees any');
    assert.ok(!JSON.stringify(ana).includes('t-bo'), "no one's token is in the view");
  });

  test('a hand plays through to the end, and the chips move between players with nothing lost', async () => {
    const { room, wallets, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const before = money(wallets);
    await untilFirstTurn(2);
    for (let guard = 0; guard < 100 && room.view().street !== 'showdown'; guard++) {
      actFor(room);
      await pass(1500);
    }
    assert.equal(room.view().street, 'showdown');
    const won = room.view().players.filter((p) => p.won);
    assert.ok(won.length >= 1, 'someone won');
    assert.equal(money(wallets), before);
    for (const p of room.players.values()) assert.equal(p.wallet.onTables ?? 0, p.chips, `${p.name}'s chips on the table match`);
    // Results stay up for 5 seconds, then the next hand comes 3 seconds later.
    await pass(8200);
    assert.equal(room.view().hand, 2, 'the next hand is dealt');
  });

  test('nobody acts while the cards are going round; the first turn comes once they have landed', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    sit('t-cy', 'Cy');
    await pass(3100);
    const dealing = room.view();
    assert.equal(dealing.street, 'preflop');
    assert.ok(dealing.players.every((p) => p.cards.length === 2), 'the cards are out');
    assert.equal(dealing.turn, null, 'but nobody is on turn yet');
    assert.equal(dealing.deadline, null, 'and no clock is running');
    for (const p of room.players.values()) assert.throws(() => room.act(p.token, { kind: 'fold' }), /still being dealt/);
    await pass(dealTime(3) + 300);
    assert.ok(room.view().turn, 'the first turn, once the last card has landed');
  });

  test("the clock checks or folds for you; two in a row and you're sitting out", async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    await untilFirstTurn(2);
    const first = room.view().turn!.playerId;
    const p = [...room.players.values()].find((q) => q.id === first)!;
    await pass(20_100);
    assert.equal(p.timeouts, 0, 'still time at 20 seconds');
    await pass(5_000);
    assert.equal(p.timeouts, 1, 'out of time at 25');
    assert.ok(room.view().log.some((l) => l.text === `${p.name} ran out of time`));
    // Next hand: let it run out on them again.
    for (let guard = 0; guard < 200 && p.timeouts < 2; guard++) {
      const v = room.view();
      if (v.turn && v.turn.playerId !== p.id) actFor(room);
      await pass(1000);
    }
    assert.equal(p.sittingOut, true);
  });

  test('leaving mid-hand folds you when your turn comes, and cashes out when the hand ends', async () => {
    const { room, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    sit('t-cy', 'Cy');
    await untilFirstTurn(3);
    const leaver = [...room.players.values()].find((q) => q.id !== room.view().turn!.playerId)!;
    room.leave(leaver.token);
    assert.notEqual(leaver.seat, null, 'still seated while the hand plays');
    for (let guard = 0; guard < 200 && room.view().hand === 1; guard++) {
      actFor(room);
      await pass(1000);
    }
    await pass(9000);
    assert.equal(leaver.seat, null);
    assert.equal(leaver.chips, 0);
    assert.equal(leaver.wallet.onTables, undefined);
  });
});

describe('saving', () => {
  test('a restart mid-hand voids it: everyone has the chips they had when it was dealt', async () => {
    const { room, wallets, sit } = setup();
    sit('t-ana', 'Ana');
    sit('t-bo', 'Bo');
    const before = money(wallets);
    await untilFirstTurn(2);
    actFor(room, 'allin');
    const saved = JSON.parse(JSON.stringify(room.snapshot()));
    assert.deepEqual(
      saved.players.map((p: { chips: number }) => p.chips),
      [200, 200],
    );
    const back = HoldemRoom.restore(saved, () => {}, wallets);
    reconcileChips(wallets, [back]);
    assert.equal(money(wallets), before, 'nothing gained or lost');
    assert.equal(back.view().street, 'waiting');
    assert.equal(back.players.get('t-ana')!.chips, 200);
  });
});

describe('every dollar accounted for', () => {
  test('200 hands between bots who call, raise, fold and leave: total money never changes', async () => {
    const { room, wallets, sit } = setup();
    // Deep pockets, so nobody goes broke and stops the game before 200 hands.
    for (const t of ['a', 'b', 'c', 'd', 'e']) wallets.get(`t-${t}`).bankroll = 100_000;
    for (const t of ['a', 'b', 'c', 'd', 'e']) sit(`t-${t}`);
    const before = money(wallets);
    const rnd = (n: number) => Math.floor(Math.random() * n);
    for (let guard = 0; guard < 80_000 && room.view().hand < 200; guard++) {
      const v = room.view();
      const p = [...room.players.values()].find((q) => q.id === v.turn?.playerId);
      if (p && v.turn) {
        const roll = rnd(10);
        if (roll === 0) room.act(p.token, { kind: 'fold' });
        else if (roll === 1 && v.turn.minTo !== null) {
          const facing = v.players.some((q) => q.bet > 0);
          room.act(p.token, { kind: facing ? 'raise' : 'bet', to: v.turn.minTo });
        }
        else if (roll === 2 && (v.turn.minTo !== null || v.turn.toCall >= p.chips)) room.act(p.token, { kind: 'allin' });
        else room.act(p.token, { kind: v.turn.toCall ? 'call' : 'check' });
      }
      // Now and then someone leaves and comes back, or tops up.
      if (rnd(200) === 0) {
        const q = [...room.players.values()][rnd(room.players.size)];
        if (q.seat !== null) room.leave(q.token);
        else sit(q.token);
      }
      if (rnd(100) === 0) {
        const q = [...room.players.values()].find((x) => x.seat !== null && x.chips < 50 && !x.inRound);
        if (q && q.wallet.bankroll > 0) room.topUp(q.token);
      }
      await pass(rnd(3) ? 100 : 1500);
      assert.equal(money(wallets), before, `money changed at hand ${room.view().hand}`);
    }
    assert.ok(room.view().hand >= 200, `played ${room.view().hand} hands`);
  });
});

describe('NPC seats', () => {
  /** A Hold'em table with NPCs, at a time when (Math.random at 0.99) none would choose to sit. */
  function quiet() {
    mock.method(Math, 'random', () => 0.99);
    const wallets = new Wallets(() => true);
    const room = new HoldemRoom('POKR', () => {}, wallets, undefined, { npcs: true });
    const sit = (token: string) => {
      room.join(token, token, 'UTC');
      room.connect(token);
    };
    const npcs = () => [...room.players.values()].filter((p) => p.npc && p.seat !== null);
    return { room, sit, npcs };
  }
  afterEach(() => mock.restoreAll());

  test('a person never plays alone: two NPCs sit down, even when nobody would', () => {
    const { sit, npcs } = quiet();
    sit('t-ana');
    assert.equal(npcs().length, 2);
  });

  test('NPCs who cash out are replaced straight away', () => {
    const { sit, npcs } = quiet();
    sit('t-ana');
    const before = npcs().map((p) => p.token);
    for (const p of npcs()) p.npc!.staying = 0;
    sit('t-bo'); // between hands, seats are looked at again
    assert.equal(npcs().length, 2);
    assert.ok(npcs().every((p) => !before.includes(p.token)), 'new faces');
  });

  test('people come first: the floor only uses seats people leave free', () => {
    const { room, sit, npcs } = quiet();
    for (const t of ['t-1', 't-2', 't-3', 't-4']) sit(t);
    assert.equal(npcs().length, 2, 'four people and two NPCs fill the six seats');
    sit('t-5');
    assert.equal(npcs().length, 1, 'a fifth person takes an NPC seat');
    sit('t-6');
    assert.equal(npcs().length, 0, 'six people: no NPCs');
    room.leave('t-6');
    assert.equal(npcs().length, 1, 'a seat frees and an NPC takes it');
  });

  test('when the last person leaves, the NPCs go too', () => {
    const { room, sit, npcs } = quiet();
    sit('t-ana');
    room.leave('t-ana');
    assert.equal(npcs().length, 0);
  });
});

describe('the win/loss tracker', () => {
  test("each hand you're dealt adds what it made or cost you; sitting down again starts afresh", async () => {
    const { room, sit } = setup();
    const ana = sit('t-ana', 'Ana');
    const bo = sit('t-bo', 'Bo');
    assert.deepEqual(room.view().players.map((p) => p.recent), [[], []], 'nothing before the first hand');
    await untilFirstTurn(2);
    // Heads-up, the small blind acts first and folds: $1 to the big blind.
    actFor(room, 'fold');
    await pass(1000);
    assert.deepEqual([ana.recent, bo.recent].map((r) => r[0]).sort(), [-1, 1]);
    assert.deepEqual(room.view().players.map((p) => p.recent.length), [1, 1]);

    await pass(5100);
    room.leave('t-ana');
    sit('t-ana', 'Ana');
    assert.deepEqual(ana.recent, [], 'a fresh tracker each time you sit down');
    assert.equal(bo.recent.length, 1);
  });

  test('a restart keeps it', () => {
    const { room, sit, wallets } = setup();
    sit('t-ana', 'Ana').recent = [5, -2, 0];
    const back = HoldemRoom.restore(room.snapshot(), () => {}, wallets);
    assert.deepEqual(back.players.get('t-ana')!.recent, [5, -2, 0]);
  });
});
