import { useEffect, useMemo, useState } from 'preact/hooks';
import { BUYBACK_BELOW, BUYBACK_MAX } from '../../../shared/buyback.ts';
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
 * The bet or raise amount, shared by the dock's slider and quick sizes and the raise button
 * (in the dock, or beside your cards on a phone). It starts at the minimum each time it becomes
 * your turn.
 */
export function useRaiseTo(view: HoldemView, me: string | null): [number, (to: number) => void] {
  const turn = view.turn?.playerId === me ? view.turn : null;
  const [to, setTo] = useState(turn?.minTo ?? 0);
  useEffect(() => setTo(turn?.minTo ?? 0), [turn?.minTo, view.hand, view.street]);
  return [to, setTo];
}

/** The hints' advice for your turn (the same toggle as blackjack's), or null. */
export function usePokerAdvice(view: HoldemView, me: string): Advice | null {
  const [hints] = useHints();
  const turn = view.turn?.playerId === me ? view.turn : null;
  return useMemo(() => {
    if (!hints || !turn) return null;
    const seen = seenFrom(view, me);
    return seen ? advise(seen) : null;
  }, [hints, view.hand, view.street, turn?.toCall, turn?.minTo, view.board.length]);
}

/**
 * Your turn's two main moves: check or call (all in when a call takes everything), and bet or
 * raise to `to` (all in at the most). `only` picks one, for the phone's seat, which puts them
 * either side of your bet.
 */
export function TurnButtons({
  view,
  me,
  to,
  onAct,
  advice,
  only,
}: {
  view: HoldemView;
  me: string;
  to: number;
  onAct: (c: PokerChoice) => void;
  advice: Advice | null;
  only?: 'call' | 'raise';
}) {
  const p = view.players.find((x) => x.id === me);
  const turn = view.turn?.playerId === me ? view.turn : null;
  if (!p || !turn) return null;
  const max = turn.maxTo;
  const canRaise = turn.minTo !== null && turn.minTo <= max;
  const facingBet = turn.toCall > 0;
  const callAll = turn.toCall >= p.stack;
  const advised = (kinds: PokerAction['kind'][]) => (advice && kinds.includes(advice.move) ? ' advised' : '');
  return (
    <>
      {only !== 'raise' && (
        <button
          type="button"
          class={`btn primary pk-call${advised(facingBet ? ['call', 'allin'] : ['check'])}`}
          onClick={() => onAct({ kind: facingBet ? (callAll ? 'allin' : 'call') : 'check' })}
        >
          {facingBet ? (callAll ? `All in ${money(p.stack)}` : `Call ${money(turn.toCall)}`) : 'Check'}
        </button>
      )}
      {only !== 'call' && canRaise && (
        <button
          type="button"
          class={`btn primary pk-raise${advised(['bet', 'raise'])}`}
          onClick={() => onAct({ kind: to >= max ? 'allin' : facingBet ? 'raise' : 'bet', to })}
        >
          {to >= max ? `All in ${money(max)}` : facingBet ? `Raise to ${money(to)}` : `Bet ${money(to)}`}
        </button>
      )}
    </>
  );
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
  raise,
  onSeat,
  onBuyback,
  onLeave,
}: {
  view: HoldemView;
  me: string;
  skew: number;
  onAct: (c: PokerChoice) => void;
  /** The bet or raise amount (useRaiseTo), shared with the raise button beside your cards on a phone. */
  raise: [number, (to: number) => void];
  /** Top up or sit out and back (the preview leaves it out). */
  onSeat?: (d: 'top-up' | 'sit-out' | 'sit-in') => void;
  /** Play a buyback mini game, once everything you have is under $10. */
  onBuyback?: () => void;
  /** Leave for the poker room, to find a table you can afford. */
  onLeave?: () => void;
}) {
  const p = view.players.find((x) => x.id === me);
  const turn = view.turn?.playerId === me ? view.turn : null;
  const pot = potTotal(view);

  const [to, setTo] = raise;

  // Hints (the same toggle as blackjack's): worked out once per decision, from what you can see.
  const [hints, toggleHints] = useHints();
  const advice = usePokerAdvice(view, me);
  const advised = (kinds: PokerAction['kind'][]) => (advice && kinds.includes(advice.move) ? ' advised' : '');
  const sizeLabel = { half: '½ pot', 'three-quarters': '¾ pot', pot: 'Pot' } as const;

  if (!p) return null;

  // Sitting out, or out of chips: say so, and offer the way back.
  const chips = p.stack + p.bet;
  const dealtIn = p.cards.length > 0 && view.street !== 'waiting';
  if (onSeat && p.sittingOut && !dealtIn) {
    const broke = chips < view.blinds.big;
    // Everything you have, at every table; what a top-up can bring here.
    const bank = p.bank ?? 0;
    let note: string;
    let button: preact.ComponentChildren;
    if (!broke) {
      note = "You're sitting out: hands are dealt around you.";
      button = (
        <button type="button" class="btn primary" onClick={() => onSeat('sit-in')}>
          Deal me back in
        </button>
      );
    } else if (onBuyback && bank < BUYBACK_BELOW) {
      // Out of chips and nearly out of money: a buyback game, as at blackjack. Its winnings come
      // straight to the table as chips.
      note = `You're out of chips, and your bankroll is below ${money(BUYBACK_BELOW)}.`;
      button = (
        <button type="button" class="btn primary" onClick={onBuyback}>
          Play for a buyback · win up to {money(BUYBACK_MAX)}
        </button>
      );
    } else if (onLeave && bank < view.blinds.big) {
      // Not broke enough for a buyback, but short of this table's big blind: somewhere cheaper.
      note = `Your ${money(bank)} is less than this table's ${money(view.blinds.big)} big blind.`;
      button = (
        <button type="button" class="btn primary" onClick={onLeave}>
          Find a cheaper table
        </button>
      );
    } else {
      note = "You're out of chips.";
      button = (
        <button type="button" class="btn primary" onClick={() => onSeat('top-up')}>
          Top up to {money(Math.min(view.buyIn.max, bank))}
        </button>
      );
    }
    return (
      <section class="dock pk-dock">
        <div class="dock-row">
          <p class="dock-note">{note}</p>
          {button}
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
          {/* On a phone these two sit beside your cards instead (HoldemTable's MySeat), and the dock hides them. */}
          <TurnButtons view={view} me={me} to={to} onAct={onAct} advice={advice} />
        </div>
      </div>
      <Countdown deadline={view.deadline} skew={skew} bar />
    </section>
  );
}
