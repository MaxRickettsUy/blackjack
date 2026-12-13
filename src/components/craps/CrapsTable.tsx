import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BETS, type Bets, type CrapsView, type Outcome, betTotal } from '../../../shared/craps.ts';
import { money } from '../../format.ts';
import type { Reaction } from '../../net.ts';
import { ChipStack, POKER_DENOMINATIONS } from '../Chip.tsx';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../Emoji.tsx';
import type { SeatBets } from '../roulette/Layout.tsx';
import { CrapsRules } from './CrapsRules.tsx';
import { Die, DicePair, FeltDice } from './Dice.tsx';
import { Felt, targetOf } from './Felt.tsx';

/**
 * A craps table (docs/craps-plan.md, 5.7): the last throws and who's playing across the top, the
 * dice tray with the stickman's call, then the felt with everyone's chips. On a
 * wide screen the proposition box stands beside the felt; on a phone it's a drawer.
 */

/** When the winnings are paid, after the dice land: once they've settled. The payout sound plays with it. */
export const PAY_AFTER = 500;

/** One winning bet's payout on its way to the player who made it. */
interface Payout {
  key: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** What comes back: the winnings, and the stake too for a bet that comes down when it wins. */
  amount: number;
  won: number;
  npc: boolean;
  mine: boolean;
}

/**
 * The winnings once they're paid: each winning bet's return as a stack of chips on its spot,
 * headed for the badge of the player who made it, as at roulette. Measured from the page, so it
 * finds the spot (in the props drawer only if it's open) and the badge wherever they are.
 */
function usePayouts(view: CrapsView, me: string | null, area: { current: HTMLElement | null }) {
  const [payouts, setPayouts] = useState<Payout[]>([]);
  useEffect(() => {
    setPayouts([]);
    if (view.phase !== 'result') return;
    const t = setTimeout(() => {
      const box = area.current?.getBoundingClientRect();
      if (!box || !area.current) return;
      const list: Payout[] = [];
      for (const p of view.players) {
        const badge = area.current.querySelector(`.rl-player[data-seat="${p.seat}"]`)?.getBoundingClientRect();
        if (!badge) continue;
        for (const o of p.outcomes) {
          if (o.outcome !== 'win') continue;
          const spot = area.current.querySelector(`[data-bet="${targetOf(o.bet)}"]`)?.getBoundingClientRect();
          if (!spot) continue;
          const x = spot.left + spot.width / 2 - box.left;
          const y = spot.top + spot.height / 2 - box.top;
          list.push({
            key: `${view.throws}-${p.id}-${o.bet}`,
            x,
            y,
            dx: badge.left + badge.width / 2 - box.left - x,
            dy: badge.top + badge.height / 2 - box.top - y,
            amount: o.paid! + (BETS.get(o.bet)?.staysUp ? 0 : o.amount),
            won: o.paid!,
            npc: p.npc,
            mine: p.id === me,
          });
        }
      }
      setPayouts(list);
    }, PAY_AFTER);
    return () => clearTimeout(t);
  }, [view.phase, view.throws]);
  return payouts;
}

/**
 * A flick up the tray throws the dice, for the shooter on a phone: a quick swipe upwards (or
 * sideways) from anywhere on it. A tap does nothing, so it can't throw by accident.
 */
function useFlick(onThrow: (() => void) | undefined) {
  const start = useRef<{ x: number; y: number; at: number } | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (!onThrow) return;
      start.current = { x: e.clientX, y: e.clientY, at: performance.now() };
    },
    onPointerUp: (e: PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || !onThrow) return;
      const dy = e.clientY - s.y;
      const dx = e.clientX - s.x;
      if (performance.now() - s.at < 600 && (dy < -24 || Math.abs(dx) > 60)) onThrow();
    },
  };
}

/** Whether there's room to lay the felt out with the props beside it. */
function useWide(box: { current: HTMLElement | null }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 720));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return wide;
}

/** How a bet is named in a sentence: "Place 6", "the Field", "your Come bet". */
const betName = (id: string) => {
  const label = BETS.get(id)?.label ?? id;
  return ['field', 'pass'].includes(id) ? `The ${label}` : label;
};

/** The most bets the line spells out; the rest are counted. */
const MOST_LISTED = 3;

/**
 * What the last throw did to your bets, in plain sentences: "Place 6 won $7. The Field lost $5.
 * Come moved to 8." Wins first, then losses, then bets that came back, stood or moved. Bets the throw
 * left alone aren't mentioned. Null if it touched none of yours.
 */
export function throwSummary(outcomes: readonly Outcome[]): string | null {
  const rank = { win: 0, lose: 1, push: 2, stand: 3, travel: 4 } as const;
  const lines = [...outcomes]
    .sort((a, b) => rank[a.outcome] - rank[b.outcome])
    .map((o) => {
      const name = betName(o.bet);
      switch (o.outcome) {
        case 'win':
          return `${name} won ${money(o.paid!)}.`;
        case 'lose':
          return `${name} lost ${money(o.amount)}.`;
        case 'push':
          return `${name} came back to you.`;
        case 'stand':
          return `${name} stands on 12.`;
        case 'travel':
          return `${name} moved to ${o.to!.replace(/\D/g, '')}.`;
      }
    });
  if (!lines.length) return null;
  const more = lines.length - MOST_LISTED;
  return more > 0 ? `${lines.slice(0, MOST_LISTED).join(' ')} And ${more} more.` : lines.join(' ');
}

/** What the tray says: who's shooting, no more bets, or the stickman's call for the last throw. */
function Call({ view, me, flick }: { view: CrapsView; me: string | null; flick: boolean }) {
  const shooter = view.players.find((p) => p.id === view.shooter);
  const who = shooter ? (shooter.id === me ? 'You have' : `${shooter.name} has`) : null;
  if (view.phase === 'throwing') return <p class="cp-call">Dice are out</p>;
  if (view.phase === 'result' && view.call) {
    const mine = view.players.find((p) => p.id === me);
    const summary = mine ? throwSummary(mine.outcomes) : null;
    return (
      <div class="cp-call-stack">
        <p class="cp-call loud">{view.call}</p>
        {summary && <p class="cp-mine">{summary}</p>}
      </div>
    );
  }
  if (flick) return <p class="cp-call quiet">Flick the dice up the felt, or press Roll.</p>;
  if (!who) return <p class="cp-call quiet">Bet the Pass Line to take the dice.</p>;
  return (
    <p class="cp-call quiet">
      {view.point ? `${who} the dice. ` : `${who} the dice for the come-out roll. `}
      {view.handThrows > 0 && <span class="cp-hand">Throw {view.handThrows + 1}.</span>}
    </p>
  );
}

export function CrapsTable({
  view,
  me,
  mine,
  onPlace,
  canBet,
  reactions = [],
  onReact,
  onThrow,
  diceOnFelt = false,
}: {
  view: CrapsView;
  /** Your player id, or null if you're watching. */
  me: string | null;
  /** Your chips as you're placing them (ahead of the server's view while it catches up). */
  mine: Bets | null;
  onPlace: (target: string) => void;
  canBet: boolean;
  reactions?: Reaction[];
  onReact?: (emoji: string) => void;
  /** Throw the dice: given only while you can (you're the shooter and Roll has woken). */
  onThrow?: () => void;
  /** Throw the dice across the felt instead of in the tray (useDiceOnFelt). */
  diceOnFelt?: boolean;
}) {
  const area = useRef<HTMLElement>(null);
  const wide = useWide(area);
  const payouts = usePayouts(view, me, area);
  const flick = useFlick(onThrow);
  const [rules, setRules] = useState(false);
  const seats: SeatBets[] = view.players.map((p) => ({ seat: p.seat, mine: p.id === me, npc: p.npc, bets: p.id === me && mine ? mine : p.bets }));
  const won = useMemo(() => {
    if (view.phase !== 'result') return new Set<string>();
    return new Set(view.players.flatMap((p) => p.outcomes.filter((o) => o.outcome === 'win').map((o) => targetOf(o.bet))));
  }, [view]);

  return (
    <section ref={area} class={`cp-table-area${wide ? ' wide' : ''}`} aria-label={`Craps table ${view.code}`}>
      <div class="cp-head">
        <ol class="cp-recent" aria-label="Recent throws, newest first">
          {view.recent.length === 0 && <li class="rl-recent-empty">No throws yet</li>}
          {view.recent.map((t, i) => {
            const total = t.dice[0] + t.dice[1];
            const made = t.point !== null && total === t.point;
            return (
              <li key={view.throws - i} class={`cp-throw${total === 7 ? ' seven' : ''}${made ? ' made' : ''}${i === 0 ? ' latest' : ''}`} title={made ? `${total}: the point` : String(total)}>
                <span class="cp-throw-total">{total}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <ul class="rl-players cp-players" aria-label="Players">
        {view.players.map((p) => {
          const you = p.id === me;
          const bets = you && mine ? mine : p.bets;
          const showNet = view.phase === 'result' && p.lastNet !== null && p.lastNet !== 0;
          return (
            <li key={p.id} class={`rl-player${you ? ' mine' : ''}${p.connected ? '' : ' away'}${p.id === view.shooter ? ' shooting' : ''}`} data-seat={p.seat} title={p.name}>
              <span class="rl-swatch" />
              <span class="rl-player-name">
                <NameIcon emoji={p.emoji} />
                {you ? 'You' : p.name}
              </span>
              {p.id === view.shooter && (
                <span class="cp-shooter-dice" title="Shooting">
                  <Die face={5} size={11} />
                  <Die face={2} size={11} />
                </span>
              )}
              {showNet ? (
                <span class={`rl-player-bet ${p.lastNet! > 0 ? 'up' : 'down'}`}>{money(p.lastNet!, { sign: true })}</span>
              ) : (
                betTotal(bets) > 0 && <span class="rl-player-bet">{money(betTotal(bets))}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div class={`cp-tray${onThrow ? ' ready' : ''}${diceOnFelt ? ' slim' : ''}`} {...flick}>
        {!diceOnFelt && (
          <>
            <div class="cp-tray-dice">
              <DicePair dice={view.dice} rolling={view.phase === 'throwing'} size={wide ? 46 : 38} throwKey={view.throws} />
            </div>
          </>
        )}
        <Call view={view} me={me} flick={!!onThrow && !wide} />
      </div>

      <div class="cp-felt-wrap">
        <Felt
          seats={seats}
          mine={mine ?? {}}
          point={view.point}
          onPlace={onPlace}
          disabled={!canBet}
          won={won}
          wide={wide}
          corners={onReact ? [<ChatButton key="chat" onSay={onReact} />, <ReactButton key="react" onReact={onReact} />] : undefined}
          onRules={() => setRules(true)}
        />
        {diceOnFelt && <FeltDice dice={view.dice} phase={view.phase} throws={view.throws} size={wide ? 40 : 30} />}
        <div class="rl-reaction-layer">
          {view.players.map((p) => (
            <Reactions key={p.id} list={reactions} playerId={p.id} label={p.id === me ? 'You' : p.name} />
          ))}
        </div>
      </div>
      {/* The winnings, from each winning bet to the badge of whoever made it. */}
      <div class="rl-payouts" aria-hidden="true">
        {payouts.map((p) => (
          <div key={p.key} class={`rl-payout${p.npc ? ' npc' : ''}`} style={{ left: `${p.x}px`, top: `${p.y}px`, '--to-x': `${p.dx}px`, '--to-y': `${p.dy}px` }}>
            <ChipStack amount={p.amount} size={22} max={5} denominations={POKER_DENOMINATIONS} />
            {p.mine && <span class="rl-payout-amount">+{money(p.won)}</span>}
          </div>
        ))}
      </div>
      {rules && <CrapsRules onClose={() => setRules(false)} />}
    </section>
  );
}
