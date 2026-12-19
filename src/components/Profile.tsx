import { Pencil } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { LOOKS, LOOK_IDS, SECRET_HINTS, hintOf, isLookId, lookBack } from '../../shared/looks.ts';
import type { PlayerRecord, Profile } from '../../shared/types.ts';
import { money } from '../format.ts';
import { navClick, useNavigate } from '../nav.ts';
import { accountCall, logOut, playerToken, saveNameAndIcon, savedEmoji, savedName, setAccount } from '../net.ts';
import { IconPicker, NameIcon } from './Emoji.tsx';
import { LobbyLinks } from './Lobby.tsx';
import { RecordStats } from './Stats.tsx';
import { BackToTable, PageBar } from './PageBar.tsx';
import { LoginForm, NO_RESET } from './SignUp.tsx';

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
  look,
  reward,
  kicker,
  onClose,
  onViewCollection,
}: {
  /** The card back's look (shared/looks.ts). */
  look: string;
  reward: number;
  /** Why the house gave it to you ("Merry Christmas"), when you didn't find it yourself. */
  kicker?: string;
  onClose: () => void;
  onViewCollection: () => void;
}) {
  useEscape(true, onClose);
  if (!isLookId(look)) return null;
  return (
    <div class="overlay unlock" role="dialog" aria-modal="true" aria-labelledby="unlock-title" onClick={onClose}>
      <div class="unlock-card" onClick={(e) => e.stopPropagation()}>
        <div class="unlock-art">
          <span class="unlock-rays" aria-hidden="true" />
          <BackTile src={lookBack(look)} size={150} />
        </div>
        <p class="unlock-kicker">{kicker ?? 'Secret table found'}</p>
        <h2 id="unlock-title" class="unlock-title">{LOOKS[look].name}</h2>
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
      <label for="profile-name">Username</label>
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
  const go = useNavigate();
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
  // The tables you've found, by name, each with its code; then a hint for each one you haven't
  // (only their hints are known here: the browser is never sent a code you haven't found).
  const found = (profile?.backs ?? []).filter((b): b is { look: (typeof LOOK_IDS)[number]; code: string } => isLookId(b.look));
  found.sort((a, b) => LOOKS[a.look].name.localeCompare(LOOKS[b.look].name));
  const hints = [...SECRET_HINTS];
  for (const b of found) {
    const i = hints.indexOf(hintOf(b.code));
    if (i >= 0) hints.splice(i, 1);
  }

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
          <RecordStats record={profile} />
          <AccountSection profile={profile} setProfile={setProfile} />
        </>
      )}

      <section class="collection">
        <h3 class="collection-title">
          Card backs <span class="collection-count">{found.length} of {LOOK_IDS.length} secret tables found</span>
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
          {found.map(({ look, code }) => (
            <li key={look} class="collection-item">
              {/* A back you've found takes you back to its table. */}
              <a class="collection-link" href={`/t/${code}`} onClick={navClick(`/t/${code}`, go)} title={`Play at the ${LOOKS[look].name.toLowerCase()}`}>
                <BackTile src={lookBack(look)} size={tile} />
                <span class="collection-name">{LOOKS[look].name}</span>
                <span class="collection-code">{code}</span>
              </a>
            </li>
          ))}
          {hints.map((hint, i) => (
            // A locked back keeps its table secret: no name, no link, and only its code's first and last letters, as a hint.
            <li key={`hint-${i}`} class="collection-item">
              <BackTile src="" locked size={tile} />
              <span class="collection-name">Secret table</span>
              <span class="collection-code hint" aria-label={`Its code starts with ${hint[0]} and ends with ${hint[hint.length - 1]}`}>
                {hint}
              </span>
            </li>
          ))}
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

/**
 * Your account (docs/accounts-plan.md): setting or changing its password, logging out (only with
 * a password, so it can be logged back in to), and logging in to another account, with a warning
 * first when this one has no password and would be lost.
 */
function AccountSection({ profile, setProfile }: { profile: Profile; setProfile: (p: Profile) => void }) {
  const [open, setOpen] = useState<'password' | 'login' | null>(null);
  const name = profile.username;
  if (!name) return null;
  const toggle = (what: 'password' | 'login') => setOpen((o) => (o === what ? null : what));
  const leave = () => {
    logOut();
    location.assign('/');
  };
  return (
    <section class="account">
      <h3 class="collection-title">Your account</h3>
      <p class="profile-note">
        {profile.hasPassword ? (
          <>
            Log in as <strong>{name}</strong> with your password on any device.
          </>
        ) : (
          'No password yet, so this account lives in this browser only. Set one to play on your other devices too.'
        )}
      </p>
      <div class="profile-dev-actions">
        <button type="button" class="btn ghost small" aria-expanded={open === 'password'} onClick={() => toggle('password')}>
          {profile.hasPassword ? 'Change password' : 'Set a password'}
        </button>
        <button type="button" class="btn ghost small" aria-expanded={open === 'login'} onClick={() => toggle('login')}>
          Log in to another account
        </button>
        {profile.hasPassword && (
          <button type="button" class="btn ghost small" onClick={leave}>
            Log out
          </button>
        )}
      </div>
      {open === 'password' && (
        <PasswordForm
          current={profile.hasPassword}
          onDone={(p) => {
            setProfile(p);
            setOpen(null);
          }}
        />
      )}
      {open === 'login' && (
        <LoginForm
          warning={
            profile.hasPassword
              ? undefined
              : `Logging in replaces ${name} on this browser. It has no password, so it'll be gone for good, with its money, record and card backs.`
          }
        />
      )}
    </section>
  );
}

/** Setting a password, or changing one with the current password. */
function PasswordForm({ current, onDone }: { current: boolean; onDone: (p: Profile) => void }) {
  const [old, setOld] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const p = await accountCall<Profile>('password', { current: current ? old : undefined, password });
      if (p.username) setAccount({ username: p.username, hasPassword: p.hasPassword });
      onDone(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the casino. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form class="signup-form account-form" onSubmit={submit}>
      {current && (
        <div class="field">
          <label for="password-current">Current password</label>
          <input id="password-current" type="password" value={old} onInput={(e) => setOld(e.currentTarget.value)} autoComplete="current-password" required />
        </div>
      )}
      <div class="field">
        <label for="password-new">{current ? 'New password' : 'Password'}</label>
        <input id="password-new" type="password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} autoComplete="new-password" required />
      </div>
      <div class="field">
        <label for="password-again">Type it again</label>
        <input id="password-again" type="password" value={again} onInput={(e) => setAgain(e.currentTarget.value)} autoComplete="new-password" required />
        <span class="signup-note">{NO_RESET}</span>
      </div>
      {error && <p class="field-hint signup-error">{error}</p>}
      <div class="unlock-actions">
        <button class="btn primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
      </div>
    </form>
  );
}

/** /profile: your profile as a full page, like the leaderboard, with a way back to your table. */
export function ProfilePage() {
  const [profile, setProfile] = useProfile(true);
  useEffect(() => {
    document.title = 'Profile | buddies.casino';
  }, []);
  return (
    <>
      <PageBar home="wordmark" title="Profile" narrow profile={false} extra={<BackToTable />} />
      <main class="lb-page profile-page">
        <ProfileDetails profile={profile} setProfile={setProfile} heading="h1" tile={84} />
        <LobbyLinks profile={false} leaderboard={false} />
      </main>
    </>
  );
}

/**
 * /p/K7Q2-M9XD: someone else's profile, from the leaderboard. Their name, what they're up or down
 * all time, how many secret tables they've found (not which), and their stats for each game.
 */
export function PlayerPage({ id }: { id: string }) {
  const go = useNavigate();
  const [player, setPlayer] = useState<PlayerRecord | null | undefined>(undefined);
  useEffect(() => {
    fetch(`/api/players/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p: PlayerRecord | null) => setPlayer(p))
      .catch(() => setPlayer(null));
  }, [id]);
  useEffect(() => {
    document.title = `${player?.name ?? 'Player'} | buddies.casino`;
  }, [player]);
  return (
    <>
      <PageBar home="wordmark" title={player?.name ?? 'Player'} narrow extra={<BackToTable />} />
      <main class="lb-page profile-page">
        <div class="profile">
          {player === undefined ? (
            <p class="profile-note">Loading…</p>
          ) : player === null ? (
            <>
              <h1 class="profile-name">Player not found</h1>
              <p class="profile-note">
                There's no player with the ID {id}.{' '}
                <a href="/leaderboard" onClick={navClick('/leaderboard', go)}>
                  See the leaderboard
                </a>
              </p>
            </>
          ) : (
            <>
              <h1 class="profile-name">
                <NameIcon emoji={player.emoji} />
                {player.name}
              </h1>
              <p class="profile-id">
                Player ID <span class="profile-id-code">{player.id}</span>
              </p>
              <div class="profile-money">
                <span class={`profile-bank profile-profit-big${player.profit > 0 ? ' up' : player.profit < 0 ? ' down' : ''}`}>
                  {money(Math.abs(player.profit))}
                </span>
                <span class="profile-profit">{player.profit > 0 ? 'up' : player.profit < 0 ? 'down' : 'even'} all time</span>
              </div>
              <p class="profile-note">
                {player.found} of {LOOK_IDS.length} secret tables found
              </p>
              <RecordStats record={player} />
            </>
          )}
        </div>
        <LobbyLinks profile={false} leaderboard={false} />
      </main>
    </>
  );
}

/** The menu's Profile tab: the same profile and collection, fetched each time the tab opens. */
export function ProfileTab() {
  const [profile, setProfile] = useProfile(true);
  return <ProfileDetails profile={profile} setProfile={setProfile} heading="h2" tile={64} />;
}
