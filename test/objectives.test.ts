import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { OBJECTIVES, OBJECTIVE_GAMES, REWARDS, objectivesOn } from '../shared/objectives.ts';
import { noteObjectives, objectivesView, walletDay, whenObjectiveDone } from '../server/objectives.ts';
import { Wallets, profitOf } from '../server/wallets.ts';

const DAY = 24 * 60 * 60 * 1000;
const dates = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * DAY).toISOString().slice(0, 10));

/** The first day from 2027-01-01 whose three include `id`, at noon UTC. */
function dayWith(id: string) {
  const day = dates('2027-01-01', 400).find((d) => objectivesOn(d).some((o) => o.id === id))!;
  return { day, noon: Date.parse(`${day}T12:00:00Z`), index: objectivesOn(day).findIndex((o) => o.id === id) };
}

function wallet(token = 'tok-objectives-001') {
  const w = new Wallets(() => false, 500).get(token);
  w.tz = 'UTC';
  return w;
}

describe('the day’s three', () => {
  test('one objective in each tier for each game, and every one has a target', () => {
    for (const game of OBJECTIVE_GAMES)
      for (const tier of ['easy', 'medium', 'hard'] as const) assert.equal(OBJECTIVES.filter((o) => o.game === game && o.tier === tier).length, 1, `${game} ${tier}`);
    for (const o of OBJECTIVES) assert.ok(o.target >= 1);
  });

  test('easy, medium and hard, from three different games, every day for two years', () => {
    for (const d of dates('2026-12-01', 730)) {
      const three = objectivesOn(d);
      assert.deepEqual(three.map((o) => o.tier), ['easy', 'medium', 'hard'], d);
      assert.equal(new Set(three.map((o) => o.game)).size, 3, d);
    }
  });

  test('the same date always has the same three', () => {
    assert.deepEqual(objectivesOn('2027-03-14'), objectivesOn('2027-03-14'));
  });

  test('the hard one is never the same two days running, and every game has its turn within 12 days', () => {
    const days = dates('2026-12-01', 730);
    const hard = days.map((d) => objectivesOn(d)[2].game);
    for (let i = 1; i < hard.length; i++) assert.notEqual(hard[i], hard[i - 1], days[i]);
    for (let i = 0; i + 12 <= hard.length; i++) assert.equal(new Set(hard.slice(i, i + 12)).size, 6, days[i]);
  });
});

describe('counting and paying', () => {
  test('done the moment it reaches its target: paid once, counted as money given, not profit', () => {
    const { noon, index } = dayWith('bj-naturals');
    const w = wallet();
    const told: string[] = [];
    whenObjectiveDone((token, d) => told.push(`${token} ${d.objective.id} ${d.reward}`));
    noteObjectives(w, ['blackjack.hand', 'blackjack.natural'], noon);
    assert.equal(w.objectives!.progress[index], 1);
    assert.equal(w.bankroll, 500);
    noteObjectives(w, ['blackjack.hand', 'blackjack.natural'], noon);
    assert.equal(w.objectives!.done[index], true);
    assert.equal(w.bankroll, 500 + REWARDS.medium);
    assert.equal(profitOf(w), 0, 'the reward is money given');
    assert.equal(w.objectivesDone, 1);
    noteObjectives(w, ['blackjack.natural'], noon);
    assert.equal(w.bankroll, 500 + REWARDS.medium, 'paid only once');
    assert.deepEqual(told, [`tok-objectives-001 bj-naturals ${REWARDS.medium}`]);
    whenObjectiveDone(() => {});
  });

  test('a winning run: a loss starts it over, a push neither adds nor breaks it', () => {
    const { noon, index } = dayWith('bj-streak');
    const w = wallet();
    const hand = (r: 'win' | 'loss' | 'push') =>
      noteObjectives(w, ['blackjack.hand', ...(r === 'win' ? (['blackjack.win'] as const) : r === 'loss' ? (['blackjack.loss'] as const) : [])], noon);
    for (const r of ['win', 'win', 'win', 'loss', 'win', 'push', 'win', 'win', 'win'] as const) hand(r);
    assert.equal(w.objectives!.progress[index], 4);
    assert.equal(w.objectives!.done[index], false);
    hand('win');
    assert.equal(w.objectives!.done[index], true);
    hand('loss');
    assert.equal(w.objectives!.progress[index], 5, 'done stays done');
  });

  test('two of one happening in a round count twice (two hardways on one throw)', () => {
    const { noon, index } = dayWith('st-sticks');
    const w = wallet();
    noteObjectives(w, ['shoveltoss.toss', 'shoveltoss.stick', 'shoveltoss.stick'], noon);
    assert.equal(w.objectives!.done[index], true);
  });

  test('a new day in your own time zone starts over', () => {
    const { day, index } = dayWith('rl-spins');
    const w = wallet();
    w.tz = 'America/New_York';
    // 11pm in New York on that day is 4am UTC the next.
    const lateEvening = Date.parse(`${day}T23:00:00-05:00`);
    assert.equal(walletDay(w, lateEvening), day);
    noteObjectives(w, ['roulette.spin'], lateEvening);
    assert.equal(w.objectives!.progress[index], 1);
    // 1am the next day in New York: that day's three, from nothing.
    const nextMorning = lateEvening + 2 * 60 * 60 * 1000;
    const next = objectivesView(w, null, nextMorning);
    assert.notEqual(next.day, day);
    assert.ok(next.objectives.every((o) => o.progress === 0));
  });

  test("the view: today's three with progress, and a fresh three for someone with no wallet yet", () => {
    const { day, noon } = dayWith('he-hands');
    const w = wallet();
    noteObjectives(w, ['holdem.hand', 'holdem.hand'], noon);
    const view = objectivesView(w, null, noon);
    assert.equal(view.day, day);
    assert.deepEqual(view.objectives.map((o) => o.reward), [REWARDS.easy, REWARDS.medium, REWARDS.hard]);
    assert.equal(view.objectives.find((o) => o.id === 'he-hands')!.progress, 2);
    const stranger = objectivesView(null, 'UTC', noon);
    assert.ok(stranger.objectives.every((o) => o.progress === 0 && !o.done));
  });
});
