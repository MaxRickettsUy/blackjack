import { Eraser, Repeat2, Undo2 } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { BUYBACK_BELOW } from '../../../shared/buyback.ts';
import { type Bets, LANDING_NAMES, LIMITS, type ShovelMove, type ShovelPlayerView, type ShoveltossView, TOSS_MS, betTotal, betsProblem, scaleBets } from '../../../shared/shoveltoss.ts';
import { money } from '../../format.ts';
import { Chip, type Denomination } from '../Chip.tsx';
import { Countdown } from '../Countdown.tsx';

/**
 * The Shoveltoss dock (docs/shoveltoss-plan.md, 6.3), as at roulette. While betting: the chip to
 * place, the eraser, Undo, Repeat or ×2, Clear and Toss. Ready: waiting on the others, with Toss
 * now. While the shovel is in the air, what you have riding; once it's down, how you did.
 */

export const SHOVEL_CHIPS: Denomination[] = [1, 5, 25, 100, 500];

/** The chip you're placing, or the eraser. */
export type Placing = Denomination | 'eraser';

/** "Sam", "Sam and Lou", "Sam, Lou and Bea". */
function nameList(list: ShovelPlayerView[]) {
  const n = list.map((p) => p.name);
  return n.length <= 2 ? n.join(' and ') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/**
 * How long until the shovel comes down: a bar along the top of the dock that fills as it's in the
 * air, full as it lands, where the betting clock drained. Worked out once, as it appears (joining
 * mid-toss starts it part full), then left to CSS.
 */
function TossBar({ deadline, skew }: { deadline: number | null; skew: number }) {
  const [left] = useState(() => (deadline ? Math.max(0, Math.min(TOSS_MS, deadline - (Date.now() + skew))) : TOSS_MS));
  return (
    <span class="timer-bar sv-toss-bar" role="progressbar" aria-label="Time until the shovel lands">
      <span style={{ '--from': 1 - left / TOSS_MS, animationDuration: `${left}ms` }} />
    </span>
  );
}

export function ShoveltossDock({
  view,
  me,
  skew,
  bets,
  placing,
  onPlacing,
  onBets,
  onUndo,
  onMove,
  onBuyback,
}: {
  view: ShoveltossView;
  me: ShovelPlayerView;
  skew: number;
  /** Your chips on the layout as you see them now. */
  bets: Bets;
  placing: Placing;
  onPlacing: (p: Placing) => void;
  /** Put down these chips in place of what's there (Repeat, ×2, Clear). */
  onBets: (next: Bets) => void;
  /** Take back the last change, or null if there's nothing to take back. */
  onUndo: (() => void) | null;
  onMove: (move: ShovelMove) => void;
  onBuyback: () => void;
}) {
  const total = betTotal(bets);
  const room = Math.min(me.bank, LIMITS.maxToss);
  // The clock to the toss, as at craps: it starts as betting opens and drains along the top of
  // the dock. When it runs out the shovel goes up with every chip on the layout.
  const counting = view.phase === 'betting' && !!view.deadline;
  const clock = counting && <Countdown deadline={view.deadline} skew={skew} bar />;

  if (view.phase === 'betting' && me.ready) {
    const waiting = view.players.filter((p) => p.id !== me.id && p.connected && !p.npc && !p.ready);
    return (
      <section class="dock rl-dock">
        {clock}
        <p class="dock-note rl-dock-note">
          <span>
            {money(total)} down.{' '}
            {waiting.length ? (
              <>
                Waiting on {nameList(waiting)}
                {counting && (
                  <>
                    , tossing in <Countdown deadline={view.deadline} skew={skew} />s
                  </>
                )}
                .
              </>
            ) : (
              'Tossing now.'
            )}
          </span>
        </p>
        <div class="dock-buttons rl-buttons">
          <button type="button" class="btn ghost" onClick={() => onMove({ kind: 'ready', ready: false })}>
            Change bets
          </button>
          {view.deadline && (
            <button type="button" class="btn primary rl-spin" onClick={() => onMove({ kind: 'now' })}>
              Toss now
            </button>
          )}
        </div>
      </section>
    );
  }

  if (view.phase === 'betting') {
    const broke = me.bank < BUYBACK_BELOW && total === 0;
    const repeat = me.lastBets && betTotal(me.lastBets) > 0 && total === 0 ? me.lastBets : null;
    const canRepeat = !!repeat && betsProblem(repeat, me.bank) === null;
    const doubled = scaleBets(bets, 2);
    return (
      <section class="dock rl-dock">
        {clock}
        {broke ? (
          <div class="dock-row">
            <p class="dock-note">Your bankroll is below {money(BUYBACK_BELOW)}.</p>
            <button type="button" class="btn primary" onClick={onBuyback}>
              Play for a buyback and win up to $1,000
            </button>
          </div>
        ) : (
          <div class="rl-rack" role="radiogroup" aria-label="Chip to place">
            {SHOVEL_CHIPS.map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={placing === v}
                class={`chip-btn rl-pick${placing === v ? ' on' : ''}`}
                disabled={v > me.bank - total && placing !== v}
                onClick={() => onPlacing(v)}
                aria-label={`Place ${money(v)} chips`}
              >
                <Chip value={v} size={44} />
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={placing === 'eraser'}
              class={`rl-eraser rl-pick${placing === 'eraser' ? ' on' : ''}`}
              onClick={() => onPlacing('eraser')}
              aria-label="Take chips off"
              title="Take chips off"
            >
              <Eraser size={20} aria-hidden="true" />
            </button>
          </div>
        )}
        <div class="dock-buttons rl-buttons">
          <button type="button" class="btn ghost rl-icon" disabled={!onUndo} onClick={() => onUndo?.()} aria-label="Undo" title="Undo">
            <Undo2 size={18} aria-hidden="true" />
          </button>
          {repeat ? (
            <button type="button" class="btn ghost" disabled={!canRepeat} onClick={() => onBets(repeat)} title={`Last toss's ${money(betTotal(repeat))} again`}>
              <Repeat2 size={16} aria-hidden="true" /> Repeat
            </button>
          ) : (
            <button type="button" class="btn ghost" disabled={!total || total * 2 > room || betsProblem(doubled, me.bank) !== null} onClick={() => onBets(doubled)} aria-label="Double your bets">
              ×2
            </button>
          )}
          <button type="button" class="btn ghost" disabled={!total} onClick={() => onBets({})}>
            Clear
          </button>
          <button type="button" class="btn primary rl-spin" disabled={!total} onClick={() => onMove({ kind: 'ready', ready: true })}>
            Toss{total ? ` ${money(total)}` : ''}
            {/* It goes up when the clock runs out, with your chips if they're down. */}
            {counting && (
              <span class="rl-spin-clock">
                <Countdown deadline={view.deadline} skew={skew} />s
              </span>
            )}
          </button>
        </div>
      </section>
    );
  }

  const riding = betTotal(me.bets);
  if (view.phase === 'tossing') {
    return (
      <section class="dock rl-dock">
        <TossBar key={view.toss} deadline={view.deadline} skew={skew} />
        <p class="dock-note rl-dock-note">{riding ? `No more bets. You have ${money(riding)} on this toss.` : "No more bets. You're in on the next toss."}</p>
      </section>
    );
  }

  // Landed.
  const played = riding > 0 && me.lastNet !== null;
  return (
    <section class="dock rl-dock">
      <div class="rl-landed">
        <p class="dock-note rl-dock-note">
          <span class={`sv-mark ${view.landing}`}>{LANDING_NAMES[view.landing!]}</span>
          {!played ? (
            ''
          ) : me.lastNet! > 0 ? (
            <>
              You won <strong class="up">{money(me.lastNet!)}</strong>
            </>
          ) : me.lastNet! < 0 ? (
            <>
              You lost <strong class="down">{money(-me.lastNet!)}</strong>
            </>
          ) : (
            'You broke even'
          )}
        </p>
      </div>
    </section>
  );
}
