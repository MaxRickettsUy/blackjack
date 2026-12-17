import { useEffect } from 'preact/hooks';
import type { ObjectiveView, ObjectivesView, Tier } from '../../shared/objectives.ts';
import { money } from '../format.ts';
import { type ObjectiveNote, useObjectives } from '../net.ts';

/**
 * Daily objectives on screen (docs/objectives-plan.md): today's three with a bar for each, in the
 * lobby and at the top of the table menu's Games tab, and a note at the table as one is done. They
 * never pop up on their own.
 */

const TIER_NAMES: Record<Tier, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function Row({ o }: { o: ObjectiveView }) {
  const share = Math.min(1, o.progress / o.target);
  return (
    <li class={`objective tier-${o.tier}${o.done ? ' done' : ''}`}>
      <div class="objective-head">
        <span class="objective-tier">{TIER_NAMES[o.tier]}</span>
        <span class="objective-reward">{o.done ? 'Done' : money(o.reward)}</span>
      </div>
      <p class="objective-label">{o.label}</p>
      {o.target > 1 || !o.done ? (
        <div class="objective-progress">
          <span class="objective-bar" role="progressbar" aria-valuemin={0} aria-valuemax={o.target} aria-valuenow={o.progress} aria-label={o.label}>
            <span class="objective-fill" style={{ width: `${share * 100}%` }} />
          </span>
          <span class="objective-count">
            {o.progress} of {o.target}
          </span>
        </div>
      ) : null}
    </li>
  );
}

/** Today's three, easy first. */
export function ObjectivesList({ view }: { view: ObjectivesView }) {
  return (
    <ul class="objectives">
      {view.objectives.map((o) => (
        <Row key={o.id} o={o} />
      ))}
    </ul>
  );
}

/** How many of today's are done, for a heading's corner. */
const doneCount = (view: ObjectivesView) => view.objectives.filter((o) => o.done).length;

/** The lobby's card: today's three, under the leaderboard and the Vault. */
export function TodayCard() {
  const view = useObjectives();
  if (!view) return null;
  return (
    <section class="today" aria-labelledby="today-title">
      <div class="today-head">
        <h2 id="today-title" class="today-title">
          Today's objectives
        </h2>
        <span class="today-meta">{doneCount(view) === 3 ? 'All done. New ones at midnight' : `${doneCount(view)} of 3 done · New ones at midnight`}</span>
      </div>
      <ObjectivesList view={view} />
    </section>
  );
}

/** The table menu's: the same three, at the top of the Games tab. */
export function MenuObjectives() {
  const view = useObjectives();
  if (!view) return null;
  return (
    <section class="menu-objectives" aria-labelledby="menu-objectives-title">
      <h2 id="menu-objectives-title" class="panel-title">
        Today's objectives <span class="today-meta">{doneCount(view)} of 3 done</span>
      </h2>
      <ObjectivesList view={view} />
    </section>
  );
}

/** Said at the table for a few seconds as one is done: the money is already in your bankroll. */
export function ObjectiveDoneNote({ note, onDone }: { note: ObjectiveNote; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4500);
    return () => clearTimeout(t);
  }, [note.id]);
  return (
    <div class={`objective-note tier-${note.tier}`} role="status" key={note.id}>
      <span class="objective-note-kicker">Objective done · +{money(note.reward)}</span>
      <span class="objective-note-label">{note.label}</span>
    </div>
  );
}
