import { useEffect, useState } from 'preact/hooks';
import { BETS, type Bets, LANDING_NAMES, type Landing, type ShoveltossView, TOSS_MS, betTotal, paysLabel } from '../../../shared/shoveltoss.ts';
import { money } from '../../format.ts';
import type { Reaction } from '../../net.ts';
import { ChatButton, NameIcon, ReactButton, Reactions } from '../Emoji.tsx';
import { Chips, type SeatBets } from '../roulette/Layout.tsx';

/**
 * A Shoveltoss table (docs/shoveltoss-plan.md, 6.7): the last landings and who's playing across
 * the top, then the pit, with the shovel by it or wherever it last came down, then the four bets
 * with everyone's chips. While a toss is in the air the shovel tumbles high over the pit; when
 * it's down it drops into its landing: past the pit onto the grass, flat in the dirt, blade first
 * into it, or dead upright with a wobble.
 */

/** How long the shovel takes to drop into its landing once it's down (the thud sounds at its end). */
export const DROP = 410;

/** Where the shovel rests between tosses: wherever it last came down, or leaning on the pit. */
type Pose = 'rest' | 'air' | 'out-left' | 'out-right' | 'in' | 'stick' | 'perfect';

function poseOf(landing: Landing | null, toss: number): Pose {
  if (!landing) return 'rest';
  if (landing === 'out') return toss % 2 ? 'out-right' : 'out-left';
  return landing;
}

/** The shovel, drawn standing with its blade at the bottom: a D grip, a wooden handle, a steel blade. */
function ShovelArt() {
  return (
    <svg class="sv-shovel-art" viewBox="0 0 40 200" aria-hidden="true">
      {/* The D grip. */}
      <path d="M12 4 h16 a6 6 0 0 1 6 6 v6 a6 6 0 0 1 -6 6 h-3 v6 h-10 v-6 h-3 a6 6 0 0 1 -6 -6 v-6 a6 6 0 0 1 6 -6 z M14 10 v6 h12 v-6 z" fill="#2b2b2b" fill-rule="evenodd" />
      {/* The handle. */}
      <rect x="16" y="26" width="8" height="104" rx="3" fill="var(--sv-wood, #b07a43)" />
      <rect x="18" y="26" width="2" height="104" fill="rgb(255 255 255 / 0.18)" />
      {/* The collar, then the blade, pointed at the tip. */}
      <rect x="14" y="128" width="12" height="12" rx="2" fill="#6b6f75" />
      <path d="M6 140 h28 v30 q0 18 -14 28 q-14 -10 -14 -28 z" fill="var(--sv-steel, #9aa3ad)" />
      <path d="M9 143 h4 v26 q0 12 6 20 q-10 -6 -10 -20 z" fill="rgb(255 255 255 / 0.35)" />
    </svg>
  );
}

/**
 * The scene: sky and grass with the pit dug in them, drawn in two layers with the shovel between
 * them. The back layer is the grass and the hole; the front is the dug-out dirt along the pit's
 * near rim, so a blade stuck in the pit's floor disappears behind it. (Both share one 400 by 200
 * box, and the shovel is placed in it by where its blade's tip is.) A shovel that lands out lies
 * on the grass in front, over both.
 */
function Pit({ view, children }: { view: ShoveltossView; children?: preact.ComponentChildren }) {
  const landed = view.phase === 'landed' ? view.landing : null;
  // Between tosses the shovel stays where it last came down.
  const pose: Pose = view.phase === 'tossing' ? 'air' : poseOf(landed ?? view.recent[0] ?? null, view.toss);
  // Each toss and each phase mounts the shovel afresh, so its animation plays once from the start.
  const motion = view.phase === 'tossing' ? ' tumbling' : landed ? ' dropping' : '';
  return (
    <div class={`sv-pit${landed ? ` landed-${landed}` : ''}`}>
      <svg class="sv-layer" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <radialGradient id="sv-hole" cx="50%" cy="30%" r="75%">
            <stop offset="0" stop-color="#5a3a22" />
            <stop offset="0.7" stop-color="#2e1c10" />
          </radialGradient>
        </defs>
        {/* The far wall, catching the light, then the hole's floor. */}
        <ellipse cx="200" cy="105" rx="132" ry="44" fill="#3b2414" />
        <ellipse cx="200" cy="112" rx="124" ry="36" fill="url(#sv-hole)" />
      </svg>
      <div key={`${view.toss}-${view.phase}`} class={`sv-shovel pose-${pose}${motion}`} aria-hidden="true">
        <div class="sv-spin">
          <ShovelArt />
        </div>
      </div>
      <svg class="sv-layer sv-front" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="sv-heap" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#8a5a34" />
            <stop offset="0.45" stop-color="#6b4426" />
            <stop offset="1" stop-color="#4a2e18" />
          </linearGradient>
        </defs>
        {/* The dirt dug out of the pit, heaped along its near rim (deepest in the middle), with a few clods. */}
        <path d="M60 110 Q200 194 340 110 Q348 116 350 120 Q200 226 50 120 Q52 115 60 110 Z" fill="url(#sv-heap)" />
        <circle cx="118" cy="156" r="5" fill="#7a4e2d" />
        <circle cx="262" cy="160" r="4" fill="#7a4e2d" />
        <circle cx="300" cy="146" r="3.5" fill="#5a3820" />
        <circle cx="160" cy="166" r="3" fill="#5a3820" />
      </svg>
      {/* A puff of dirt where it came down in the pit. */}
      {landed && landed !== 'out' && (
        <div key={view.toss} aria-hidden="true" class={`sv-puff${landed === 'perfect' ? ' big' : ''}`}>
          {[...Array(8)].map((_, i) => (
            <span key={i} style={{ '--i': i }} />
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/**
 * How long until the shovel comes down: a bar that fills as it's in the air, full as it lands.
 * Worked out once, as it appears (joining mid-toss starts it part full), then left to CSS.
 */
function TossBar({ deadline, skew }: { deadline: number | null; skew: number }) {
  const [left] = useState(() => (deadline ? Math.max(0, Math.min(TOSS_MS, deadline - (Date.now() + skew))) : TOSS_MS));
  return (
    <span class="sv-toss-bar" role="progressbar" aria-label="Time until the shovel lands">
      <span style={{ '--from': 1 - left / TOSS_MS, animationDuration: `${left}ms` }} />
    </span>
  );
}

/** What's said over the pit: no more bets, how long until it's down, or how it came down. */
function Call({ view, outcome, skew }: { view: ShoveltossView; outcome: 'up' | 'down' | null; skew: number }) {
  const landing = view.phase === 'landed' ? view.landing : null;
  return (
    <p class="sv-call" aria-live="polite">
      {view.phase === 'tossing' ? (
        <>
          <span class="sv-call-quiet">It's in the air</span>
          <TossBar key={view.toss} deadline={view.deadline} skew={skew} />
        </>
      ) : landing ? (
        <span key={view.toss} class={`sv-call-word ${landing}${outcome ? ` ${outcome}` : ''}`}>
          {LANDING_NAMES[landing]}
          {landing === 'stick' || landing === 'perfect' ? '!' : ''}
        </span>
      ) : (
        <span class="sv-call-quiet">Place your bets</span>
      )}
    </p>
  );
}

/** A landing in the strip of recent tosses. */
const SHORT: Record<Landing, string> = { out: 'Out', in: 'In', stick: 'Stick', perfect: 'Perfect' };

export function ShoveltossTable({
  view,
  me,
  mine,
  onPlace,
  canBet,
  reactions = [],
  onReact,
  skew = 0,
}: {
  view: ShoveltossView;
  /** Your player id, or null if you're watching. */
  me: string | null;
  /** Your chips as you're placing them (ahead of the server's view while it catches up). */
  mine: Bets | null;
  onPlace: (bet: (typeof BETS)[number]['id']) => void;
  /** Chips can go down: betting is open and you haven't pressed Toss. */
  canBet: boolean;
  reactions?: Reaction[];
  /** Send a reaction or a line of quick chat; without it, there are no buttons. */
  onReact?: (emoji: string) => void;
  /** The server clock's lead on this one, for the toss's progress bar. */
  skew?: number;
}) {
  const seats: SeatBets[] = view.players.map((p) => ({ seat: p.seat, mine: p.id === me, npc: p.npc, bets: (p.id === me && mine ? mine : p.bets) as Record<string, number> }));
  const landing = view.phase === 'landed' ? view.landing : null;
  // The bets that won this toss (once the shovel has finished dropping in).
  const [showWins, setShowWins] = useState(false);
  useEffect(() => {
    setShowWins(false);
    if (view.phase !== 'landed') return;
    const t = setTimeout(() => setShowWins(true), DROP);
    return () => clearTimeout(t);
  }, [view.phase, view.toss]);
  const won = new Set(showWins && landing ? BETS.filter((b) => b.landings.includes(landing)).map((b) => b.id) : []);
  // The call's colour: green if your bets came out ahead on this toss, red if behind.
  const you = view.players.find((p) => p.id === me);
  const net = landing && you && betTotal(you.bets) > 0 ? you.lastNet : null;
  const outcome = showWins && net ? (net > 0 ? 'up' : 'down') : null;
  const sticks = view.recent.filter((l) => l === 'stick' || l === 'perfect').length;

  return (
    <section class="rl-table-area sv-table-area" aria-label={`Shoveltoss table ${view.code}`}>
      <div class="rl-head sv-head">
        <ol class="sv-recent" aria-label="Recent tosses, newest first">
          {view.recent.length === 0 && <li class="rl-recent-empty">No tosses yet</li>}
          {view.recent.slice(0, 20).map((l, i) => (
            <li key={`${view.toss - i}`} class={`sv-mark ${l}${i === 0 ? ' latest' : ''}`}>
              {SHORT[l]}
            </li>
          ))}
        </ol>
        {/* How often it's been sticking, once there are enough tosses to say. */}
        {view.recent.length >= 10 && (
          <span class="sv-stick-count">
            {sticks} {sticks === 1 ? 'stick' : 'sticks'} in the last {view.recent.length}
          </span>
        )}
      </div>
      <ul class="rl-players" aria-label="Players">
        {view.players.map((p) => {
          const yours = p.id === me;
          const bets = yours && mine ? mine : p.bets;
          const showNet = showWins && p.lastNet !== null && betTotal(p.bets) > 0;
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

      <div class="sv-board">
        <div class="sv-scene">
          <Pit view={view}>
            <Call view={view} outcome={outcome} skew={skew} />
          </Pit>
          {onReact && (
            <div class="sv-corners">
              <ChatButton onSay={onReact} />
              <ReactButton onReact={onReact} />
            </div>
          )}
        </div>
        <div class={`sv-layout${canBet ? '' : ' closed'}`}>
          {BETS.map((b) => (
            <button
              key={b.id}
              type="button"
              class={`sv-spot ${b.id}${won.has(b.id) ? ' won' : ''}${landing && showWins && !won.has(b.id) ? ' lost' : ''}`}
              data-spot={b.id}
              disabled={!canBet}
              onClick={() => onPlace(b.id)}
              aria-label={`${b.label}, pays ${paysLabel(b)}: ${b.wins}`}
            >
              <span class="sv-spot-name">{b.label}</span>
              <span class="sv-spot-pays">Pays {paysLabel(b)}</span>
              <span class="sv-spot-wins">{b.wins}</span>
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
