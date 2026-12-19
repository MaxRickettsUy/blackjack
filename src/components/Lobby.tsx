import { Pencil, Sparkles, Trophy, UserRound } from 'lucide-preact';
import { TodayCard } from './Objectives.tsx';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Card, GameKind, TableListing } from '../../shared/types.ts';
import type { JackpotView } from '../../shared/slots.ts';
import { STAKES, stakesLabel } from '../../shared/holdem.ts';
import { LOOKS, LOOK_IDS, type LookId, isLookId, lookBack } from '../../shared/looks.ts';
import { money } from '../format.ts';
import { navClick, useNavigate } from '../nav.ts';
import { playerToken, saveNameAndIcon } from '../net.ts';
import { BackTile } from './Profile.tsx';
import { PlayingCard } from './Card.tsx';
import { IconPicker, NameIcon } from './Emoji.tsx';
import { PageBar } from './PageBar.tsx';
import { Die } from './craps/Dice.tsx';

/*
 * The front of the casino, in three rooms:
 *   /          the entrance: a door for each game, and joining by code
 *   /blackjack, /poker, /baccarat, /roulette, /craps, /shoveltoss, /slots
 *              a game's own room: its house rules, its open tables, and opening a new one
 *   /t/CODE    an invite: pick a name and sit down at that table
 */

/** Public tables with people at them, refreshed every ten seconds while the lobby is open. */
function useOpenTables(enabled: boolean) {
  const [tables, setTables] = useState<TableListing[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch('/api/tables');
        if (res.ok) setTables((await res.json()) as TableListing[]);
      } catch {
        /* keep the last list; try again next time */
      }
    };
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [enabled]);
  return tables;
}

/** Shared casino-wide progressive jackpot for Le Shoppe De Sloppe, refreshed alongside open tables. */
function useSlotsJackpot(enabled: boolean) {
  const [jackpot, setJackpot] = useState<JackpotView | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch('/api/jackpot');
        if (res.ok) setJackpot((await res.json()) as JackpotView);
      } catch {
        /* keep last pot; try again next time */
      }
    };
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [enabled]);
  return jackpot;
}

interface GameInfo {
  game: GameKind;
  /** Its room's address: /blackjack, /poker. */
  path: string;
  name: string;
  /** One line, for its door at the entrance. */
  tagline: string;
  /** A little more, at the top of its room. */
  blurb: string;
  stakes: string;
  /** A game of our own, not found at other casinos: badged as such on its door. */
  exclusive?: boolean;
}

/** The casino's games (docs/casino-plan.md, 1.6), our newest game first. */
export const GAMES: GameInfo[] = [
  {
    game: 'slots',
    path: '/slots',
    name: 'Le Shoppe De Sloppe',
    tagline: 'Slots with cascading ingredients and a midnight feast',
    blurb: 'Spin your own reels, fill the trough and watch friends play their bonuses.',
    stakes: 'Spins from $1',
    exclusive: true,
  },
  {
    game: 'shoveltoss',
    path: '/shoveltoss',
    name: 'Shoveltoss',
    tagline: 'The house throws a shovel at a pit of dirt',
    blurb: 'Will it land in the pit, out of it, or stick blade first in the dirt?',
    stakes: 'Bets from $1',
    exclusive: true,
  },
  {
    game: 'blackjack',
    path: '/blackjack',
    name: 'Blackjack',
    tagline: 'Up to five players against the dealer',
    blurb: 'Beat the dealer without going over 21.',
    stakes: 'Bets from $10',
  },
  {
    game: 'holdem',
    path: '/poker',
    name: "Texas Hold'em",
    tagline: 'No-limit poker for up to six players',
    blurb: 'Win the pot with the best hand or the boldest bet.',
    stakes: 'Blinds from $1/$2',
  },
  {
    game: 'baccarat',
    path: '/baccarat',
    name: 'Baccarat',
    tagline: 'Back the Player or the Banker, and sweat the cards together',
    blurb: 'Two hands, dealt by the rules. Pick the one that comes closer to 9.',
    stakes: 'Bets from $5',
  },
  {
    game: 'roulette',
    path: '/roulette',
    name: 'Roulette',
    tagline: 'The whole table bets on every spin',
    blurb: 'One wheel, one layout, everyone’s chips in their own colour.',
    stakes: 'Chips from $1',
  },
  {
    game: 'craps',
    path: '/craps',
    name: 'Craps',
    tagline: 'The dice go round, and the table wins together',
    blurb: 'Take your turn with the dice. Make the point and the whole table cheers.',
    stakes: 'Line bets from $5',
  },
];

/** How to play slots, in the slots room. */
function SlotsHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Choose a bet from $1 to $50. Nine matching ingredients anywhere on the reels pay.</li>
        <li>Matches fall into the trough. Each cascade adds 1× to the multiplier, up to 12×.</li>
        <li>Golden domes reveal wilds or doubles. Three give 10 free spins with a lasting multiplier. Four or more start Le Grand Buffet at 5×.</li>
      </ol>
      <p class="room-how-note">Six friends can play independently, sharing the progressive jackpot. Select a name to watch their machine.</p>
    </section>
  );
}

/** How to play blackjack, in the blackjack room. */
function BlackjackHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Put down a bet from $10, add optional side bets (Perfect Pairs, Lucky Ladies, Bust It) if you like, and press Deal me in.</li>
        <li>You and the dealer each get two cards. Face cards count 10, aces 1 or 11; beat the dealer without going over 21.</li>
        <li>Hit for another card, Stand to hold, Double for one last card, Split matching ranks, or Surrender half your bet.</li>
        <li>Blackjack pays 3 to 2 and the dealer stands on all 17s.</li>
      </ol>
      <p class="room-how-note">Basic play on the main hand has the best odds. Turn on strategy hints at the table any time with the lightbulb.</p>
    </section>
  );
}

/** How to play Texas Hold'em, in the poker room. */
function HoldemHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Bring up to 100 big blinds from your bankroll to the table. Blinds move clockwise after each hand.</li>
        <li>Everyone gets two hole cards, followed by the flop (three community cards), turn (one) and river (one).</li>
        <li>Check, Call, Bet, Raise or Fold on each street. It's no-limit, so you can push all-in at any time.</li>
        <li>Win with the best five-card hand at showdown, or take the pot uncontested if everyone else folds.</li>
      </ol>
      <p class="room-how-note">You can top up your stack or sit out a hand any time from the table menu.</p>
    </section>
  );
}

/** How to play roulette, in the roulette room. */
function RouletteHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Pick a chip (from $1) and tap any number, split, street, corner, dozen, column, or even-money box on the layout.</li>
        <li>Press Spin when you're done betting. Everyone at the table shares one wheel and one layout in their own chip colour.</li>
        <li>Straight-up numbers pay 35 to 1, splits 17 to 1, corners 8 to 1, dozens and columns 2 to 1, and even-money bets 1 to 1.</li>
      </ol>
      <p class="room-how-note">Single-zero European wheel. Every spin is independent, whatever the recent numbers show.</p>
    </section>
  );
}

/** How a hand of craps goes, in the craps room (docs/craps-plan.md, 5.7). */
function CrapsHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Bet the Pass Line, then the shooter throws. A 7 or 11 wins, and a 2, 3 or 12 loses.</li>
        <li>Any other number becomes the point, and the puck on its box shows ON.</li>
        <li>If the point comes up again before a 7, you win. If a 7 comes first, you lose and the dice move on.</li>
        <li>Once there's a point, you can add odds behind your bet. They pay true odds, so the house has no edge on them.</li>
      </ol>
      <p class="room-how-note">Pass Line with full odds is the best bet on the table. The one-roll bets are the worst. Every throw is independent.</p>
    </section>
  );
}

/** How a round goes, in the baccarat room (docs/baccarat-plan.md, 6.7). */
function BaccaratHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Put chips on Player or Banker, and on Tie or a Pair if you like. Then press Deal.</li>
        <li>The dealer deals two cards to each hand. Tens and faces count 0, aces 1, and a total over 9 keeps only its last digit, so 7 and 8 make 5.</li>
        <li>An 8 or 9 on two cards is a natural and ends the round. Otherwise each hand may take a third card, by fixed rules. Nobody decides anything.</li>
        <li>The hand closer to 9 wins. Player and Banker pay even money and push on a tie. A Banker win with three cards totalling 7 pushes Banker bets.</li>
        <li>Tie pays 8 to 1. Each Pair pays 11 to 1 when that hand's first two cards are the same rank.</li>
      </ol>
      <p class="room-how-note">Banker is the best bet on the table, then Player. Tie and the Pairs are the worst. Every round is independent, whatever the scoreboard shows.</p>
    </section>
  );
}

/** How a toss goes, in the Shoveltoss room (docs/shoveltoss-plan.md). */
function ShovelHow() {
  return (
    <section class="room-how" aria-label="How to play">
      <h2 class="open-title">How to play</h2>
      <ol>
        <li>Put chips on In or Out, and on Stick or Perfect stick if you like. Then press Toss.</li>
        <li>The house throws the shovel over the pit. It lands out of the pit, in it, or stuck blade first in the dirt.</li>
        <li>In pays 4 to 5 and Out pays 6 to 5. A stick counts as in, so In wins on a stick too.</li>
        <li>Stick pays 23 to 1. Perfect stick, standing dead upright, pays 191 to 1 and wins Stick and In as well.</li>
      </ol>
      <p class="room-how-note">In and Out are the best bets on the table. Every toss is independent.</p>
    </section>
  );
}

/** Which room an address is: the entrance (`null`), or a game's. Anything unknown is the entrance. */
export const gameAt = (path: string): GameKind | null => GAMES.find((g) => g.path === path.replace(/\/$/, ''))?.game ?? null;

/** A game's room, to return to when you leave one of its tables. */
export const gamePath = (game: GameKind) => GAMES.find((g) => g.game === game)!.path;

const STAKES_KEY = 'holecard.stakes';

/** The Hold'em stakes you last picked, remembered on this device; the lowest if unreadable. */
function savedStakes(): string {
  try {
    const s = localStorage.getItem(STAKES_KEY);
    return STAKES.find((x) => x.id === s)?.id ?? STAKES[0].id;
  } catch {
    return STAKES[0].id;
  }
}

/**
 * The card backs you've collected, to dress a table you open (docs/casino-plan.md, part 3).
 * Development offers every one, for testing; the server checks the same.
 */
function useCollectedLooks(): LookId[] {
  const [backs, setBacks] = useState<LookId[]>([]);
  useEffect(() => {
    if (import.meta.env.DEV) {
      setBacks([...LOOK_IDS]);
      return;
    }
    void (async () => {
      try {
        const res = await fetch('/api/profile', { headers: { 'x-player-token': playerToken() } });
        const p = (await res.json()) as { backs?: { look: string }[] } | null;
        setBacks(LOOK_IDS.filter((l) => p?.backs?.some((b) => b.look === l)));
      } catch {
        /* no looks offered: the classic table */
      }
    })();
  }, []);
  return backs;
}

/** Pick the look of the table you're opening: the classic table, or a card back you've found. */
function LookPicker({ looks, look, onPick }: { looks: LookId[]; look: string | null; onPick: (l: string | null) => void }) {
  const missing = LOOK_IDS.length - looks.length;
  return (
    <div class="look-picker">
      <span class="stakes-label">Table look</span>
      <div class="look-tiles" role="radiogroup" aria-label="Table look">
        <button type="button" role="radio" aria-checked={look === null} class={`look-tile${look === null ? ' on' : ''}`} onClick={() => onPick(null)} title="Classic">
          <BackTile src="/backs/default.jpg" size={34} />
        </button>
        {looks.map((c) => (
          // You've found these, so they can go by name.
          <button key={c} type="button" role="radio" aria-checked={look === c} class={`look-tile${look === c ? ' on' : ''}`} onClick={() => onPick(c)} title={`${LOOKS[c].name} look`}>
            <BackTile src={lookBack(c)} size={34} />
          </button>
        ))}
      </div>
      {missing > 0 && (
        <span class="look-hint">
          {missing} more {missing === 1 ? 'look' : 'looks'} to find at secret tables
        </span>
      )}
    </div>
  );
}

/** Hold'em's stakes, each with the most you can bring (100 big blinds). */
function StakesPicker({ stakes, onPick }: { stakes: string; onPick: (id: string) => void }) {
  return (
    <div class="stakes-picker" role="radiogroup" aria-label="Stakes">
      <span class="stakes-label">Blinds</span>
      {STAKES.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={s.id === stakes} class={`stack-choice${s.id === stakes ? ' on' : ''}`} onClick={() => onPick(s.id)}>
          {stakesLabel(s)}
          <span class="stakes-buyin">, bring up to ${(s.big * 100).toLocaleString('en-US')}</span>
        </button>
      ))}
    </div>
  );
}

/** Tables listed before the lobby knew games are blackjack. */
const gameOf = (t: TableListing) => t.game ?? 'blackjack';

/** "3 playing at 2 tables", for a game's door and its room. */
function whoIsPlaying(tables: TableListing[] | null, game: GameKind): string | null {
  if (!tables) return null;
  const listed = tables.filter((t) => gameOf(t) === game);
  const people = listed.reduce((n, t) => n + t.people.length, 0);
  if (people === 0) return 'Nobody playing yet';
  return `${people} playing at ${listed.length} ${listed.length === 1 ? 'table' : 'tables'}`;
}

/** A small scene of each game's table: the felt and a few cards, drawn for its door and its room. */
const ART: Record<Exclude<GameKind, 'roulette' | 'craps' | 'shoveltoss' | 'slots'>, Card[]> = {
  blackjack: [
    { id: 'art-a', rank: 'A', suit: 'S' },
    { id: 'art-k', rank: 'K', suit: 'H' },
  ],
  holdem: [
    { id: 'art-fk', rank: 'K', suit: 'S' },
    { id: 'art-f7', rank: '7', suit: 'D' },
    { id: 'art-f2', rank: '2', suit: 'C' },
  ],
  // Player's natural 9 against Banker's 7.
  baccarat: [
    { id: 'art-p9', rank: '9', suit: 'D' },
    { id: 'art-pk', rank: 'K', suit: 'C' },
    { id: 'art-b4', rank: '4', suit: 'S' },
    { id: 'art-b3', rank: '3', suit: 'H' },
  ],
};

export function GameArt({ game }: { game: GameKind }) {
  if (game === 'slots') {
    return (
      <div class="art art-slots" aria-hidden="true">
        <div class="art-felt">
          <div class="art-scene" />
        </div>
      </div>
    );
  }
  if (game === 'shoveltoss') {
    return (
      <div class="art art-shoveltoss" aria-hidden="true">
        <div class="art-felt">
          {/* A still of the 3D pit, made at /shoveltoss-art (ShoveltossArt.tsx). */}
          <div class="art-scene" />
        </div>
      </div>
    );
  }
  if (game === 'craps') {
    return (
      <div class="art art-craps" aria-hidden="true">
        <div class="art-felt">
          <div class="art-dice">
            <Die face={5} size={30} />
            <Die face={2} size={30} />
          </div>
        </div>
      </div>
    );
  }
  if (game === 'roulette') {
    return (
      <div class="art art-roulette" aria-hidden="true">
        <div class="art-felt">
          <div class="art-wheel" />
        </div>
      </div>
    );
  }
  return (
    <div class={`art art-${game}`} aria-hidden="true">
      <div class="art-felt">
        <div class="art-cards">
          {ART[game].map((c, i) => (
            <PlayingCard key={c.id} card={c} style={{ '--i': i }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The leaderboard's scene, as the games' doors have theirs: a podium on the felt, first in the middle. */
export function LeaderboardArt() {
  return (
    <div class="art art-leaderboard" aria-hidden="true">
      <div class="art-felt">
        <div class="art-podium">
          <span class="step second">2</span>
          <span class="step first">1</span>
          <span class="step third">3</span>
        </div>
      </div>
    </div>
  );
}

/** The vault's scene: a round steel door on the felt. */
export function VaultArt() {
  return (
    <div class="art art-vault" aria-hidden="true">
      <div class="art-felt">
        <div class="art-vault-door">
          <span class="art-vault-wheel" />
        </div>
      </div>
    </div>
  );
}

export { navClick };

function OpenTables({
  tables,
  canJoin,
  busy,
  onJoin,
  onNeedName,
}: {
  tables: TableListing[] | null;
  canJoin: boolean;
  busy: boolean;
  onJoin: (code: string) => void;
  /** Join pressed before a name was given: point them at the name field. */
  onNeedName: () => void;
}) {
  if (!tables) return <p class="open-empty">Looking for tables…</p>;
  if (tables.length === 0) return <p class="open-empty">Nobody's at a table right now. Open one and send the link.</p>;
  return (
    <ul class="open-list">
      {tables.map((t) => (
        <li key={t.code} class="open-row">
          <div class="open-main">
            <span class="open-people">
              {t.people.length === 0 && <span class="open-empty-seat">Nobody here yet</span>}
              {t.people.map((p, i) => (
                <span key={i} class="open-person">
                  <NameIcon emoji={p.emoji} />
                  {p.name}
                </span>
              ))}
            </span>
            <span class="open-meta">
              <span class="open-code">{t.code}</span>
              {t.private && <span class="open-private">{isLookId(t.theme) ? LOOKS[t.theme].name : 'private'}</span>}
              {t.themed && <span class="open-private">Themed table</span>}
              {t.stakes && <span class="open-private">{t.stakes}</span>}
              {/* The rest as plain words: "2 seats open, 3 🤖, in a hand". */}
              <span class="open-facts">
                {[t.open === 0 ? 'full' : `${t.open} ${t.open === 1 ? 'seat' : 'seats'} open`, t.npcs > 0 && `${t.npcs} 🤖`, t.playing && 'in a hand']
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </span>
          </div>
          <button type="button" class="btn ghost small" disabled={busy || t.open === 0} onClick={() => (canJoin ? onJoin(t.code) : onNeedName())}>
            {t.open === 0 ? 'Full' : 'Join'}
          </button>
        </li>
      ))}
    </ul>
  );
}

function NameField({
  name,
  onName,
  emoji,
  onEmoji,
  inputRef,
  nudge,
  autoFocus,
  edit,
}: {
  name: string;
  onName: (n: string) => void;
  emoji: string | null;
  onEmoji: (e: string | null) => void;
  inputRef?: preact.RefObject<HTMLInputElement | null>;
  nudge?: boolean;
  autoFocus?: boolean;
  /** Changing a name you already have: Save and Cancel buttons (Enter and Escape too). */
  edit?: { onSave: () => void; onCancel: () => void; busy: boolean; error: string | null };
}) {
  return (
    <div class={`field${nudge ? ' nudge' : ''}`}>
      <label for="lobby-name">Username</label>
      <div class="name-row">
        <IconPicker value={emoji} onChange={onEmoji} />
        <input
          id="lobby-name"
          ref={inputRef}
          value={name}
          onInput={(e) => onName(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (!edit) return;
            if (e.key === 'Enter') edit.onSave();
            if (e.key === 'Escape') edit.onCancel();
          }}
          maxLength={18}
          autoComplete="nickname"
          placeholder="How the table sees you"
          autoFocus={autoFocus}
          required
        />
        {edit && (
          <>
            <button type="button" class="btn primary small name-btn" onClick={edit.onSave} disabled={edit.busy}>
              {edit.busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" class="btn ghost small name-btn" onClick={edit.onCancel} disabled={edit.busy}>
              Cancel
            </button>
          </>
        )}
      </div>
      {edit?.error && <span class="field-hint">{edit.error}</span>}
      {nudge && <span class="field-hint">Pick a name first, then choose your table.</span>}
    </div>
  );
}

/**
 * The links at the foot of the page; the entrance and the game rooms have the profile as a button at
 * the top instead, and the entrance the leaderboard as a door.
 */
export function LobbyLinks({ profile = true, leaderboard = true }: { profile?: boolean; leaderboard?: boolean }) {
  const go = useNavigate();
  return (
    <footer class="lobby-foot">
      {(profile || leaderboard) && (
        <div class="lobby-links">
          {leaderboard && (
            <a class="btn ghost small" href="/leaderboard" onClick={navClick('/leaderboard', go)}>
              <Trophy size={15} aria-hidden="true" />
              Leaderboard
            </a>
          )}
          {profile && (
            <a class="btn ghost small" href="/profile" onClick={navClick('/profile', go)}>
              <UserRound size={15} aria-hidden="true" />
              Profile
            </a>
          )}
        </div>
      )}
      <p class="lobby-version">
        Version {__APP_VERSION__}
        {__APP_COMMIT__ ? ` (${__APP_COMMIT__})` : ''}
      </p>
    </footer>
  );
}

function LobbyError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p class="lobby-error" role="alert">
      {error}
    </p>
  );
}

/** The way in: a door for each game, and a code for a table you've been told about. */
function Entrance({
  tables,
  jackpot,
  busy,
  error,
  go,
  onCode,
}: {
  tables: TableListing[] | null;
  jackpot: JackpotView | null;
  busy: boolean;
  error: string | null;
  go: (path: string) => void;
  onCode: (code: string) => void;
}) {
  const [code, setCode] = useState('');
  return (
    <>
      <PageBar home={null} title="buddies.casino" go={go} />
      <main class="floor">
        <header class="floor-head">
          <h1 class="wordmark">buddies.casino</h1>
          <p class="lede">bet hard. win it back</p>
        </header>

        {/* The leaderboard and the Vault, two square doors side by side over the games. */}
        <div class="floor-extras">
          <a class="door" href="/leaderboard" onClick={navClick('/leaderboard', go)}>
            <LeaderboardArt />
            <span class="door-text">
              <span class="door-name">Leaderboard</span>
            </span>
          </a>
          <div class="door door-soon">
            <div class="door-art">
              <VaultArt />
              <span class="door-soon-badge">Coming soon</span>
            </div>
            <span class="door-text">
              <span class="door-name">The Vault</span>
            </span>
          </div>
        </div>

        <TodayCard />

        <nav class="doors" aria-label="Games">
          {GAMES.map((g) => (
            <a key={g.game} class="door" href={g.path} onClick={navClick(g.path, go)}>
              <GameArt game={g.game} />
              <span class="door-text">
                <span class="door-name">
                  {g.name}
                  {g.exclusive && (
                    <span class="door-exclusive">
                      <Sparkles size={12} aria-hidden="true" />
                      Buddies Exclusive
                    </span>
                  )}
                </span>
                <span class="door-tagline">{g.tagline}</span>
                {/* What it costs, then who's playing on a line of its own (held open until the tables load, so the door doesn't grow). */}
                <span class="door-meta">
                  {g.stakes}
                  {g.game === 'slots' && jackpot ? (
                    <>
                      {' · '}
                      <span class="door-jackpot">Jackpot {money(jackpot.amount)}</span>
                    </>
                  ) : null}
                </span>
                <span class="door-meta door-playing">{tables ? whoIsPlaying(tables, g.game) : '\u00a0'}</span>
              </span>
            </a>
          ))}
        </nav>

        <form
          class="lobby-join floor-code"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 4) onCode(code);
          }}
        >
          <label class="field inline">
            <span>Have a table code?</span>
            <input
              value={code}
              onInput={(e) => setCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              maxLength={4}
              placeholder="ABCD"
              class="code-input"
              aria-label="Table code"
            />
          </label>
          <button class="btn ghost" disabled={code.length !== 4 || busy}>
            {busy ? 'Finding it…' : 'Join table'}
          </button>
        </form>
        <LobbyError error={error} />

        <LobbyLinks profile={false} leaderboard={false} />
      </main>
    </>
  );
}

/** A game's room: what it is, who's playing it, and opening your own table. */
function GameRoom({
  info,
  tables,
  jackpot,
  name,
  onName,
  emoji,
  onEmoji,
  busy,
  error,
  go,
  onJoin,
}: {
  info: GameInfo;
  tables: TableListing[] | null;
  jackpot: JackpotView | null;
  name: string;
  onName: (n: string) => void;
  emoji: string | null;
  onEmoji: (e: string | null) => void;
  busy: boolean;
  error: string | null;
  go: (path: string) => void;
  onJoin: (name: string, code?: string, game?: GameKind, stakes?: string, look?: string | null) => void;
}) {
  const [stakes, setStakes] = useState(savedStakes);
  const looks = useCollectedLooks();
  // The look of a table you open; a back you no longer have falls back to the classic table.
  const [chosenLook, setLook] = useState<string | null>(null);
  const look = chosenLook && looks.includes(chosenLook as LookId) ? chosenLook : null;
  const [nudge, setNudge] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const trimmed = name.trim();
  const holdem = info.game === 'holdem';
  const listed = tables && tables.filter((t) => gameOf(t) === info.game);
  const playing = whoIsPlaying(tables, info.game);

  const pickStakes = (id: string) => {
    setStakes(id);
    try {
      localStorage.setItem(STAKES_KEY, id);
    } catch {
      /* per-viewer convenience only */
    }
  };
  const stakesName = stakesLabel(STAKES.find((s) => s.id === stakes) ?? STAKES[0]);

  // Your username shows as one line ("Playing as …"); the field opens when you ask to change it
  // (or, should there somehow be no name, when you try to play without one).
  const [editingName, setEditingName] = useState(() => !name.trim());
  // While changing a saved name: what it was, for Cancel; and saving's progress.
  const [before, setBefore] = useState<{ name: string; emoji: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const startEdit = () => {
    setBefore({ name, emoji });
    setSaveError(null);
    setEditingName(true);
  };
  const cancelEdit = () => {
    if (before) {
      onName(before.name);
      onEmoji(before.emoji);
    }
    setBefore(null);
    setSaveError(null);
    setEditingName(false);
  };
  const saveEdit = async () => {
    const clean = trimmed.replace(/\s+/g, ' ');
    if (!clean) return setSaveError('Enter a name.');
    setSaving(true);
    setSaveError(null);
    try {
      await saveNameAndIcon(clean, emoji);
      onName(clean);
      setBefore(null);
      setEditingName(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const needName = () => {
    setNudge(true);
    setEditingName(true);
    // The field may only just be opening: focus it once it's there.
    requestAnimationFrame(() => {
      nameInput.current?.focus();
      nameInput.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
  useEffect(() => {
    if (trimmed) setNudge(false);
  }, [trimmed]);

  const open = (e: Event) => {
    e.preventDefault();
    if (!trimmed) return needName();
    onJoin(trimmed, undefined, info.game, holdem ? stakes : undefined, look);
  };

  return (
    <>
      <PageBar home="button" title={info.name} go={go} />
      <main class={`room-page room-${info.game}`}>
        <header class="room-head">
          <GameArt game={info.game} />
          <div class="room-intro">
            <h1 class="wordmark">{info.name}</h1>
            <p class="lede">{info.blurb}</p>
            {info.game === 'slots' && jackpot && (
              <div class="room-jackpot" aria-label={`Progressive jackpot ${money(jackpot.amount)}`}>
                <span class="room-jackpot-main">
                  <Trophy size={16} aria-hidden="true" />
                  <span class="room-jackpot-label">Progressive Jackpot</span>
                  <strong class="room-jackpot-amount">{money(jackpot.amount)}</strong>
                </span>
                {jackpot.last && (
                  <span class="room-jackpot-last">
                    Last won by {jackpot.last.name} ({money(jackpot.last.amount)})
                  </span>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Over the tables: who you'll sit down as. (Your bankroll is in the bar at the top.) */}
        <div class="room-you">
          <div class={`room-name${editingName ? ' editing' : ''}`}>
            {editingName ? (
              <NameField
                name={name}
                onName={onName}
                emoji={emoji}
                onEmoji={onEmoji}
                inputRef={nameInput}
                nudge={nudge}
                autoFocus={!!before}
                edit={before ? { onSave: () => void saveEdit(), onCancel: cancelEdit, busy: saving, error: saveError } : undefined}
              />
            ) : (
              <p class="room-playing-as">
                Playing as{' '}
                <strong>
                  <NameIcon emoji={emoji} />
                  {trimmed}
                </strong>
                <button type="button" class="room-change" onClick={startEdit} aria-label="Change your name" title="Change your name">
                  <Pencil size={12} aria-hidden="true" />
                </button>
              </p>
            )}
          </div>
        </div>

        <div class="room-body">
          <section class="room-tables" aria-labelledby="room-tables-title">
            <div class="room-section-head">
              <h2 id="room-tables-title" class="open-title">
                Pick a table
              </h2>
              {playing && <span class="room-count">{playing}</span>}
            </div>
            <OpenTables tables={listed} canJoin={!!trimmed} busy={busy} onJoin={(c) => onJoin(trimmed, c)} onNeedName={needName} />
          </section>

          <form class="room-open" onSubmit={open}>
            <h2 class="open-title">Open your own</h2>
            <p class="room-open-copy">A fresh table with its own code. Anyone with the link can sit down.</p>
            {holdem && <StakesPicker stakes={stakes} onPick={pickStakes} />}
            {info.game !== 'slots' && <LookPicker looks={looks} look={look} onPick={setLook} />}
            <button class="btn primary large" disabled={busy}>
              {busy ? 'Finding your seat…' : info.game === 'slots' ? 'Open a slots table' : holdem ? `Open a ${stakesName} table` : `Open a ${info.game === 'shoveltoss' ? info.name : info.name.toLowerCase()} table`}
            </button>
            <LobbyError error={error} />
          </form>

          {/* The game's rules, after the tables and Open your own: under the tables on a wide screen, last on a phone. */}
          {info.game === 'slots' && <SlotsHow />}
          {info.game === 'blackjack' && <BlackjackHow />}
          {info.game === 'holdem' && <HoldemHow />}
          {info.game === 'roulette' && <RouletteHow />}
          {info.game === 'craps' && <CrapsHow />}
          {info.game === 'shoveltoss' && <ShovelHow />}
          {info.game === 'baccarat' && <BaccaratHow />}
        </div>

        <LobbyLinks profile={false} />
      </main>
    </>
  );
}

const HERO: Card[] = [
  { id: 'hero-a', rank: 'A', suit: 'S' },
  { id: 'hero-k', rank: 'K', suit: 'H' },
];

/** An invite link: you sit down as your username, straight away once you've picked one. */
function Invite({
  code,
  name,
  emoji,
  busy,
  error,
  go,
  onJoin,
}: {
  code: string;
  name: string;
  emoji: string | null;
  busy: boolean;
  error: string | null;
  go: (path: string) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const trimmed = name.trim();
  return (
    <>
      <PageBar home="button" go={go} />
      <main class="lobby">
        <div class="lobby-hero" aria-hidden="true">
          <div class="hero-cards">
            {HERO.map((c, i) => (
              <PlayingCard key={c.id} card={c} style={{ '--i': i }} />
            ))}
          </div>
        </div>

        <div class="lobby-copy">
          <h1 class="wordmark">buddies.casino</h1>
          <p class="lede">You've been invited to table {code}.</p>

          <form
            class="lobby-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (trimmed) onJoin(trimmed, code);
            }}
          >
            {trimmed && (
              <p class="room-playing-as invite-playing-as">
                Playing as{' '}
                <strong>
                  <NameIcon emoji={emoji} />
                  {trimmed}
                </strong>
              </p>
            )}
            <button class="btn primary large" disabled={!trimmed || busy}>
              {busy ? 'Finding your seat…' : `Sit down at ${code}`}
            </button>
          </form>
          <LobbyError error={error} />

          <a class="lobby-leaders" href="/" onClick={navClick('/', go)}>
            ← See every game
          </a>
          <LobbyLinks profile={false} />
        </div>
      </main>
    </>
  );
}

export function Lobby({
  path,
  code,
  initialName,
  busy,
  error,
  go,
  onJoin,
  emoji,
  onEmoji,
}: {
  /** The address being shown: the entrance, a game's room, or an invite. */
  path: string;
  code: string | null;
  initialName: string;
  busy: boolean;
  error: string | null;
  go: (path: string) => void;
  onJoin: (name: string, code?: string, game?: GameKind, stakes?: string, look?: string | null) => void;
  emoji: string | null;
  onEmoji: (e: string | null) => void;
}) {
  // Your name follows you from room to room before you've sat down anywhere.
  const [name, setName] = useState(initialName);
  const game = code ? null : gameAt(path);
  const info = game && GAMES.find((g) => g.game === game)!;
  // The list is for people arriving at the front door; an invite link goes straight to its table.
  const tables = useOpenTables(!code);
  const jackpot = useSlotsJackpot(!code && (!info || info.game === 'slots'));

  useEffect(() => {
    document.title = info ? `${info.name} | buddies.casino` : 'buddies.casino';
  }, [info]);

  const page = code ? (
    <Invite code={code} name={name} emoji={emoji} busy={busy} error={error} go={go} onJoin={onJoin} />
  ) : info ? (
    <GameRoom
      key={info.game}
      info={info}
      tables={tables}
      jackpot={jackpot}
      name={name}
      onName={setName}
      emoji={emoji}
      onEmoji={onEmoji}
      busy={busy}
      error={error}
      go={go}
      onJoin={onJoin}
    />
  ) : (
    <Entrance
      tables={tables}
      jackpot={jackpot}
      busy={busy}
      error={error}
      go={go}
      // A code with a name joins straight away; without one, the invite page asks for it.
      onCode={(c) => (name.trim() ? onJoin(name.trim(), c) : go(`/t/${c}`))}
    />
  );
  return page;
}
