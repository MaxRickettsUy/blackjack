import { useEffect, useMemo, useState } from 'preact/hooks';
import { type HoldemView, type PokerAction, potTotal } from '../../../shared/holdem.ts';
import { type Advice, type Seen, advise } from '../../../shared/pokerOdds.ts';
import type { Card } from '../../../shared/types.ts';
import { money } from '../../format.ts';
import { Countdown } from '../Countdown.tsx';
import { useHints } from '../Dock.tsx';

/**
 * What you see on your turn, as the hints read it: your own cards and the table, nothing hidden.
 * Position counts the players dealt in from the button: 0 acts first after the flop, 1 is the button.
 */
function seenFrom(view: HoldemView, me: string): Seen | null {
  const p = view.players.find((x) => x.id === me);
  const turn = view.turn;
  if (!p || !turn || turn.playerId !== me || p.cards.some((c) => 'hidden' in c)) return null;
  const dealt = view.players.filter((x) => x.cards.length > 0 || x.folded).sort((a, b) => a.seat - b.seat);
  const n = dealt.length;
  const i = dealt.findIndex((x) => x.id === me);
  const b = dealt.findIndex((x) => x.seat === view.button);
  return {
    street: view.street,
    hole: p.cards as Card[],
    board: view.board,
    toCall: turn.toCall,
    minTo: turn.minTo,
    maxTo: turn.maxTo,
    currentBet: Math.max(0, ...view.players.map((x) => x.bet)),
    pot: potTotal(view),
    bigBlind: view.blinds.big,
    stack: p.stack,
    opponents: view.players.filter((x) => x.id !== me && !x.folded && x.cards.length > 0).length,
    position: b < 0 || n < 2 ? 0.5 : ((((i - b + n) % n) || n) - 1) / (n - 1),
  };
}

/**
 * Your controls at a Hold'em table, in the dock under it: fold, check or call, and bet or raise
 * with a slider and quick sizes. Off your turn, a line on what's happening.
 */

/** What the dock asks for: a move, as sent to the server. */
export type PokerChoice = PokerAction;

export function HoldemDock({
  view,
  me,
  skew,
  onAct,
  onSeat,
}: {
  view: HoldemView;
  me: string;
  skew: number;
  onAct: (c: PokerChoice) => void;
  /** Top up or sit out and back (the preview leaves it out). */
  onSeat?: (d: 'top-up' | 'sit-out' | 'sit-in') => void;
}) {
  const p = view.players.find((x) => x.id === me);
  const turn = view.turn?.playerId === me ? view.turn : null;
  const pot = potTotal(view);

  // The raise amount: starts at the minimum each time it becomes your turn.
  const [to, setTo] = useState(turn?.minTo ?? 0);
  useEffect(() => setTo(turn?.minTo ?? 0), [turn?.minTo, view.hand, view.street]);

  // Hints (the same toggle as blackjack's): worked out once per decision, from what you can see.
  const [hints, toggleHints] = useHints();
  const advice: Advice | null = useMemo(() => {
    if (!hints || !turn) return null;
    const seen = seenFrom(view, me);
    return seen ? advise(seen) : null;
  }, [hints, view.hand, view.street, turn?.toCall, turn?.minTo, view.board.length]);
  const advised = (kinds: PokerAction['kind'][]) => (advice && kinds.includes(advice.move) ? ' advised' : '');
  const sizeLabel = { half: '½ pot', 'three-quarters': '¾ pot', pot: 'Pot' } as const;

  if (!p) return null;

  // Sitting out, or out of chips: say so, and offer the way back.
  const chips = p.stack + p.bet;
  const dealtIn = p.cards.length > 0 && view.street !== 'waiting';
  if (onSeat && p.sittingOut && !dealtIn) {
    const broke = chips < view.blinds.big;
    return (
      <section class="dock pk-dock">
        <div class="dock-row">
          <p class="dock-note">{broke ? "You're out of chips." : "You're sitting out: hands are dealt around you."}</p>
          <button type="button" class="btn primary" onClick={() => onSeat(broke ? 'top-up' : 'sit-in')}>
            {broke ? `Top up to ${money(view.buyIn.max)}` : 'Deal me back in'}
          </button>
        </div>
      </section>
    );
  }

  if (!turn) {
    let note: preact.ComponentChildren;
    const waitingOn = view.players.find((x) => x.id === view.turn?.playerId);
    if (view.street === 'waiting')
      note = (
        <>
          Next hand in <Countdown deadline={view.deadline} skew={skew} />. Blinds {money(view.blinds.small)}/{money(view.blinds.big)}.
        </>
      );
    else if (view.street === 'showdown')
      note = p.won ? (
        <>
          You win <strong class="up">{money(p.won)}</strong>
          {p.best ? ` with ${p.best.name.toLowerCase()}` : ''}.
        </>
      ) : (
        'Showdown.'
      );
    else if (p.folded) note = 'You folded. Next hand soon.';
    else if (waitingOn)
      note = (
        <>
          Waiting for {waitingOn.name} <Countdown deadline={view.deadline} skew={skew} />
        </>
      );
    else note = 'Dealing…';
    return (
      <section class="dock pk-dock">
        <div class="dock-row">
          <p class="dock-note">{note}</p>
        </div>
      </section>
    );
  }

  const max = turn.maxTo;
  const canRaise = turn.minTo !== null && turn.minTo <= max;
  const facingBet = turn.toCall > 0;
  // Quick sizes, as a raise "to" amount: a fraction of the pot after calling, on top of the call.
  const after = pot + turn.toCall;
  const sized = (f: number) => Math.min(max, Math.max(turn.minTo ?? 0, Math.round(p.bet + turn.toCall + after * f)));
  const presets: [string, number][] = canRaise
    ? [
        ['Min', turn.minTo!],
        ['½ pot', sized(0.5)],
        ['¾ pot', sized(0.75)],
        ['Pot', sized(1)],
        ['All in', max],
      ]
    : [];
  const callAll = turn.toCall >= p.stack;

  return (
    <section class="dock pk-dock">
      <div class="dock-row pk-turn">
        <span class="hint-line pk-hint">
          <button type="button" class={`hint-toggle${hints ? ' on' : ''}`} onClick={toggleHints} aria-pressed={hints}>
            Hints {hints ? 'on' : 'off'}
          </button>
          {advice && <span class="hint">{advice.why}</span>}
        </span>
        {canRaise && (
          <div class="pk-sizing">
            <div class="pk-presets">
              {presets.map(([label, v]) => (
                <button
                  key={label}
                  type="button"
                  class={`btn ghost small${to === v ? ' on' : ''}${advice?.size && sizeLabel[advice.size] === label ? ' advised' : ''}`}
                  onClick={() => setTo(v)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div class="pk-slider">
              <input
                type="range"
                min={turn.minTo!}
                max={max}
                step={view.blinds.small}
                value={to}
                onInput={(e) => setTo(Number((e.target as HTMLInputElement).value))}
                aria-label={facingBet ? 'Raise to' : 'Bet'}
              />
              <span class="pk-to">{money(to)}</span>
            </div>
          </div>
        )}
        <div class="dock-buttons pk-actions">
          <button type="button" class={`btn ghost${advised(['fold'])}`} onClick={() => onAct({ kind: 'fold' })}>
            Fold
          </button>
          <button
            type="button"
            class={`btn primary${advised(facingBet ? ['call', 'allin'] : ['check'])}`}
            onClick={() => onAct({ kind: facingBet ? (callAll ? 'allin' : 'call') : 'check' })}
          >
            {facingBet ? (callAll ? `All in ${money(p.stack)}` : `Call ${money(turn.toCall)}`) : 'Check'}
          </button>
          {canRaise && (
            <button
              type="button"
              class={`btn primary${advised(['bet', 'raise'])}`}
              onClick={() => onAct({ kind: to >= max ? 'allin' : facingBet ? 'raise' : 'bet', to })}
            >
              {to >= max ? `All in ${money(max)}` : facingBet ? `Raise to ${money(to)}` : `Bet ${money(to)}`}
            </button>
          )}
        </div>
      </div>
      <Countdown deadline={view.deadline} skew={skew} bar />
    </section>
  );
}
