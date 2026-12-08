import { useEffect, useState } from 'preact/hooks';
import type { Card, TableListing } from '../../shared/types.ts';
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

function OpenTables({ tables, canJoin, busy, onJoin }: { tables: TableListing[] | null; canJoin: boolean; busy: boolean; onJoin: (code: string) => void }) {
  if (!tables) return null;
  return (
    <section class="open-tables" aria-label="Open tables">
      <h2 class="open-title">Open tables</h2>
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
  onJoin: (name: string, code?: string) => void;
  emoji: string | null;
  onEmoji: (e: string | null) => void;
}) {
  const [name, setName] = useState(initialName);
  const [joinCode, setJoinCode] = useState('');
  const trimmed = name.trim();
  // The list is for people arriving at the front door; an invite link goes straight to its table.
  const tables = useOpenTables(!code);

  const submit = (e: Event, withCode?: string) => {
    e.preventDefault();
    if (!trimmed) return;
    onJoin(trimmed, withCode);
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
        <h1 class="wordmark">BLKJK</h1>
        <p class="lede">
          {code
            ? `You've been invited to table ${code}. Pick a name and take a seat.`
            : 'Blackjack for up to five friends. Open a table and send the link.'}
        </p>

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
            {busy ? 'Finding your seat…' : code ? `Sit down at ${code}` : 'Open a new table'}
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

        {!code && <OpenTables tables={tables} canJoin={!!trimmed} busy={busy} onJoin={(c) => onJoin(trimmed, c)} />}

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
