import { useEffect, useRef, useState } from 'preact/hooks';
import type { Profile } from '../../shared/types.ts';
import { claim, release } from '../dialogs.ts';
import { accountCall, adoptAccount, loggedOut, markWelcomed, rememberEmoji, rememberName, savedEmoji, setAccount, useAccount, welcomed } from '../net.ts';
import { IconPicker } from './Emoji.tsx';
import { WelcomeScene } from './Welcome.tsx';

/**
 * A first visit (docs/accounts-plan.md): before anything else, on whichever page a new browser
 * opens, pick a username, with an icon and an optional password, or log in to an account you
 * have. Then, for a new account, the welcome's chips. It takes the first turn among the pop-ups
 * (src/dialogs.ts), so the secret tables and the weekly game wait until it's done.
 *
 * `?welcome` in the address shows the welcome again, to see it while working on it.
 */
export function FirstVisit() {
  const account = useAccount();
  const [stage, setStage] = useState<'wait' | 'signup' | 'welcome' | 'done'>(() =>
    new URLSearchParams(location.search).has('welcome') ? 'welcome' : 'wait',
  );
  useEffect(() => {
    claim('welcome');
    return () => release('welcome');
  }, []);
  useEffect(() => {
    if (stage !== 'wait' || account === undefined) return;
    if (account === null) return setStage('signup');
    // Someone with an account has had their welcome, here or on another device.
    markWelcomed();
    setStage('done');
  }, [account, stage]);
  useEffect(() => {
    if (stage === 'done') release('welcome');
  }, [stage]);

  if (stage === 'signup') return <SignUpCard onDone={() => setStage(welcomed() ? 'done' : 'welcome')} />;
  if (stage === 'welcome')
    return (
      <WelcomeScene
        onClose={() => {
          markWelcomed();
          setStage('done');
        }}
      />
    );
  return null;
}

/** As you type a username, whether you could have it: null while unknown, else the server's answer. */
function useNameCheck(name: string): { ok: boolean; error?: string } | null {
  const [result, setResult] = useState<{ name: string; ok: boolean; error?: string } | null>(null);
  const clean = name.trim().replace(/\s+/g, ' ');
  useEffect(() => {
    if (!clean) return;
    // A moment after the last key, so it isn't one request a letter.
    const t = setTimeout(() => {
      accountCall<{ ok: boolean; error?: string }>(`check?name=${encodeURIComponent(clean)}`)
        .then((r) => setResult({ name: clean, ...r }))
        .catch(() => setResult(null));
    }, 350);
    return () => clearTimeout(t);
  }, [clean]);
  return result && result.name === clean ? result : null;
}

/**
 * The card that asks for a username, or switches to logging in: opening on logging in only for
 * someone who logged out here. Can't be closed: nothing plays without one.
 */
export function SignUpCard({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>(() => (loggedOut() ? 'login' : 'signup'));
  return (
    <div class="overlay welcome" role="dialog" aria-modal="true" aria-labelledby="signup-title">
      <div class="unlock-card welcome-card signup-card">
        <p class="unlock-kicker">Welcome to buddies.casino</p>
        {mode === 'signup' ? (
          <>
            <h2 id="signup-title" class="unlock-title">
              Pick a username
            </h2>
            <p class="unlock-text">It's how the tables and the leaderboard know you, and it's yours alone.</p>
            <SignUpForm onDone={onDone} />
            <p class="signup-switch">
              Played here on another device?{' '}
              <button type="button" class="link-button" onClick={() => setMode('login')}>
                Log in
              </button>
            </p>
          </>
        ) : (
          <>
            <h2 id="signup-title" class="unlock-title">
              Log in
            </h2>
            <p class="unlock-text">With your username and password.</p>
            <LoginForm />
            <p class="signup-switch">
              New here?{' '}
              <button type="button" class="link-button" onClick={() => setMode('signup')}>
                Pick a username
              </button>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** What a password can't be reset without: said wherever one is set. */
export const NO_RESET = "There's no email, so a forgotten password can't be reset. Keep it somewhere safe.";

function SignUpForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(savedEmoji);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useNameCheck(name);
  const clean = name.trim().replace(/\s+/g, ' ');

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!clean) return setError('Enter a username.');
    if (check && !check.ok) return setError(check.error ?? 'Pick another username.');
    if (password && password.length < 8) return setError('Use at least 8 characters for your password, or leave it empty.');
    if (password && password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const p = await accountCall<Profile>('signup', { name: clean, password: password || undefined, emoji });
      rememberName(p.username ?? clean);
      rememberEmoji(emoji);
      setAccount({ username: p.username ?? clean, hasPassword: p.hasPassword });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the casino. Try again.");
      setBusy(false);
    }
  };

  return (
    <form class="signup-form" onSubmit={submit}>
      <div class={`field${check && !check.ok ? ' nudge' : ''}`}>
        <label for="signup-name">Username</label>
        <div class="name-row">
          <IconPicker value={emoji} onChange={setEmoji} />
          <input
            id="signup-name"
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
            maxLength={18}
            autoComplete="username"
            autoCapitalize="words"
            placeholder="How the table sees you"
            autoFocus
            required
          />
        </div>
        {clean && check && !check.ok && <span class="field-hint">{check.error}</span>}
        {clean && check?.ok && <span class="field-hint ok">{clean} is free</span>}
      </div>
      <div class="field">
        <label for="signup-password">Password (optional)</label>
        <input id="signup-password" type="password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} autoComplete="new-password" />
        {password ? (
          <>
            <label for="signup-again" class="signup-again-label">
              Type it again
            </label>
            <input id="signup-again" type="password" value={again} onInput={(e) => setAgain(e.currentTarget.value)} autoComplete="new-password" />
            <span class="signup-note">{NO_RESET}</span>
          </>
        ) : (
          <span class="signup-note">With a password you can play on your other devices too. Without one, this account lives in this browser only. You can add one later.</span>
        )}
      </div>
      {error && <p class="field-hint signup-error">{error}</p>}
      <div class="unlock-actions">
        <button class="btn primary" disabled={busy}>
          {busy ? 'Saving…' : 'Play'}
        </button>
      </div>
    </form>
  );
}

/**
 * Logging in: the browser takes the account's token and reloads as it. `warning`, when the account
 * it replaces has no password, is said first, and logging in needs a second press.
 */
export function LoginForm({ warning }: { warning?: string }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warned, setWarned] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!name.trim() || !password) return setError('Enter your username and password.');
    if (warning && !warned) return setWarned(true);
    setBusy(true);
    setError(null);
    try {
      const r = await accountCall<{ token: string; name: string }>('login', { name, password });
      adoptAccount(r.token, r.name);
      location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the casino. Try again.");
      setBusy(false);
      first.current?.focus();
    }
  };

  return (
    <form class="signup-form" onSubmit={submit}>
      <div class="field">
        <label for="login-name">Username</label>
        <input id="login-name" ref={first} value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={18} autoComplete="username" autoFocus required />
      </div>
      <div class="field">
        <label for="login-password">Password</label>
        <input id="login-password" type="password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} autoComplete="current-password" required />
      </div>
      {warning && warned && <p class="field-hint signup-error">{warning}</p>}
      {error && <p class="field-hint signup-error">{error}</p>}
      <div class="unlock-actions">
        <button class="btn primary" disabled={busy}>
          {busy ? 'Logging in…' : warning && warned ? 'Log in anyway' : 'Log in'}
        </button>
      </div>
    </form>
  );
}
