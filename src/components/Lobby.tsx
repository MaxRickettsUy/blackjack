import { useState } from 'preact/hooks';
import type { Card } from '../../shared/types.ts';
import { PlayingCard } from './Card.tsx';
import { IconPicker } from './Emoji.tsx';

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
            : 'Blackjack for up to five friends, each playing from their own bankroll. Open a table and send the link.'}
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

        <p class="lobby-rules">
          Everyone starts with $1,000. Six decks, dealer stands on all 17s, blackjack pays 3 to 2. Your bankroll stays with you
          between rounds and when you come back to the table.
        </p>
        <a class="lobby-leaders" href="/leaderboard">
          See the leaderboard →
        </a>
      </div>
    </main>
  );
}
