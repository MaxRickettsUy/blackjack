import { Eraser, Repeat2, Undo2 } from 'lucide-preact';
import { BUYBACK_BELOW } from '../../../shared/buyback.ts';
import { type Bets, type RouletteMove, type RoulettePlayerView, type RouletteView, betTotal, colourOf, scaleBets } from '../../../shared/roulette.ts';
import { money } from '../../format.ts';
import { Chip, type Denomination } from '../Chip.tsx';
import { Countdown } from '../Countdown.tsx';
import { colourName } from './RouletteTable.tsx';

/**
 * The roulette dock (docs/casino-plan.md, 4.3 and 4.7). While betting: the chip to place, the
 * eraser, Undo, Repeat or ×2, Clear and Spin. Ready: waiting on the others, with Spin now. While
 * the ball rolls, what you have riding; once it lands, how you did. Betting the same again is
 * Repeat, once betting reopens.
 */

export const ROULETTE_CHIPS: Denomination[] = [1, 5, 25, 100, 500];

/** "Sam", "Sam and Lou", "Sam, Lou and Bea". */
function nameList(list: RoulettePlayerView[]) {
  const n = list.map((p) => p.name);
  return n.length <= 2 ? n.join(' and ') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** The chip you're placing, or the eraser. */
export type Placing = Denomination | 'eraser';

export function RouletteDock({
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
  view: RouletteView;
  me: RoulettePlayerView;
  skew: number;
  /** Your chips on the layout as you see them now. */
  bets: Bets;
  placing: Placing;
  onPlacing: (p: Placing) => void;
  /** Put down these chips in place of what's there (Repeat, ×2, Clear). */
  onBets: (next: Bets) => void;
  /** Take back the last change, or null if there's nothing to take back. */
  onUndo: (() => void) | null;
  onMove: (move: RouletteMove) => void;
  onBuyback: () => void;
}) {
  const total = betTotal(bets);
  const room = Math.min(me.bank, view.limits.maxSpin);
  // Someone has pressed Spin and the wheel goes when the countdown runs out: everyone sees it
  // draining along the top of the dock, whether they've pressed Spin or are still betting.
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
                    , spins in <Countdown deadline={view.deadline} skew={skew} />s
                  </>
                )}
                .
              </>
            ) : (
              'Spinning now.'
            )}
          </span>
        </p>
        <div class="dock-buttons rl-buttons">
          <button type="button" class="btn ghost" onClick={() => onMove({ kind: 'ready', ready: false })}>
            Change bets
          </button>
          {view.deadline && (
            <button type="button" class="btn primary rl-spin" onClick={() => onMove({ kind: 'now' })}>
              Spin now
            </button>
          )}
        </div>
      </section>
    );
  }

  if (view.phase === 'betting') {
    const broke = me.bank < BUYBACK_BELOW && total === 0;
    const repeat = me.lastBets && betTotal(me.lastBets) > 0 && total === 0 ? me.lastBets : null;
    const canRepeat = !!repeat && betTotal(repeat) <= room;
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
            {ROULETTE_CHIPS.map((v) => (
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
            <button type="button" class="btn ghost" disabled={!canRepeat} onClick={() => onBets(repeat)} title={`Last spin's ${money(betTotal(repeat))} again`}>
              <Repeat2 size={16} aria-hidden="true" /> Repeat
            </button>
          ) : (
            <button type="button" class="btn ghost" disabled={!total || total * 2 > room} onClick={() => onBets(scaleBets(bets, 2))} aria-label="Double your bets">
              ×2
            </button>
          )}
          <button type="button" class="btn ghost" disabled={!total} onClick={() => onBets({})}>
            Clear
          </button>
          <button type="button" class="btn primary rl-spin" disabled={!total} onClick={() => onMove({ kind: 'ready', ready: true })}>
            Spin{total ? ` ${money(total)}` : ''}
            {/* The wheel is going without you unless you're in by then. */}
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
  if (view.phase === 'spinning') {
    return (
      <section class="dock rl-dock">
        <p class="dock-note rl-dock-note">{riding ? `No more bets. You have ${money(riding)} on the wheel.` : "No more bets. You're in on the next spin."}</p>
      </section>
    );
  }

  // Landed.
  const n = view.result!;
  const played = riding > 0 && me.lastNet !== null;
  return (
    <section class="dock rl-dock">
      <div class="rl-landed">
        <p class="dock-note rl-dock-note">
          <span class={`rl-dot ${colourOf(n)}`}>{n}</span>
          {!played ? (
            colourName(n)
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
