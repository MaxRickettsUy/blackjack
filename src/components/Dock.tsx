import { Check, ChevronUp, Lightbulb } from 'lucide-preact';
import { SIDE_INFO, SIDE_LIMITS, sideTotal } from '../../shared/sidebets.ts';
import type { BetTarget } from './Table.tsx';
import { BUYBACK_BELOW } from '../../shared/buyback.ts';
import { useEffect, useState } from 'preact/hooks';
import { type Action, type ClientMessage, type PlayerView, type RebetSize, type BlackjackView, rebetAmount } from '../../shared/types.ts';
import { money } from '../format.ts';
import { useShowTotals } from '../settings.ts';
import { useBetSounds } from '../sound.ts';
import { advise } from '../../shared/strategy.ts';
import { Chip, DENOMINATIONS } from './Chip.tsx';
import { Countdown } from './Countdown.tsx';
import { useDismiss } from './Emoji.tsx';

const ACTIONS: { action: Action; label: string; key: string }[] = [
  { action: 'hit', label: 'Hit', key: 'h' },
  { action: 'stand', label: 'Stand', key: 's' },
  { action: 'double', label: 'Double', key: 'd' },
  { action: 'split', label: 'Split', key: 'p' },
  { action: 'surrender', label: 'Surrender', key: 'r' },
];

const HINT_KEY = 'holecard.hints';
const HINT_EVENT = 'holecard:hints';

function readHints() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

/** What the dock's chips go on: a side bet you've tapped in your seat names itself and what it pays. */
function SideHint({ target }: { target: BetTarget }) {
  return (
    <p class={`side-hint${target === 'main' ? '' : ' on'}`}>
      {target === 'main' ? (
        'Tap a side bet circle in your seat to bet on it'
      ) : (
        <>
          <strong>{SIDE_INFO[target].name}:</strong> {SIDE_INFO[target].summary}
        </>
      )}
    </p>
  );
}

/** The basic-strategy hint toggle, shared by every place that draws action buttons. */
export function useHints(): [boolean, () => void] {
  const [hints, setHints] = useState(readHints);
  useEffect(() => {
    const sync = () => setHints(readHints());
    window.addEventListener(HINT_EVENT, sync);
    return () => window.removeEventListener(HINT_EVENT, sync);
  }, []);
  const toggle = () => {
    try {
      localStorage.setItem(HINT_KEY, readHints() ? '0' : '1');
    } catch {
      /* per-viewer convenience only */
    }
    setHints((h) => !h);
    window.dispatchEvent(new Event(HINT_EVENT));
  };
  return [hints, toggle];
}

/**
 * The hints toggle, beside quick chat: bottom left of the wide table, top left of your seat on a
 * phone. Lit while hints are on; the advice itself shows in the dock on your turn.
 */
export function HintButton() {
  const [hints, toggle] = useHints();
  return (
    <div class="react-fab chat-fab hint-fab">
      <button
        type="button"
        class={`react-toggle${hints ? ' on' : ''}`}
        onClick={toggle}
        aria-pressed={hints}
        aria-label="Strategy hints"
        title={hints ? 'Hints on: the dock suggests a move on your turn' : 'Hints off'}
      >
        <Lightbulb size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

/** The play buttons for your current hand. On a phone, hit and stand sit above your cards instead. */
export function ActionButtons({
  table,
  me,
  send,
  only,
}: {
  table: BlackjackView;
  me: PlayerView;
  send: (m: ClientMessage) => void;
  only?: Action[];
}) {
  const [hints] = useHints();
  const myTurn = table.turn?.playerId === me.id ? table.turn : null;
  const hand = myTurn ? me.hands[myTurn.hand] : null;
  if (!myTurn || !hand) return null;
  const advice = hints ? advise(hand, table.dealer.cards[0], myTurn.options) : null;
  return (
    <>
      {ACTIONS.filter((a) => (only ? only.includes(a.action) : a.action !== 'surrender' || myTurn.options.surrender)).map((a) => (
        <button
          key={a.action}
          class={`btn action act-${a.action} ${a.action === 'hit' || a.action === 'stand' ? 'primary' : 'ghost'}${advice === a.action ? ' advised' : ''}`}
          disabled={!myTurn.options[a.action]}
          onClick={() => send({ t: 'action', action: a.action })}
        >
          {a.label}
          <kbd>{a.key.toUpperCase()}</kbd>
        </button>
      ))}
    </>
  );
}

function names(list: PlayerView[]) {
  const n = list.map((p) => p.name);
  if (n.length <= 2) return n.join(' and ');
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** A button label with a shorter form for phones, swapped by CSS. */
function Label({ long, short }: { long: string; short: string }) {
  return (
    <>
      <span class="lbl-long">{long}</span>
      <span class="lbl-short">{short}</span>
    </>
  );
}

/**
 * As a round ends: one button saying what you'll do next round ("In for $25", or "New bet"), and
 * a small card above it to change that: half, the same or double last round's bet, or a new bet
 * once betting opens. The keys still work without opening it: H, Space, D and Backspace.
 */
function RebetPicker({
  me,
  sameBet,
  halfBet,
  doubleBet,
  comingBet,
  send,
}: {
  me: PlayerView;
  sameBet: number;
  halfBet: number | null;
  doubleBet: number | null;
  comingBet: number | null;
  send: (m: ClientMessage) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const choose = (on: boolean, size: RebetSize = 'same') => {
    send({ t: 'rebet', on, size });
    setOpen(false);
  };
  const options: { size: RebetSize; label: string; amount: number; key: string }[] = [
    ...(halfBet !== null ? [{ size: 'half' as const, label: 'Half', amount: halfBet, key: 'H' }] : []),
    { size: 'same', label: 'Same bet', amount: sameBet, key: 'Space' },
    ...(doubleBet !== null ? [{ size: 'double' as const, label: 'Double', amount: doubleBet, key: 'D' }] : []),
  ];
  return (
    <div class="rebet" ref={ref}>
      {open && (
        <div class="rebet-pop" role="menu" aria-label="Next round's bet">
          <p class="rebet-title">Next round</p>
          {options.map((o) => {
            const on = me.rebet && me.rebetSize === o.size;
            return (
              <button key={o.size} type="button" role="menuitemradio" aria-checked={on} class={`rebet-opt${on ? ' on' : ''}`} onClick={() => choose(true, o.size)}>
                <span class="rebet-check">{on && <Check size={15} aria-hidden="true" />}</span>
                <span class="rebet-label">{o.label}</span>
                <span class="rebet-amount">{money(o.amount)}</span>
                <kbd class="rebet-key">{o.key}</kbd>
              </button>
            );
          })}
          <button type="button" role="menuitemradio" aria-checked={!me.rebet} class={`rebet-opt${me.rebet ? '' : ' on'}`} onClick={() => choose(false)}>
            <span class="rebet-check">{!me.rebet && <Check size={15} aria-hidden="true" />}</span>
            <span class="rebet-label">Pick a new bet</span>
            <kbd class="rebet-key">⌫</kbd>
          </button>
        </div>
      )}
      <button type="button" class={`btn ${me.rebet ? 'primary' : 'ghost'} rebet-toggle`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {me.rebet && comingBet !== null ? `In for ${money(comingBet)}` : 'New bet'}
        <ChevronUp size={16} aria-hidden="true" class={`rebet-chevron${open ? ' open' : ''}`} />
      </button>
    </div>
  );
}

/** Everything the current player can do right now, at the foot of the table. */
export function Dock({
  table,
  me,
  send,
  skew,
  onLeave,
  target = 'main',
}: {
  table: BlackjackView;
  me: PlayerView;
  send: (m: ClientMessage) => void;
  skew: number;
  /** Leave for the lobby, when this table's minimum is more than you have. */
  onLeave: () => void;
  /** The circle in your seat the chips go to: the main bet or a side bet (TableProps.betTarget). */
  target?: BetTarget;
}) {
  const [hints] = useHints();
  const [showTotals] = useShowTotals();
  useBetSounds(table, me);

  const { rules } = table;
  const myTurn = table.turn?.playerId === me.id ? table.turn : null;
  const hand = myTurn ? me.hands[myTurn.hand] : null;
  const advice = hand && myTurn ? advise(hand, table.dealer.cards[0], myTurn.options) : null;
  const inRound = me.hands.length > 0;
  const betting = table.phase === 'betting';
  const broke = betting && me.bankroll < rules.minBet && me.bet === 0;
  const maxAffordable = Math.min(rules.maxBet, me.bankroll);

  // "Same bet": the opening bet of the last round you played, if you can still cover it.
  const sameBet =
    me.lastBet !== null && me.lastBet >= rules.minBet && me.lastBet <= maxAffordable ? me.lastBet : null;
  const settling = table.phase === 'settling';
  // Between rounds you can also go again at half or double last round's bet, when that's a bet you
  // can make (half rounds down to the $5 below and must meet the minimum).
  const resized = (size: RebetSize) => {
    if (me.lastBet === null) return null;
    const bet = rebetAmount(me.lastBet, size);
    return bet >= rules.minBet && bet <= maxAffordable && bet !== me.lastBet ? bet : null;
  };
  const halfBet = resized('half');
  const doubleBet = resized('double');
  const comingBet = me.rebet && sameBet !== null ? (me.rebetSize === 'same' ? sameBet : (resized(me.rebetSize) ?? sameBet)) : null;
  // On the betting screen, "Same bet" only puts last round's bet back; Deal me in still deals.
  const betSame = () => {
    if (!betting || me.ready || sameBet === null || me.bet === sameBet) return;
    send({ t: 'bet', amount: sameBet });
  };

  // A side bet's stake, and the most it can go to: its limit, or what's left beside the rest.
  const sideNow = target === 'main' ? 0 : (me.sides[target] ?? 0);
  const sideRoom = target === 'main' ? 0 : Math.min(SIDE_LIMITS.max, me.bankroll - me.bet - (sideTotal(me.sides) - sideNow));
  const setSide = (amount: number) => target !== 'main' && send({ t: 'side', bet: target, amount });
  // Chips go to the circle you've chosen in your seat: the main bet unless it's a side bet's.
  const addChip = (v: number) => {
    if (!betting || me.ready) return;
    if (target === 'main') send({ t: 'bet', amount: Math.min(me.bet + v, maxAffordable - sideTotal(me.sides)) });
    else {
      // Up to the side bet's limit, or what your bankroll leaves; never under its $5 minimum.
      const next = Math.min(sideNow + v, sideRoom);
      if (next >= SIDE_LIMITS.min && next > sideNow) setSide(next);
    }
  };
  const clearTarget = () => (target === 'main' ? send({ t: 'bet', amount: 0 }) : setSide(0));

  // Keyboard: H S D P R to play, 1-5 for chips, Enter to deal, Backspace to clear,
  // Space: while a round ends, go again at the same bet; while betting, put last round's bet back
  // (without dealing); once dealt in, skip the countdown.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if (myTurn) {
        const a = ACTIONS.find((x) => x.key === k);
        if (a && myTurn.options[a.action]) {
          e.preventDefault();
          send({ t: 'action', action: a.action });
        }
        return;
      }
      if (betting && !me.ready) {
        const i = Number(k) - 1;
        if (i >= 0 && i < DENOMINATIONS.length) addChip(DENOMINATIONS[i]);
        else if (k === 'backspace') clearTarget();
        else if (k === 'enter' && me.bet >= rules.minBet && !target.closest('button')) send({ t: 'ready', ready: true });
        else if (k === ' ' && sameBet !== null && !target.closest('button')) {
          e.preventDefault();
          betSame();
        }
      } else if (settling && sameBet !== null && !target.closest('button')) {
        if (k === ' ') {
          e.preventDefault();
          send({ t: 'rebet', on: true });
        } else if (k === 'd' && doubleBet !== null) send({ t: 'rebet', on: true, size: 'double' });
        else if (k === 'h' && halfBet !== null) send({ t: 'rebet', on: true, size: 'half' });
        else if (k === 'backspace') send({ t: 'rebet', on: false });
      } else if (betting && me.ready && table.deadline && k === ' ' && !target.closest('button')) {
        e.preventDefault();
        send({ t: 'deal' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let body: preact.ComponentChildren;

  if (broke && me.stackLimit !== null && me.bank >= rules.minBet) {
    // Your table stack is spent, but your bankroll can refill it.
    body = (
      <div class="dock-row">
        <p class="dock-note">Your table stack is below the {money(rules.minBet)} minimum.</p>
        <button class="btn primary" onClick={() => send({ t: 'reload' })}>
          Reload {money(Math.min(me.stackLimit, me.bank))} from your bankroll
        </button>
      </div>
    );
  } else if (broke && me.bank >= BUYBACK_BELOW) {
    // Short of this table's minimum, but not out: find a cheaper table rather than a buyback.
    body = (
      <div class="dock-row">
        <p class="dock-note">
          Your {money(me.bank)} bankroll is below this table's {money(rules.minBet)} minimum.
        </p>
        <button class="btn primary" onClick={onLeave}>
          Find a cheaper table
        </button>
      </div>
    );
  } else if (broke) {
    body = (
      <div class="dock-row">
        <p class="dock-note">Your bankroll is below {money(BUYBACK_BELOW)}.</p>
        <button class="btn primary" onClick={() => send({ t: 'buyback' })}>
          Play for a buyback and win up to $1,000
        </button>
      </div>
    );
  } else if (betting && !me.ready) {
    body = (
      <div class="dock-row betting">
        {/* What the chips go on. (The wide table shows this over your seat instead, and hides it here.) */}
        <SideHint target={target} />
        <div class="chip-rail" role="group" aria-label={target === 'main' ? 'Add chips to your bet' : `Add chips to ${SIDE_INFO[target].name}`}>
          {DENOMINATIONS.map((v, i) => (
            <button
              key={v}
              class="chip-btn"
              disabled={target === 'main' ? me.bet + v > maxAffordable && me.bet >= maxAffordable : sideNow >= sideRoom || sideRoom < SIDE_LIMITS.min}
              onClick={() => addChip(v)}
              aria-label={`Add ${money(v)}`}
              title={`Add ${money(v)} (${i + 1})`}
            >
              <Chip value={v} />
            </button>
          ))}
        </div>
        <div class="bet-readout">
          <span class="bet-label">{target === 'main' ? 'Your bet' : SIDE_INFO[target].name}</span>
          <span class="bet-value">{money(target === 'main' ? me.bet : sideNow)}</span>
        </div>
        {/* Phones get the short labels so all four fit on one row. */}
        <div class="dock-buttons bet-buttons">
          <button class="btn ghost" disabled={target === 'main' ? !me.bet : !sideNow} onClick={clearTarget}>
            Clear
          </button>
          <button
            class="btn ghost"
            disabled={target === 'main' ? !me.bet || me.bet * 2 + sideTotal(me.sides) > maxAffordable : !sideNow || sideNow * 2 > sideRoom}
            onClick={() => (target === 'main' ? send({ t: 'bet', amount: me.bet * 2 }) : setSide(sideNow * 2))}
            aria-label={target === 'main' ? 'Double bet' : `Double ${SIDE_INFO[target].name}`}
          >
            <Label long="Double bet" short="×2" />
          </button>
          {sameBet !== null && me.bet !== sameBet && (
            <button class="btn ghost" onClick={betSame} title={`Bet ${money(sameBet)} again (Space)`}>
              <Label long={`Same bet ${money(sameBet)}`} short={`Same ${money(sameBet)}`} />
            </button>
          )}
          {/* Short of the minimum, this bets the minimum and deals you in, in one tap. */}
          <button
            class="btn primary"
            disabled={me.bet < rules.minBet && maxAffordable < rules.minBet}
            onClick={() => {
              if (me.bet < rules.minBet) send({ t: 'bet', amount: rules.minBet });
              send({ t: 'ready', ready: true });
            }}
          >
            {me.bet < rules.minBet ? (
              <Label long={`Bet ${money(rules.minBet)} and deal me in`} short={`Min ${money(rules.minBet)}`} />
            ) : (
              'Deal me in'
            )}
          </button>
        </div>
      </div>
    );
  } else if (betting && me.ready) {
    const waiting = table.players.filter((p) => p.connected && !p.ready && !p.npc);
    body = (
      <div class="dock-row">
        <p class="dock-note">
          You're in for {money(me.bet)}.{' '}
          {waiting.length ? (
            <>
              Waiting on {names(waiting)}
              {table.deadline && (
                <>
                  , dealing in <Countdown deadline={table.deadline} skew={skew} />s
                </>
              )}
              .
            </>
          ) : (
            'Dealing now.'
          )}
        </p>
        <div class="dock-buttons">
          <button class="btn ghost" onClick={() => send({ t: 'ready', ready: false })}>
            Change bet
          </button>
          {waiting.length > 0 && table.deadline && (
            <button class="btn primary" onClick={() => send({ t: 'deal' })} title="Deal now (Space)">
              Deal now <kbd>Space</kbd>
            </button>
          )}
        </div>
      </div>
    );
  } else if (table.phase === 'insurance' && inRound && !me.insuranceDecided) {
    const cost = me.hands[0].bet / 2;
    const bj = me.hands[0].status === 'blackjack';
    body = (
      <div class="dock-row">
        <p class="dock-note">
          The dealer shows an ace. {bj ? 'You have blackjack, so insurance locks in even money. ' : ''}
          Insurance costs {money(cost)} and pays 2 to 1 if the dealer has blackjack.
        </p>
        <div class="dock-buttons">
          <button class="btn ghost" onClick={() => send({ t: 'insurance', take: false })}>
            No insurance
          </button>
          <button class="btn primary" disabled={me.bankroll < cost} onClick={() => send({ t: 'insurance', take: true })}>
            Take insurance
          </button>
        </div>
      </div>
    );
  } else if (myTurn && hand) {
    body = (
      <div class="dock-row playing">
        <div class="turn-info">
          <span class="turn-title">
            {me.hands.length > 1 ? `Hand ${myTurn.hand + 1} of ${me.hands.length}` : 'Your move'}
            {showTotals && (
              <span class="turn-total">
                {hand.soft && hand.total < 21 ? `soft ${hand.total}` : hand.total} against {table.dealer.total}
              </span>
            )}
          </span>
          {hints && advice && <span class="hint">Basic strategy says {advice}.</span>}
        </div>
        <div class="dock-buttons actions">
          <ActionButtons table={table} me={me} send={send} />
        </div>
      </div>
    );
  } else {
    let note: preact.ComponentChildren;
    const turnPlayer = table.players.find((p) => p.id === table.turn?.playerId);
    switch (table.phase) {
      case 'dealing':
        note = inRound ? 'Cards are coming out.' : "You're sitting this round out. Place a bet when it ends.";
        break;
      case 'insurance':
        note = 'Waiting for the others to decide on insurance.';
        break;
      case 'playing':
        note = turnPlayer ? `${turnPlayer.name} is playing.` : 'The dealer is checking for blackjack.';
        if (!inRound) note = <>{note} You're sitting this round out.</>;
        break;
      case 'dealer':
        note = "The dealer's turn.";
        break;
      case 'settling':
        note =
          me.lastNet === null ? (
            'Round over.'
          ) : me.lastNet > 0 ? (
            <>
              You won <strong class="up">{money(me.lastNet)}</strong>.
            </>
          ) : me.lastNet < 0 ? (
            <>
              You lost <strong class="down">{money(-me.lastNet)}</strong>.
            </>
          ) : (
            'You pushed.'
          );
        // The result, with the countdown under it.
        note = (
          <>
            <span class="dock-result">{note}</span>
            <span class="dock-sub">
              Next round in <Countdown deadline={table.deadline} skew={skew} />s
            </span>
          </>
        );
        break;
      default:
        note = '';
    }
    body = (
      <div class={`dock-row${settling ? ' settling' : ''}`}>
        <p class={`dock-note${settling ? ' stacked' : ''}`}>{note}</p>
        {settling && sameBet !== null && (
          <RebetPicker me={me} sameBet={sameBet} halfBet={halfBet} doubleBet={doubleBet} comingBet={comingBet} send={send} />
        )}
      </div>
    );
  }

  return (
    <section class="dock" aria-label="Your controls">
      {body}
    </section>
  );
}
