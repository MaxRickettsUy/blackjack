import { ArrowLeft, Pencil, Play } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { THEMES, THEME_CODES, isThemeCode, themeBack } from '../../shared/themes.ts';
import type { Profile } from '../../shared/types.ts';
import { money } from '../format.ts';
import { lastTable, playerToken, saveNameAndIcon, savedEmoji, savedName } from '../net.ts';
import { IconPicker, NameIcon } from './Emoji.tsx';

/** A card back on its own, framed like the cards at the table. */
export function BackTile({ src, locked, size }: { src: string; locked?: boolean; size: number }) {
  return (
    <span class={`back-tile${locked ? ' locked' : ''}`} style={{ width: `${size}px`, height: `${size * 1.405}px`, '--u': `${size / 84}px` }}>
      {locked ? <span class="back-lock">?</span> : <span class="back-art" style={{ backgroundImage: `url(${src})` }} />}
    </span>
  );
}

/** Closes an overlay on Escape. */
function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
}

/**
 * The reward for finding a secret themed table: its card back rises into view with a glow, and
 * it's now in your collection.
 */
export function UnlockPopup({
  theme,
  reward,
  kicker,
  onClose,
  onViewCollection,
}: {
  theme: string;
  reward: number;
  /** Why the house gave it to you ("Merry Christmas"), when you didn't find it yourself. */
  kicker?: string;
  onClose: () => void;
  onViewCollection: () => void;
}) {
  useEscape(true, onClose);
  if (!isThemeCode(theme)) return null;
  return (
    <div class="overlay unlock" role="dialog" aria-modal="true" aria-labelledby="unlock-title" onClick={onClose}>
      <div class="unlock-card" onClick={(e) => e.stopPropagation()}>
        <div class="unlock-art">
          <span class="unlock-rays" aria-hidden="true" />
          <BackTile src={themeBack(theme)} size={150} />
        </div>
        <p class="unlock-kicker">{kicker ?? 'Secret table found'}</p>
        <h2 id="unlock-title" class="unlock-title">{THEMES[theme].name}</h2>
        <p class="unlock-text">{kicker ? 'A gift from the house: its card back is now in your collection.' : 'Its card back is now in your collection.'}</p>
        {reward > 0 && <p class="unlock-reward">+{money(reward)} in your bankroll</p>}
        <div class="unlock-actions">
          <button type="button" class="btn ghost" onClick={onViewCollection}>
            View collection
          </button>
          <button type="button" class="btn primary" onClick={onClose} autoFocus>
            Play
          </button>
        </div>
      </div>
    </div>
  );
}

/** Your profile, fetched with your player token; `refresh` refetches (e.g. when a tab opens). */
function useProfile(active: boolean) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  useEffect(() => {
    if (!active) return;
    fetch('/api/profile', { headers: { 'x-player-token': playerToken() } })
      .then((r) => (r.ok ? r.json() : null))
      .then((p: Profile | null) => setProfile(p))
      .catch(() => setProfile(null));
  }, [active]);
  return [profile, setProfile] as const;
}

/**
 * Your name and icon as a heading, with an Edit button that turns it into a form. Saving keeps
 * them on this device for the next time you sit down, and (once you have a profile) saves them
 * to it, which renames you on the leaderboard and at any table you're sitting at.
 */
function NameHeading({
  heading: Heading,
  name,
  emoji,
  onSaved,
}: {
  heading: 'h1' | 'h2';
  name: string;
  emoji: string | null;
  onSaved: (p: Profile | null, name: string, emoji: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [icon, setIcon] = useState(emoji);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    setDraft(name);
    setIcon(emoji);
    setError(null);
    setEditing(true);
  };
  const save = async (e: Event) => {
    e.preventDefault();
    const clean = draft.trim().replace(/\s+/g, ' ');
    if (!clean) return setError('Enter a name.');
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveNameAndIcon(clean, icon), clean, icon);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <div class="profile-name-row">
        <Heading class="profile-name">
          <NameIcon emoji={emoji} />
          {name || 'Your profile'}
        </Heading>
        {/* The same pencil as beside "Playing as" in the game rooms. */}
        <button type="button" class="room-change profile-name-change" onClick={start} aria-label={name ? 'Change your name' : 'Set your name'} title={name ? 'Change your name' : 'Set your name'}>
          <Pencil size={16} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <form class="field profile-name-edit" onSubmit={save}>
      <label for="profile-name">Your name</label>
      <div class="name-row">
        <IconPicker value={icon} onChange={setIcon} />
        <input
          id="profile-name"
          value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)}
          maxLength={18}
          autoComplete="nickname"
          placeholder="How the table sees you"
          autoFocus
          required
        />
        <button class="btn primary small" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" class="btn ghost small" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
      {error && <span class="field-hint">{error}</span>}
    </form>
  );
}

/**
 * Your name, bankroll, stats and card back collection, with the development-only reset. Shared by
 * the /profile page and the menu's Profile tab; `heading` sets the name's level for each.
 */
function ProfileDetails({
  profile,
  setProfile,
  heading: Heading,
  tile,
}: {
  profile: Profile | null | undefined;
  setProfile: (p: Profile) => void;
  heading: 'h1' | 'h2';
  tile: number;
}) {
  // Before you've sat down there's no profile on the server, but a name and icon you've set are
  // kept on this device; they're shown (and edited) from there.
  const [local, setLocal] = useState({ name: savedName(), emoji: savedEmoji() });
  const onSaved = (p: Profile | null, name: string, emoji: string | null) => {
    setLocal({ name, emoji });
    if (p) setProfile(p);
  };
  const reset = async (what: 'collection' | 'everything' | 'broke') => {
    if (what === 'everything' && !window.confirm('Reset your bankroll, stats and collection?')) return;
    const res = await fetch(`/api/dev/reset?what=${what}`, { method: 'POST', headers: { 'x-player-token': playerToken() } });
    if (res.ok) setProfile((await res.json()) as Profile);
  };
  const found = profile?.backs.filter(isThemeCode) ?? [];
  const winRate = profile && profile.stats.hands ? Math.round((profile.stats.won / profile.stats.hands) * 100) : null;

  return (
    <div class="profile">
      {profile === undefined ? (
        <p class="profile-note">Loading…</p>
      ) : profile === null ? (
        <>
          <NameHeading heading={Heading} name={local.name} emoji={local.emoji} onSaved={onSaved} />
          <p class="profile-note">Sit down at a table to start your bankroll and your collection.</p>
        </>
      ) : (
        <>
          <NameHeading heading={Heading} name={profile.name ?? local.name} emoji={profile.emoji} onSaved={onSaved} />
          {/* Your public ID: tells you apart from anyone else with your name. Safe to share. */}
          <p class="profile-id">
            Player ID <span class="profile-id-code">{profile.id}</span>
          </p>
          <div class="profile-money">
            <span class="profile-bank">{money(profile.total)}</span>
            <span class={`profile-profit ${profile.profit > 0 ? 'up' : profile.profit < 0 ? 'down' : ''}`}>
              {money(profile.profit, { sign: true })} all time
            </span>
          </div>
          <p class="profile-stats">
            {profile.stats.hands.toLocaleString()} {profile.stats.hands === 1 ? 'hand' : 'hands'}
            {winRate !== null && <>, {winRate}% won</>}
            {profile.stats.blackjacks > 0 && <>, {profile.stats.blackjacks} blackjack{profile.stats.blackjacks > 1 ? 's' : ''}</>}
            {profile.stats.rebuys > 0 && <>, {profile.stats.rebuys} buyback{profile.stats.rebuys > 1 ? 's' : ''}</>}, best {money(profile.stats.peak)}
          </p>
          {/* Hold'em, once you've played: hands, pots won, the biggest, and your net. */}
          {profile.holdem && profile.holdem.hands > 0 && (
            <p class="profile-stats">
              Hold'em: {profile.holdem.hands.toLocaleString()} {profile.holdem.hands === 1 ? 'hand' : 'hands'}, {profile.holdem.won} {profile.holdem.won === 1 ? 'pot' : 'pots'} won
              {profile.holdem.biggestPot > 0 && <>, biggest {money(profile.holdem.biggestPot)}</>},{' '}
              <span class={profile.holdem.net > 0 ? 'up' : profile.holdem.net < 0 ? 'down' : ''}>{money(profile.holdem.net, { sign: true })}</span>
            </p>
          )}
          {/* Roulette, once you've played: spins, how many came out ahead, the best one, and your net. */}
          {profile.roulette && profile.roulette.spins > 0 && (
            <p class="profile-stats">
              Roulette: {profile.roulette.spins.toLocaleString()} {profile.roulette.spins === 1 ? 'spin' : 'spins'}, {profile.roulette.won} won
              {profile.roulette.biggestWin > 0 && <>, best {money(profile.roulette.biggestWin, { sign: true })}</>},{' '}
              <span class={profile.roulette.net > 0 ? 'up' : profile.roulette.net < 0 ? 'down' : ''}>{money(profile.roulette.net, { sign: true })}</span>
            </p>
          )}
          {/* Craps, once you've had money on a hand: hands, how many came out ahead, points you made
              with the dice, your longest hand as shooter, and your net. */}
          {profile.craps && profile.craps.hands > 0 && (
            <p class="profile-stats">
              Craps: {profile.craps.hands.toLocaleString()} {profile.craps.hands === 1 ? 'hand' : 'hands'}, {profile.craps.won} won
              {profile.craps.pointsMade > 0 && (
                <>
                  , {profile.craps.pointsMade} {profile.craps.pointsMade === 1 ? 'point' : 'points'} made
                </>
              )}
              {profile.craps.longestHand > 1 && <>, longest hand {profile.craps.longestHand} throws</>},{' '}
              <span class={profile.craps.net > 0 ? 'up' : profile.craps.net < 0 ? 'down' : ''}>{money(profile.craps.net, { sign: true })}</span>
            </p>
          )}
        </>
      )}

      <section class="collection">
        <h3 class="collection-title">
          Card backs <span class="collection-count">{found.length} of {THEME_CODES.length} secret tables found</span>
        </h3>
        {found.length > 0 && (
          <p class="profile-note collection-note">
            Click a card back you've found to sit down at its table. Any back you've found can also be the look of a table you open.
          </p>
        )}
        <ul class="collection-grid">
          <li class="collection-item">
            <BackTile src="/backs/default.jpg" size={tile} />
            <span class="collection-name">Classic</span>
          </li>
          {THEME_CODES.map((code) => {
            const have = found.includes(code);
            return (
              <li key={code} class="collection-item">
                {have ? (
                  // A back you've found takes you back to its table.
                  <a class="collection-link" href={`/t/${code}`} title={`Play at the ${THEMES[code].name.toLowerCase()}`}>
                    <BackTile src={themeBack(code)} size={tile} />
                    <span class="collection-name">{THEMES[code].name}</span>
                    <span class="collection-code">{code}</span>
                  </a>
                ) : (
                  <>
                    {/* A locked back keeps its table secret: no name, no link, and only its code's first and last letters, as a hint. */}
                    <BackTile src={themeBack(code)} locked size={tile} />
                    <span class="collection-name">Secret table</span>
                    <span class="collection-code hint" aria-label={`Its code starts with ${code[0]} and ends with ${code[code.length - 1]}`}>
                      {code[0]}
                      {'*'.repeat(code.length - 2)}
                      {code[code.length - 1]}
                    </span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Development only: start over to see the secret-table rewards again. */}
      {import.meta.env.DEV && profile && (
        <section class="profile-dev">
          <h3 class="collection-title">Developer</h3>
          <div class="profile-dev-actions">
            <button type="button" class="btn ghost small" onClick={() => reset('collection')}>
              Reset collection
            </button>
            <button type="button" class="btn ghost small" onClick={() => reset('everything')}>
              Reset everything
            </button>
            <button type="button" class="btn ghost small" onClick={() => reset('broke')}>
              Go broke
            </button>
          </div>
          <p class="profile-note">
            Collection: forget the secret tables you've found. Everything: also start your bankroll and stats over. Go broke: drop
            to $5, to try the buyback games.
          </p>
        </section>
      )}
    </div>
  );
}

/** /profile: your profile as a full page, like the leaderboard, with a way back to your table. */
export function ProfilePage() {
  const [profile, setProfile] = useProfile(true);
  useEffect(() => {
    document.title = 'Profile | buddies.casino';
  }, []);
  const table = lastTable();
  return (
    <main class="lb-page profile-page">
      <header class="lb-head">
        <a class="wordmark small lb-home" href="/">
          buddies.casino
        </a>
        <a class="btn ghost small" href={table ? `/t/${table}` : '/'}>
          {table ? <ArrowLeft size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {table ? `Back to table ${table}` : 'Play'}
        </a>
      </header>
      <ProfileDetails profile={profile} setProfile={setProfile} heading="h1" tile={84} />
    </main>
  );
}

/** The menu's Profile tab: the same profile and collection, fetched each time the tab opens. */
export function ProfileTab() {
  const [profile, setProfile] = useProfile(true);
  return <ProfileDetails profile={profile} setProfile={setProfile} heading="h2" tile={64} />;
}
