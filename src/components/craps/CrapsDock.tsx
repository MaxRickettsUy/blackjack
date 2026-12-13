import { Eraser, Undo2 } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { BUYBACK_BELOW } from '../../../shared/buyback.ts';
import { type Bets, type CrapsMove, type CrapsPlayerView, type CrapsView, betTotal, canTakeDown, maxOddsChanges } from '../../../shared/craps.ts';
import { money } from '../../format.ts';
import { Chip, type Denomination } from '../Chip.tsx';
import { Countdown } from '../Countdown.tsx';

/**
 * The craps dock (docs/craps-plan.md, 5.3 and 5.7). While betting: the chip to place, the
 * eraser, Undo, Max odds and Clear, and the one thing to press, which depends on who has the dice:
 * Roll if it's you (it wakes after a moment, so everyone can bet), Ready if an NPC is shooting
 * (they throw once every person is), or nothing but a note if a friend is. While the dice are out,
 * what you have on the felt; once they land, how the throw went for you.
 */

export const CRAPS_CHIPS: Denomination[] = [1, 5, 25, 100, 500];

/** The chip you're placing, or the eraser. */
export type Placing = Denomination | 'eraser';

/** The server's clock, ticking while `until` is still ahead of it. */
function useServerNow(skew: number, until: number | null) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    setNow(Date.now() + skew);
    if (until === null || until <= Date.now() + skew) return;
    const t = setInterval(() => setNow(Date.now() + skew), 200);
    return () => clearInterval(t);
  }, [until, skew]);
  return now;
}

export function CrapsDock({
  view,
  me,
  skew,
  bets,
  placing,
  onPlacing,
  onChange,
  onUndo,
  onMove,
  onBuyback,
}: {
  view: CrapsView;
  me: CrapsPlayerView;
  skew: number;
  /** Your chips on the felt as you see them now. */
  bets: Bets;
  placing: Placing;
  onPlacing: (p: Placing) => void;
  /** Set some bets to new amounts (0 takes one down): Max odds, Clear. */
  onChange: (changes: Bets) => void;
  onUndo: (() => void) | null;
  onMove: (move: CrapsMove) => void;
  onBuyback: () => void;
}) {
  const total = betTotal(bets);
  const now = useServerNow(skew, view.rollFrom);
  const shooter = view.players.find((p) => p.id === view.shooter);
  const mineToShoot = shooter?.id === me.id;

  if (view.phase === 'throwing') {
    return (
      <section class="dock cp-dock">
        <p class="dock-note rl-dock-note">{total ? `Dice are out · ${money(total)} on the felt` : 'Dice are out'}</p>
      </section>
    );
  }

  const comingOut = view.point === null;
  const lineBet = (bets.pass ?? 0) > 0 || (bets.dont ?? 0) > 0;
  const odds = maxOddsChanges(bets, view.point);
  const canClear = Object.keys(bets).some((id) => canTakeDown(id, view.point));
  const broke = me.bank < BUYBACK_BELOW && total === 0;
  const wakes = view.rollFrom !== null && now < view.rollFrom ? Math.ceil((view.rollFrom - now) / 1000) : 0;

  let main: preact.ComponentChildren;
  if (mineToShoot || (!shooter && me.shoots)) {
    const needLine = comingOut && !lineBet;
    main = (
      <button
        type="button"
        class="btn primary cp-roll"
        disabled={needLine || wakes > 0}
        onClick={() => onMove({ kind: 'roll' })}
        title={needLine ? "Bet the Pass Line or Don't Pass to shoot" : undefined}
      >
        {needLine ? 'Bet the line' : wakes > 0 ? `Roll in ${wakes}` : 'Roll'}
      </button>
    );
  } else if (shooter?.npc) {
    main = (
      <button type="button" class={`btn ${me.ready ? 'ghost' : 'primary'} cp-roll`} onClick={() => onMove({ kind: 'ready', ready: !me.ready })}>
        {me.ready ? 'Waiting for the throw' : 'Ready'}
      </button>
    );
  } else {
    main = <span class="cp-waiting">{shooter ? `${shooter.name} is shooting` : 'Nobody has the dice'}</span>;
  }

  return (
    <section class="dock cp-dock">
      {view.deadline && view.phase === 'betting' && <Countdown deadline={view.deadline} skew={skew} bar />}
      {view.phase === 'result' && (
        <p class="dock-note cp-result">
          {me.lastNet === null || me.lastNet === 0 ? (
            view.call
          ) : me.lastNet > 0 ? (
            <>
              You won <strong class="up">{money(me.lastNet)}</strong>
            </>
          ) : (
            <>
              You lost <strong class="down">{money(-me.lastNet)}</strong>
            </>
          )}
          {total > 0 && <span class="cp-felt-total"> · {money(total)} on the felt</span>}
        </p>
      )}
      {broke ? (
        <div class="dock-row">
          <p class="dock-note">Your bankroll is below {money(BUYBACK_BELOW)}.</p>
          <button type="button" class="btn primary" onClick={onBuyback}>
            Play for a buyback · win up to $1,000
          </button>
        </div>
      ) : (
        <div class="rl-rack" role="radiogroup" aria-label="Chip to place">
          {CRAPS_CHIPS.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={placing === v}
              class={`chip-btn rl-pick${placing === v ? ' on' : ''}`}
              disabled={v > me.bank && placing !== v}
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
            aria-label="Take bets down"
            title="Take bets down"
          >
            <Eraser size={20} aria-hidden="true" />
          </button>
        </div>
      )}
      <div class="dock-buttons rl-buttons">
        <button type="button" class="btn ghost rl-icon" disabled={!onUndo} onClick={() => onUndo?.()} aria-label="Undo" title="Undo">
          <Undo2 size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          class="btn ghost"
          disabled={!Object.keys(odds).length || betTotal(odds) - betTotal(Object.fromEntries(Object.keys(odds).map((id) => [id, bets[id] ?? 0]))) > me.bank}
          onClick={() => onChange(odds)}
          title="Full odds behind every bet that can take them"
        >
          Max odds
        </button>
        <button
          type="button"
          class="btn ghost"
          disabled={!canClear}
          onClick={() => onChange(Object.fromEntries(Object.keys(bets).filter((id) => canTakeDown(id, view.point)).map((id) => [id, 0])))}
          title="Take down everything that can come down"
        >
          Clear
        </button>
        {main}
      </div>
    </section>
  );
}
