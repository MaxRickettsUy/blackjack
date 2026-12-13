import { BETS, type Bets, type Outcome, POINTS, type Point, maxOdds, oddsStep } from '../../shared/craps.ts';
import { randInt } from '../npc.ts';

/**
 * Craps' house regulars (docs/craps-plan.md, 5.5). Each bets in keeping with a personality as
 * betting opens before every throw, and takes the dice when they come round. Coming and going is
 * the shared table's (server/table.ts), counted in shooters' hands.
 *
 * An NPC only says what it would like to change. The room puts each change through the same checks
 * a person's bets go through (shared/craps.ts betsProblem), one at a time, so an NPC can never make
 * a bet a person couldn't, and one it can't cover is simply left off.
 */

export type CrapsKind = 'right' | 'dark' | 'come' | 'sixeight' | 'ironcross' | 'hardway';

export interface CrapsNpc {
  kind: CrapsKind;
  /** Their usual bet, in dollars. */
  unit: number;
  /** Shooters' hands left before they get up and leave on their own. */
  staying: number;
  /** How many numbers the come builder likes covered: two or three. */
  spread: number;
  departing?: boolean;
}

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

const KINDS: { kind: CrapsKind; weight: number; unit: readonly number[] }[] = [
  { kind: 'right', weight: 3, unit: [5, 10, 10, 25, 50] },
  { kind: 'dark', weight: 1, unit: [5, 10, 25] },
  { kind: 'come', weight: 2, unit: [5, 10, 15] },
  // Their unit is a Place 6 and 8 bet, so it goes in $6s.
  { kind: 'sixeight', weight: 2, unit: [6, 12, 18, 30] },
  // A Place 5 and the Field at their unit; Place 6 and 8 at the nearest $6 step to it.
  { kind: 'ironcross', weight: 1, unit: [5, 10, 20] },
  { kind: 'hardway', weight: 2, unit: [5, 10] },
];

export function newCrapsNpc(): CrapsNpc {
  let r = Math.random() * KINDS.reduce((s, k) => s + k.weight, 0);
  const k = KINDS.find((x) => (r -= x.weight) < 0) ?? KINDS[0];
  return { kind: k.kind, unit: pick(k.unit), staying: randInt(2, 6), spread: randInt(2, 3) };
}

/** An NPC of a given kind, for tests. */
export function crapsNpcOf(kind: CrapsKind, unit = kind === 'sixeight' ? 12 : 10): CrapsNpc {
  return { kind, unit, staying: 99, spread: 3 };
}

/** What an NPC sits down with, or buys more with: 40 to 100 times their unit, to the nearest $5. */
export function crapsNpcBankroll(npc: CrapsNpc): number {
  return Math.max(200, Math.round((npc.unit * randInt(40, 100)) / 5) * 5);
}

/** Enough to keep playing their way: a few units. Below it, they buy more chips. */
export const crapsNpcLow = (npc: CrapsNpc) => npc.unit * 4;

/** `n` rounded down to a whole number of `step`s, at least one step. */
const steps = (n: number, step: number) => Math.max(step, Math.floor(n / step) * step);

/** The odds behind each of their bets that has none yet: full odds, or (for the hardway dreamer) about one times. */
const oddsFor = (bets: Bets, point: Point | null, full: boolean): Bets => {
  const out: Bets = {};
  for (const id of Object.keys(bets)) {
    const odds =
      id === 'pass' ? 'odds-pass' : id === 'dont' ? 'odds-dont' : /^(dont)?come\d+$/.test(id) ? `odds-${id}` : null;
    if (!odds || (bets[odds] ?? 0) > 0) continue;
    const most = maxOdds(bets, odds, point);
    if (!most) continue;
    out[odds] = full ? most : Math.min(most, steps(bets[id], oddsStep(odds, point)));
  }
  return out;
};

/**
 * What they'd like to change on the felt before the next throw, given what they have down, the
 * point, how the last throw went for them (`outcomes`), and whether they're shooting. Only changes:
 * bets left out stay as they are. The room checks each one (see above).
 */
export function crapsNpcBets(npc: CrapsNpc, bets: Bets, point: Point | null, outcomes: readonly Outcome[], shooting: boolean): Bets {
  const u = npc.unit;
  const c: Bets = {};
  const has = (id: string) => (bets[id] ?? 0) > 0;
  const won = (id: string) => outcomes.some((o) => o.bet === id && o.outcome === 'win');
  const line = npc.kind === 'dark' ? 'dont' : 'pass';
  const lineUnit = npc.kind === 'sixeight' ? 5 : steps(u, 5);

  if (point === null) {
    // A come-out. The line players bet it (sitting the odd come-out out unless they're shooting);
    // the Place bettors only to shoot, at the table minimum.
    if (!has('pass') && !has('dont')) {
      const placer = npc.kind === 'sixeight' || npc.kind === 'ironcross';
      if (shooting) c[line] = placer ? 5 : lineUnit;
      else if (!placer && Math.random() >= 0.08) c[line] = lineUnit;
    }
    // Field and props are one-roll: the iron cross keeps the Field going, the dreamer a Yo for the shooter.
    if (npc.kind === 'ironcross' && !has('field') && Object.keys(bets).some((id) => id.startsWith('place'))) c.field = u;
    if (npc.kind === 'hardway' && shooting && !has('yo') && Math.random() < 0.4) c.yo = Math.max(1, u / 5);
    return c;
  }

  switch (npc.kind) {
    case 'right':
      Object.assign(c, oddsFor(bets, point, true));
      break;
    case 'dark':
      Object.assign(c, oddsFor(bets, point, true));
      break;
    case 'come': {
      Object.assign(c, oddsFor(bets, point, true));
      const covered = POINTS.filter((n) => has(`come${n}`)).length + (has('pass') ? 1 : 0);
      if (covered < npc.spread && !has('come')) c.come = steps(u, 5);
      break;
    }
    case 'sixeight':
      for (const id of ['place6', 'place8']) {
        if (!has(id)) c[id] = u;
        // Pressing: now and then, a hit doubles the bet, up to four times their unit.
        else if (won(id) && bets[id] < u * 4 && Math.random() < 0.35) c[id] = bets[id] * 2;
      }
      break;
    case 'ironcross':
      for (const id of ['place5', 'place6', 'place8']) {
        if (!has(id)) c[id] = steps(id === 'place5' ? u : (u * 6) / 5, BETS.get(id)!.step);
      }
      if (!has('field')) c.field = u;
      break;
    case 'hardway': {
      Object.assign(c, oddsFor(bets, point, false));
      const h = Math.max(1, u / 5);
      for (const n of [4, 6, 8, 10]) if (!has(`hard${n}`)) c[`hard${n}`] = h;
      if (shooting && !has('yo') && Math.random() < 0.4) c.yo = h;
      break;
    }
  }
  return c;
}
