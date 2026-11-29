import { useEffect, useState } from 'preact/hooks';
import type { Action, ClientMessage, PlayerView, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { advise } from '../strategy.ts';
import { Chip, DENOMINATIONS } from './Chip.tsx';
import { Countdown } from './Countdown.tsx';

const ACTIONS: { action: Action; label: string; key: string }[] = [
  { action: 'hit', label: 'Hit', key: 'h' },
  { action: 'stand', label: 'Stand', key: 's' },
  { action: 'double', label: 'Double', key: 'd' },
  { action: 'split', label: 'Split', key: 'p' },
  { action: 'surrender', label: 'Surrender', key: 'r' },
];

const HINT_KEY = 'holecard.hints';

function names(list: PlayerView[]) {
  const n = list.map((p) => p.name);
  if (n.length <= 2) return n.join(' and ');
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** Everything the current player can do right now, at the foot of the table. */
export function Dock({ table, me, send, skew }: { table: TableView; me: PlayerView; send: (m: ClientMessage) => void; skew: number }) {
  const [hints, setHints] = useState(() => {
    try {
      return localStorage.getItem(HINT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleHints = () => {
    setHints((h) => {
      try {
        localStorage.setItem(HINT_KEY, h ? '0' : '1');
      } catch {
        /* per-viewer convenience only */
      }
      return !h;
    });
  };

  const { rules } = table;
  const myTurn = table.turn?.playerId === me.id ? table.turn : null;
  const hand = myTurn ? me.hands[myTurn.hand] : null;
  const advice = hand && myTurn ? advise(hand, table.dealer.cards[0], myTurn.options) : null;
  const inRound = me.hands.length > 0;
  const betting = table.phase === 'betting';
  const broke = betting && me.bankroll < rules.minBet && me.bet === 0;
  const maxAffordable = Math.min(rules.maxBet, me.bankroll);

  const addChip = (v: number) => {
    if (!betting || me.ready) return;
    send({ t: 'bet', amount: Math.min(me.bet + v, maxAffordable) });
  };

  // Keyboard: H S D P R to play, 1-5 for chips, Enter to deal, Backspace to clear.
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
        else if (k === 'backspace') send({ t: 'bet', amount: 0 });
        else if (k === 'enter' && me.bet >= rules.minBet && !target.closest('button')) send({ t: 'ready', ready: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let body: preact.ComponentChildren;

  if (broke) {
    body = (
      <div class="dock-row">
        <p class="dock-note">Your bankroll is below the {money(rules.minBet)} minimum.</p>
        <button class="btn primary" onClick={() => send({ t: 'rebuy' })}>
          Rebuy for {money(rules.startingBankroll)}
        </button>
      </div>
    );
  } else if (betting && !me.ready) {
    body = (
      <div class="dock-row betting">
        <div class="chip-rail" role="group" aria-label="Add chips to your bet">
          {DENOMINATIONS.map((v, i) => (
            <button
              key={v}
              class="chip-btn"
              disabled={me.bet + v > maxAffordable && me.bet >= maxAffordable}
              onClick={() => addChip(v)}
              aria-label={`Add ${money(v)}`}
              title={`Add ${money(v)} (${i + 1})`}
            >
              <Chip value={v} />
            </button>
          ))}
        </div>
        <div class="bet-readout">
          <span class="bet-label">Your bet</span>
          <span class="bet-value">{money(me.bet)}</span>
        </div>
        <div class="dock-buttons">
          <button class="btn ghost" disabled={!me.bet} onClick={() => send({ t: 'bet', amount: 0 })}>
            Clear
          </button>
          <button
            class="btn ghost"
            disabled={!me.bet || me.bet * 2 > maxAffordable}
            onClick={() => send({ t: 'bet', amount: me.bet * 2 })}
          >
            Double bet
          </button>
          <button class="btn primary" disabled={me.bet < rules.minBet} onClick={() => send({ t: 'ready', ready: true })}>
            {me.bet < rules.minBet ? `Bet at least ${money(rules.minBet)}` : `Deal me in`}
          </button>
        </div>
      </div>
    );
  } else if (betting && me.ready) {
    const waiting = table.players.filter((p) => p.connected && !p.ready);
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
        <button class="btn ghost" onClick={() => send({ t: 'ready', ready: false })}>
          Change bet
        </button>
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
            <span class="turn-total">
              {hand.soft && hand.total < 21 ? `soft ${hand.total}` : hand.total} against {table.dealer.total}
            </span>
          </span>
          <span class="hint-line">
            <button class={`hint-toggle${hints ? ' on' : ''}`} onClick={toggleHints} aria-pressed={hints}>
              Hints {hints ? 'on' : 'off'}
            </button>
            {hints && advice && <span class="hint">Basic strategy says {advice}.</span>}
          </span>
        </div>
        <div class="dock-buttons actions">
          {ACTIONS.filter((a) => a.action !== 'surrender' || myTurn.options.surrender).map((a) => (
            <button
              key={a.action}
              class={`btn action act-${a.action} ${a.action === 'hit' || a.action === 'stand' ? 'primary' : 'ghost'}${hints && advice === a.action ? ' advised' : ''}`}
              disabled={!myTurn.options[a.action]}
              onClick={() => send({ t: 'action', action: a.action })}
            >
              {a.label}
              <kbd>{a.key.toUpperCase()}</kbd>
            </button>
          ))}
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
        note = (
          <>
            {note} Next round in <Countdown deadline={table.deadline} skew={skew} />s.
          </>
        );
        break;
      default:
        note = '';
    }
    body = (
      <div class="dock-row">
        <p class="dock-note">{note}</p>
      </div>
    );
  }

  return (
    <section class="dock" aria-label="Your controls">
      {body}
    </section>
  );
}
