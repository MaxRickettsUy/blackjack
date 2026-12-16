import { Eraser, Repeat2, Undo2 } from 'lucide-preact';
import { BUYBACK_BELOW } from '../../../shared/buyback.ts';
import { type BaccaratMove, type BaccaratPlayerView, type BaccaratView, type Bets, LIMITS, WINNER_NAMES, betTotal, betsProblem, scaleBets } from '../../../shared/baccarat.ts';
import { money } from '../../format.ts';
import { Chip, type Denomination } from '../Chip.tsx';
import { Countdown } from '../Countdown.tsx';

/**
 * The baccarat dock (docs/baccarat-plan.md, 6.7), as at Shoveltoss. While betting: the chip to
 * place, the eraser, Undo, Repeat or ×2, Clear and Deal. Ready: waiting on the others, with Deal
 * now. While the cards are out, what you have riding; once the round is decided, how you did.
 */

export const BACCARAT_CHIPS: Denomination[] = [5, 25, 100, 500, 1000];

/** The chip you're placing, or the eraser. */
export type Placing = Denomination | 'eraser';

/** "Sam", "Sam and Lou", "Sam, Lou and Bea". */
function nameList(list: BaccaratPlayerView[]) {
  const n = list.map((p) => p.name);
  return n.length <= 2 ? n.join(' and ') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

export function BaccaratDock({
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
  view: BaccaratView;
  me: BaccaratPlayerView;
  skew: number;
  /** Your chips on the layout as you see them now. */
  bets: Bets;
  placing: Placing;
  onPlacing: (p: Placing) => void;
  /** Put down these chips in place of what's there (Repeat, ×2, Clear). */
  onBets: (next: Bets) => void;
  /** Take back the last change, or null if there's nothing to take back. */
  onUndo: (() => void) | null;
  onMove: (move: BaccaratMove) => void;
  onBuyback: () => void;
}) {
  const total = betTotal(bets);
  const room = Math.min(me.bank, LIMITS.maxRound);
  // The clock to the deal: it starts as betting opens and drains along the top of the dock. When
  // it runs out the cards come out for every chip on the layout.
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
                    , dealing in <Countdown deadline={view.deadline} skew={skew} />s
                  </>
                )}
                .
              </>
            ) : (
              'Dealing now.'
            )}
          </span>
        </p>
        <div class="dock-buttons rl-buttons">
          <button type="button" class="btn ghost" onClick={() => onMove({ kind: 'ready', ready: false })}>
            Change bets
          </button>
          {view.deadline && (
            <button type="button" class="btn primary rl-spin" onClick={() => onMove({ kind: 'now' })}>
              Deal now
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
            {BACCARAT_CHIPS.map((v) => (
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
            <button type="button" class="btn ghost" disabled={!canRepeat} onClick={() => onBets(repeat)} title={`Last round's ${money(betTotal(repeat))} again`}>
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
            Deal{total ? ` ${money(total)}` : ''}
          </button>
        </div>
      </section>
    );
  }

  const riding = betTotal(me.bets);
  if (view.phase !== 'result' || !view.outcome) {
    return (
      <section class="dock rl-dock">
        <p class="dock-note rl-dock-note">{riding ? `No more bets. You have ${money(riding)} on this round.` : "No more bets. You're in on the next round."}</p>
      </section>
    );
  }

  const o = view.outcome;
  const played = riding > 0 && me.lastNet !== null;
  return (
    <section class="dock rl-dock">
      <div class="rl-landed">
        <p class="dock-note rl-dock-note">
          <span class={`bc-bead ${o.winner}`}>{WINNER_NAMES[o.winner][0]}</span>
          {!played ? (
            o.winner === 'tie' ? 'A tie' : `${WINNER_NAMES[o.winner]} wins`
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
