import { type Happening, type Objective, type ObjectivesView, REWARDS, objectivesOn } from '../shared/objectives.ts';
import { dayOf } from './days.ts';
import { validTimeZone } from './npc.ts';
import { type Wallet, creditGift } from './wallets.ts';

/**
 * Daily objectives (docs/objectives-plan.md, the list in shared/objectives.ts): counting each
 * player's progress on their own day's three, and paying each one the moment it's done. The day is
 * the player's own, in their time zone (`wallet.tz`, from sitting down), as for buybacks.
 */

/** Saved on the wallet: the day it's for, and each of that day's three, easy first. */
export interface ObjectiveProgress {
  day: string;
  progress: number[];
  done: boolean[];
}

/** One done, for the table to tell the player. */
export interface ObjectiveDone {
  objective: Objective;
  reward: number;
}

/** Told whenever someone finishes one (server/index.ts tells their browser). */
let onDone: (token: string, done: ObjectiveDone) => void = () => {};
export function whenObjectiveDone(f: (token: string, done: ObjectiveDone) => void) {
  onDone = f;
}

/** A wallet's calendar day now, in its time zone (UTC if it hasn't given a good one). */
export const walletDay = (w: Wallet, now = Date.now()) => dayOf(now, validTimeZone(w.tz) ? w.tz : 'UTC');

/** The wallet's progress for today, started over if what's saved is for another day. */
function today(w: Wallet, now = Date.now()): ObjectiveProgress {
  const day = walletDay(w, now);
  if (w.objectives?.day !== day) w.objectives = { day, progress: [0, 0, 0], done: [false, false, false] };
  return w.objectives;
}

/**
 * What happened to one player in a round that's just settled, each happening once per time
 * (`['blackjack.hand', 'blackjack.win']` for a won hand). Counts toward today's three, and pays
 * any that this finishes. Only for players with money of their own in the round, never NPCs.
 */
export function noteObjectives(w: Wallet, happened: readonly Happening[], now = Date.now()) {
  if (happened.length === 0) return;
  const mine = today(w, now);
  objectivesOn(mine.day).forEach((o, i) => {
    if (mine.done[i]) return;
    if (o.breaks && happened.includes(o.breaks)) mine.progress[i] = 0;
    const more = happened.filter((h) => h === o.counts).length;
    if (more === 0) return;
    mine.progress[i] = Math.min(o.target, mine.progress[i] + more);
    if (mine.progress[i] < o.target) return;
    mine.done[i] = true;
    const reward = REWARDS[o.tier];
    creditGift(w, reward);
    w.objectivesDone = (w.objectivesDone ?? 0) + 1;
    onDone(w.token, { objective: o, reward });
  });
}

/** Today's three and how far the wallet has got, for GET /api/objectives. */
export function objectivesView(w: Wallet | null, tz: unknown, now = Date.now()): ObjectivesView {
  const mine = w ? today(w, now) : null;
  const day = mine?.day ?? dayOf(now, validTimeZone(tz) ? tz : 'UTC');
  return {
    day,
    objectives: objectivesOn(day).map((o, i) => ({
      id: o.id,
      tier: o.tier,
      game: o.game,
      label: o.label,
      target: o.target,
      progress: mine?.progress[i] ?? 0,
      done: mine?.done[i] ?? false,
      reward: REWARDS[o.tier],
    })),
  };
}
