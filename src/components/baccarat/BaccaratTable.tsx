import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type BaccaratView,
  type Bead,
  type BetId,
  type Bets,
  BETS,
  type Outcome,
  ROAD_ROWS,
  WINNER_NAMES,
  beadColumns,
  betTotal,
  isUp,
  paysLabel,
  settle,
  totalOf,
} from '../../../shared/baccarat.ts';
import type { PublicCard } from '../../../shared/types.ts';
import { money } from '../../format.ts';
import type { Reaction } from '../../net.ts';
import { PlayingCard } from '../Card.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../Emoji.tsx';
import { Chips, type SeatBets } from '../roulette/Layout.tsx';

/**
 * A baccarat table (docs/baccarat-plan.md, 6.7): the scoreboard and who's playing across the top,
 * then the felt with the shoe and the two hands, Player on the left in blue and Banker on the
 * right in red, then the layout: Player and Banker, and under them the Pairs either side of Tie.
 * Cards come out of the shoe face down and turn one at a time, as the server turns them; a third
 * card lies sideways across its hand.
 */

/** How far apart the four cards of the deal leave the shoe, in milliseconds. */
const DEAL_STEP = 260;

/** A bead on the scoreboard: who won, with a dot for each hand that paired. */
function BeadMark({ bead, latest }: { bead: Bead; latest?: boolean }) {
  return (
    <span class={`bc-bead ${bead.winner}${latest ? ' latest' : ''}`} title={`${WINNER_NAMES[bead.winner]}${bead.natural ? ', a natural' : ''}`}>
      {WINNER_NAMES[bead.winner][0]}
      {bead.bankerPair && <i class="bc-dot banker" />}
      {bead.playerPair && <i class="bc-dot player" />}
    </span>
  );
}

/**
 * The scoreboard: this shoe's last results in a strip, newest first, with the count of each.
 * Pressed, it opens the whole bead road, six to a column.
 */
function Scoreboard({ road }: { road: Bead[] }) {
  const [open, setOpen] = useState(false);
  const count = (w: Bead['winner']) => road.filter((b) => b.winner === w).length;
  const recent = road.slice(-24).reverse();
  return (
    <div class="bc-score">
      <button type="button" class="bc-strip" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="This shoe's results: show the scoreboard" disabled={road.length === 0}>
        {road.length === 0 ? (
          <span class="rl-recent-empty">A new shoe</span>
        ) : (
          recent.map((b, i) => <BeadMark key={road.length - i} bead={b} latest={i === 0} />)
        )}
      </button>
      {road.length > 0 && (
        <span class="bc-counts" aria-label={`This shoe: Player ${count('player')}, Banker ${count('banker')}, Tie ${count('tie')}`}>
          <span class="player">P {count('player')}</span>
          <span class="banker">B {count('banker')}</span>
          <span class="tie">T {count('tie')}</span>
        </span>
      )}
      {open && road.length > 0 && (
        <div class="bc-road" role="img" aria-label={`The bead road: ${road.length} rounds this shoe`} onClick={() => setOpen(false)}>
          {beadColumns(road).map((col, i) => (
            <span key={i} class="bc-road-col" style={{ '--rows': ROAD_ROWS }}>
              {col.map((b, j) => (
                <BeadMark key={j} bead={b} />
              ))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** One hand on the felt: its name, its cards (a third one sideways), and the total of those turned. */
function Hand({ side, cards, outcome, delays }: { side: 'player' | 'banker'; cards: PublicCard[]; outcome: Outcome | null; delays: Map<string, number> }) {
  const up = cards.filter(isUp);
  const won = outcome?.winner === side;
  const lost = outcome && outcome.winner !== side && outcome.winner !== 'tie';
  const natural = outcome && cards.length === 2 && totalOf(up) >= 8;
  return (
    <div class={`bc-hand ${side}${won ? ' won' : ''}${lost ? ' lost' : ''}`}>
      <span class="bc-hand-name">{side === 'player' ? 'Player' : 'Banker'}</span>
      <div class="bc-cards">
        {cards.map((c, i) => (
          <PlayingCard key={c.id} card={c} style={{ '--i': i }} delay={delays.get(c.id) ?? 0} />
        ))}
      </div>
      <span class={`total-pill bc-total${up.length ? '' : ' empty'}${won ? ' win' : ''}${lost ? ' lose' : ''}`}>
        {up.length ? (natural ? `Natural ${totalOf(up)}` : totalOf(up)) : ' '}
      </span>
    </div>
  );
}

/** What's said over the felt: bets, no more bets, or how it came out. */
function Call({ view, mood }: { view: BaccaratView; mood: 'up' | 'down' | null }) {
  const o = view.outcome;
  let text: string;
  if (o) {
    text = o.winner === 'tie' ? `Tie, ${o.playerTotal} each` : `${WINNER_NAMES[o.winner]} wins, ${Math.max(o.playerTotal, o.bankerTotal)} to ${Math.min(o.playerTotal, o.bankerTotal)}`;
    if (o.bankerSeven) text += '. Banker bets push on a three-card 7';
  } else text = view.phase === 'betting' ? 'Place your bets' : 'No more bets';
  return (
    <p class="bc-call" aria-live="polite">
      <span key={`${view.round}-${!!o}`} class={o ? `bc-call-word ${o.winner}${mood ? ` ${mood}` : ''}` : 'bc-call-quiet'}>
        {text}
      </span>
    </p>
  );
}

/** Which bets won, pushed or lost on an outcome, whoever had money on them. */
function results(o: Outcome | null): Partial<Record<BetId, 'won' | 'push' | 'lost'>> {
  if (!o) return {};
  return Object.fromEntries(BETS.map((b) => [b.id, settle(b.id, 1, o).result]));
}

/** Each card's hold before it leaves the shoe: the four of the deal one after another, anything later at once. */
function useDealDelays(view: BaccaratView) {
  const seen = useRef(new Set<string>());
  const delays = useRef(new Map<string, number>());
  const all = [...view.hands.player, ...view.hands.banker];
  const fresh = all.filter((c) => !seen.current.has(c.id));
  if (fresh.length) {
    // The deal's order: Player, Banker, Player, Banker.
    const order = [view.hands.player[0], view.hands.banker[0], view.hands.player[1], view.hands.banker[1]].map((c) => c?.id);
    for (const c of fresh) {
      seen.current.add(c.id);
      const i = order.indexOf(c.id);
      delays.current.set(c.id, fresh.length > 1 && i >= 0 ? i * DEAL_STEP : 0);
    }
  }
  if (all.length === 0) seen.current.clear();
  return delays.current;
}

export function BaccaratTable({
  view,
  me,
  mine,
  onPlace,
  canBet,
  reactions = [],
  onReact,
}: {
  view: BaccaratView;
  /** Your player id, or null if you're watching. */
  me: string | null;
  /** Your chips as you're placing them (ahead of the server's view while it catches up). */
  mine: Bets | null;
  onPlace: (bet: BetId) => void;
  /** Chips can go down: betting is open and you haven't pressed Deal. */
  canBet: boolean;
  reactions?: Reaction[];
  /** Send a reaction or a line of quick chat; without it, there are no buttons. */
  onReact?: (emoji: string) => void;
}) {
  const seats: SeatBets[] = view.players.map((p) => ({ seat: p.seat, mine: p.id === me, npc: p.npc, bets: (p.id === me && mine ? mine : p.bets) as Record<string, number> }));
  const delays = useDealDelays(view);
  const o = view.outcome;
  // The winning total's pulse, the zones' glow and everyone's result wait for the last card to finish turning.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    if (!o) return;
    const t = setTimeout(() => setSettled(true), 350);
    return () => clearTimeout(t);
  }, [view.round, !!o]);
  const shown = settled ? o : null;
  const res = results(shown);
  const you = view.players.find((p) => p.id === me);
  const net = shown && you && betTotal(you.bets) > 0 ? you.lastNet : null;
  const mood = net ? (net > 0 ? 'up' : 'down') : null;

  return (
    <section class="rl-table-area bc-table-area" aria-label={`Baccarat table ${view.code}`}>
      <div class="rl-head bc-head">
        <Scoreboard road={view.road} />
      </div>
      <ul class="rl-players" aria-label="Players">
        {view.players.map((p) => {
          const yours = p.id === me;
          const bets = yours && mine ? mine : p.bets;
          const showNet = !!shown && p.lastNet !== null && betTotal(p.bets) > 0;
          return (
            <li key={p.id} class={`rl-player${yours ? ' mine' : ''}${p.connected ? '' : ' away'}${p.ready && view.phase === 'betting' ? ' ready' : ''}`} data-seat={p.seat} title={p.name}>
              <span class="rl-swatch" />
              <span class="rl-player-name">
                <NameIcon emoji={p.emoji} />
                {yours ? 'You' : p.name}
              </span>
              {showNet ? (
                <span class={`rl-player-bet ${p.lastNet! > 0 ? 'up' : p.lastNet! < 0 ? 'down' : ''}`}>{money(p.lastNet!, { sign: true })}</span>
              ) : (
                betTotal(bets) > 0 && <span class="rl-player-bet">{money(betTotal(bets))}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div class="bc-board">
        <div class="bc-felt">
          <div class="bc-shoe" aria-label={`${view.shoe.remaining} cards left in the shoe`} title={`${view.shoe.remaining} cards left in the shoe`}>
            <span id="shoe-mouth" class="bc-shoe-mouth" />
          </div>
          <div class="bc-hands">
            <Hand side="player" cards={view.hands.player} outcome={shown} delays={delays} />
            <Hand side="banker" cards={view.hands.banker} outcome={shown} delays={delays} />
          </div>
          <Call view={{ ...view, outcome: shown }} mood={mood} />
          {onReact && (
            <div class="sv-corners bc-corners">
              <ChatButton onSay={onReact} />
              <ReactButton onReact={onReact} />
            </div>
          )}
        </div>
        <div class={`bc-layout${canBet ? '' : ' closed'}`}>
          {BETS.map((b) => (
            <button
              key={b.id}
              type="button"
              class={`bc-spot ${b.id}${res[b.id] ? ` ${res[b.id]}` : ''}`}
              data-spot={b.id}
              disabled={!canBet}
              onClick={() => onPlace(b.id)}
              aria-label={`${b.label}, pays ${paysLabel(b)}: ${b.wins}`}
            >
              <span class="bc-spot-name">{b.label}</span>
              <span class="bc-spot-pays">
                Pays {paysLabel(b)}
                {b.id === 'banker' && <span class="bc-spot-note">, a three-card 7 pushes</span>}
              </span>
              <Chips id={b.id} seats={seats} />
            </button>
          ))}
        </div>
        {/* Everyone's reactions rise over the middle of the table, with who sent them. */}
        <div class="rl-reaction-layer">
          {view.players.map((p) => (
            <Reactions key={p.id} list={reactions} playerId={p.id} label={p.id === me ? 'You' : p.name} />
          ))}
        </div>
      </div>
    </section>
  );
}
