import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Bets, type CrapsView, betTotal } from '../../../shared/craps.ts';
import { money } from '../../format.ts';
import type { Reaction } from '../../net.ts';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../Emoji.tsx';
import type { SeatBets } from '../roulette/Layout.tsx';
import { Die, DicePair } from './Dice.tsx';
import { Felt, targetOf } from './Felt.tsx';

/**
 * A craps table (docs/craps-plan.md, 5.7): the last throws and who's playing across the top, the
 * dice tray with its back wall and the stickman's call, then the felt with everyone's chips. On a
 * wide screen the proposition box stands beside the felt; on a phone it's a drawer.
 */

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

/** What the tray says: who's shooting, no more bets, or the stickman's call for the last throw. */
function Call({ view, me }: { view: CrapsView; me: string | null }) {
  const shooter = view.players.find((p) => p.id === view.shooter);
  const who = shooter ? (shooter.id === me ? 'You have' : `${shooter.name} has`) : null;
  if (view.phase === 'throwing') return <p class="cp-call">Dice are out</p>;
  if (view.phase === 'result' && view.call) return <p class="cp-call loud">{view.call}</p>;
  return (
    <p class="cp-call quiet">
      {who ? `${who} the dice` : 'Bet the Pass Line to take the dice'}
      {shooter && view.handThrows > 0 && <span class="cp-hand"> · throw {view.handThrows + 1}</span>}
      {!view.point && <span class="cp-hand"> · coming out</span>}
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
}) {
  const area = useRef<HTMLElement>(null);
  const wide = useWide(area);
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
                <span class="rl-player-bet">{betTotal(bets) ? money(betTotal(bets)) : '–'}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div class="cp-tray">
        <div class="cp-wall" aria-hidden="true" />
        <div class="cp-tray-dice">
          <DicePair dice={view.dice} rolling={view.phase === 'throwing'} size={wide ? 46 : 38} throwKey={view.throws} />
        </div>
        <Call view={view} me={me} />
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
        />
        <div class="rl-reaction-layer">
          {view.players.map((p) => (
            <Reactions key={p.id} list={reactions} playerId={p.id} label={p.id === me ? 'You' : p.name} />
          ))}
        </div>
      </div>
    </section>
  );
}
