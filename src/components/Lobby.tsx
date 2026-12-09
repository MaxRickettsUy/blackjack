import { useEffect, useState } from 'preact/hooks';
import type { Card, GameKind, TableListing } from '../../shared/types.ts';
import { STAKES, stakesLabel } from '../../shared/holdem.ts';
import { THEME_CODES, type ThemeCode, themeBack } from '../../shared/themes.ts';
import { playerToken } from '../net.ts';
import { BackTile } from './Profile.tsx';
import { PlayingCard } from './Card.tsx';
import { THEMES, isThemeCode } from '../../shared/themes.ts';
import { IconPicker, NameIcon } from './Emoji.tsx';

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

/**
 * The casino's games, as the lobby offers them (docs/casino-plan.md, 1.6). A game that isn't
 * `open` shows as coming soon and can't be picked.
 */
const GAMES: { game: GameKind; name: string; blurb: string; stakes: string; open: boolean }[] = [
  { game: 'blackjack', name: 'Blackjack', blurb: 'Up to five friends against the dealer', stakes: 'Bets from $10', open: true },
  { game: 'holdem', name: "Texas Hold'em", blurb: 'No-limit poker, six seats, friends against each other', stakes: 'Blinds from $1/$2', open: true },
];

const GAME_KEY = 'holecard.game';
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
function useCollectedLooks(): ThemeCode[] {
  const [backs, setBacks] = useState<ThemeCode[]>([]);
  useEffect(() => {
    if (import.meta.env.DEV) {
      setBacks([...THEME_CODES]);
      return;
    }
    void (async () => {
      try {
        const res = await fetch('/api/profile', { headers: { 'x-player-token': playerToken() } });
        const p = (await res.json()) as { backs?: string[] } | null;
        setBacks(THEME_CODES.filter((c) => p?.backs?.includes(c)));
      } catch {
        /* no looks offered: the classic table */
      }
    })();
  }, []);
  return backs;
}

/** Pick the look of the table you're opening: the classic table, or a card back you've found. */
function LookPicker({ looks, look, onPick }: { looks: ThemeCode[]; look: string | null; onPick: (l: string | null) => void }) {
  const missing = THEME_CODES.length - looks.length;
  return (
    <div class="look-picker">
      <span class="stakes-label">Table look</span>
      <div class="look-tiles" role="radiogroup" aria-label="Table look">
        <button type="button" role="radio" aria-checked={look === null} class={`look-tile${look === null ? ' on' : ''}`} onClick={() => onPick(null)} title="Classic">
          <BackTile src="/backs/default.jpg" size={34} />
        </button>
        {looks.map((c) => (
          // You've found these, so they can go by name.
          <button key={c} type="button" role="radio" aria-checked={look === c} class={`look-tile${look === c ? ' on' : ''}`} onClick={() => onPick(c)} title={`${THEMES[c].name} look`}>
            <BackTile src={themeBack(c)} size={34} />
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
          <span class="stakes-buyin"> · up to ${(s.big * 100).toLocaleString('en-US')}</span>
        </button>
      ))}
    </div>
  );
}

/** The game you last picked, remembered on this device: a convenience, so blackjack if unreadable. */
function savedGame(): GameKind {
  try {
    const g = localStorage.getItem(GAME_KEY);
    return GAMES.find((x) => x.game === g && x.open)?.game ?? 'blackjack';
  } catch {
    return 'blackjack';
  }
}

/** Tables listed before the lobby knew games are blackjack. */
const gameOf = (t: TableListing) => t.game ?? 'blackjack';

/** Pick a game: each card shows who's playing it right now. */
function GamePicker({ game, tables, onPick }: { game: GameKind; tables: TableListing[] | null; onPick: (g: GameKind) => void }) {
  return (
    <div class="game-picker" role="radiogroup" aria-label="Game">
      {GAMES.map((g) => {
        const listed = (tables ?? []).filter((t) => gameOf(t) === g.game);
        const people = listed.reduce((n, t) => n + t.people.length, 0);
        const on = g.game === game;
        return (
          <button
            key={g.game}
            type="button"
            role="radio"
            aria-checked={on}
            class={`game-card${on ? ' on' : ''}${g.open ? '' : ' soon'}`}
            disabled={!g.open}
            onClick={() => onPick(g.game)}
          >
            <span class="game-name">
              {g.name}
              {!g.open && <span class="game-soon">Coming soon</span>}
            </span>
            <span class="game-blurb">{g.blurb}</span>
            <span class="game-meta">
              {g.stakes}
              {g.open &&
                tables &&
                (people > 0
                  ? ` · ${people} playing at ${listed.length} ${listed.length === 1 ? 'table' : 'tables'}`
                  : ' · nobody playing yet')}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OpenTables({
  tables,
  title,
  canJoin,
  busy,
  onJoin,
}: {
  tables: TableListing[] | null;
  title: string;
  canJoin: boolean;
  busy: boolean;
  onJoin: (code: string) => void;
}) {
  if (!tables) return null;
  return (
    <section class="open-tables" aria-label={title}>
      <h2 class="open-title">{title}</h2>
      {tables.length === 0 ? (
        <p class="open-empty">Nobody's playing right now. Open a table and others can join you.</p>
      ) : (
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
                  {t.private && (
                    <span class="open-private">{t.theme && isThemeCode(t.theme) ? THEMES[t.theme].name : 'private'}</span>
                  )}
                  {t.themed && <span class="open-private">Themed table</span>}
                  {t.stakes && <span class="open-private">{t.stakes}</span>}
                  {t.npcs > 0 && ` · ${t.npcs} 🤖`}
                  {` · ${t.open === 0 ? 'full' : `${t.open} ${t.open === 1 ? 'seat' : 'seats'} open`}`}
                  {t.playing && ' · in a hand'}
                </span>
              </div>
              <button
                type="button"
                class="btn ghost small"
                disabled={!canJoin || busy || t.open === 0}
                onClick={() => onJoin(t.code)}
                title={canJoin ? undefined : 'Enter your name first'}
              >
                Join
              </button>
            </li>
          ))}
        </ul>
      )}
      {!canJoin && tables.length > 0 && <p class="open-empty">Enter your name above to join one.</p>}
    </section>
  );
}

const HERO: Card[] = [
  { id: 'hero-a', rank: 'A', suit: 'S' },
  { id: 'hero-k', rank: 'K', suit: 'H' },
];

export function Lobby({
  code,
  initialName,
  busy,
  error,
  onJoin,
  emoji,
  onEmoji,
}: {
  code: string | null;
  initialName: string;
  busy: boolean;
  error: string | null;
  onJoin: (name: string, code?: string, game?: GameKind, stakes?: string, look?: string | null) => void;
  emoji: string | null;
  onEmoji: (e: string | null) => void;
}) {
  const [name, setName] = useState(initialName);
  const [joinCode, setJoinCode] = useState('');
  const [game, setGame] = useState<GameKind>(savedGame);
  const [stakes, setStakes] = useState(savedStakes);
  const looks = useCollectedLooks();
  // The look of a table you open; a back you no longer have falls back to the classic table.
  const [chosenLook, setLook] = useState<string | null>(null);
  const look = chosenLook && looks.includes(chosenLook as ThemeCode) ? chosenLook : null;
  const trimmed = name.trim();
  // The list is for people arriving at the front door; an invite link goes straight to its table.
  const tables = useOpenTables(!code);
  const chosen = GAMES.find((g) => g.game === game)!;

  const pick = (g: GameKind) => {
    setGame(g);
    try {
      localStorage.setItem(GAME_KEY, g);
    } catch {
      /* per-viewer convenience only */
    }
  };
  const pickStakes = (id: string) => {
    setStakes(id);
    try {
      localStorage.setItem(STAKES_KEY, id);
    } catch {
      /* per-viewer convenience only */
    }
  };
  const stakesName = stakesLabel(STAKES.find((s) => s.id === stakes) ?? STAKES[0]);

  const submit = (e: Event, withCode?: string) => {
    e.preventDefault();
    if (!trimmed) return;
    // A code joins that table, whatever it plays; otherwise a new table of the chosen game.
    onJoin(trimmed, withCode, withCode ? undefined : game, withCode || game !== 'holdem' ? undefined : stakes, withCode ? null : look);
  };

  return (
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
        <p class="lede">
          {code
            ? `You've been invited to table ${code}. Pick a name and take a seat.`
            : 'Card games with your friends. Pick a game, open a table and send the link.'}
        </p>

        {!code && <GamePicker game={game} tables={tables} onPick={pick} />}
        {!code && game === 'holdem' && <StakesPicker stakes={stakes} onPick={pickStakes} />}
        {!code && <LookPicker looks={looks} look={look} onPick={setLook} />}

        <form class="lobby-form" onSubmit={(e) => submit(e, code ?? undefined)}>
          <div class="field">
            <label for="lobby-name">Your name</label>
            <div class="name-row">
              <IconPicker value={emoji} onChange={onEmoji} />
              <input
                id="lobby-name"
                value={name}
                onInput={(e) => setName(e.currentTarget.value)}
                maxLength={18}
                autoComplete="nickname"
                placeholder="How the table sees you"
                autoFocus
                required
              />
            </div>
          </div>
          <button class="btn primary large" disabled={!trimmed || busy}>
            {busy
              ? 'Finding your seat…'
              : code
                ? `Sit down at ${code}`
                : game === 'holdem'
                  ? `Open a ${stakesName} Hold'em table`
                  : `Open a ${chosen.name.toLowerCase()} table`}
          </button>
        </form>

        {!code && (
          <form class="lobby-join" onSubmit={(e) => submit(e, joinCode.trim().toUpperCase())}>
            <label class="field inline">
              <span>Have a code?</span>
              <input
                value={joinCode}
                onInput={(e) => setJoinCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                maxLength={4}
                placeholder="ABCD"
                class="code-input"
                aria-label="Table code"
              />
            </label>
            <button class="btn ghost" disabled={!trimmed || joinCode.length !== 4 || busy}>
              Join table
            </button>
          </form>
        )}

        {error && (
          <p class="lobby-error" role="alert">
            {error}
          </p>
        )}

        {!code && (
          <OpenTables
            tables={tables && tables.filter((t) => gameOf(t) === game)}
            title={`Open ${chosen.name.toLowerCase()} tables`}
            canJoin={!!trimmed}
            busy={busy}
            onJoin={(c) => onJoin(trimmed, c)}
          />
        )}

        <div class="lobby-links">
          <a class="lobby-leaders" href="/leaderboard">
            See the leaderboard →
          </a>
          <a class="lobby-leaders" href="/profile">
            Your profile &amp; card backs →
          </a>
        </div>

        <footer class="lobby-version">Version {__APP_VERSION__}</footer>
      </div>
    </main>
  );
}
