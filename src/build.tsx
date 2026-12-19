import { useEffect, useState } from 'preact/hooks';

/**
 * Keeping an open page on the build being served. The app never reloads itself as you move
 * around, and the socket quietly reconnects after a deploy, so without this a page that started
 * before a release keeps running the old code: a phone tab kept in memory for days, or a page the
 * browser restores as it was when you press Back from the leaderboard. Each build's main script
 * has a new name (index-DeCaTfbe), and the server says which one it's serving (/api/build, and
 * with each sit-down). When they differ:
 *
 * - Coming back to the page (it was hidden a while, or restored by Back), it reloads at once:
 *   you weren't in the middle of anything, and a reload at a table seats you again.
 * - Noticed while you're playing, it waits: a bar offers to reload, and the next move between
 *   pages reloads instead.
 *
 * In development the script is /src/main.tsx, there's no build to compare, and Vite updates pages.
 */

/** The build this page is running, from its own script's name. Null in development. */
const RUNNING: string | null = (() => {
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src;
  return src?.match(/\/assets\/(index-[\w-]+)\.js/)?.[1] ?? null;
})();

/** How long a page must have been hidden before coming back to it checks the build. */
const AWAY_MS = 60_000;
/** How often an open, visible page checks anyway. */
const EVERY_MS = 10 * 60_000;
const RELOAD_KEY = 'holecard.reloadedBuild';

let stale = false;
const listeners = new Set<() => void>();

/** Whether a newer build is being served than this page is running. */
export const isStale = () => stale;

/** The server's build, as it said: marks this page out of date if it differs. Returns whether it is. */
export function noteBuild(build: string | null | undefined): boolean {
  if (!stale && RUNNING && build && build !== RUNNING) {
    stale = true;
    listeners.forEach((f) => f());
  }
  return stale;
}

/** Reload onto the new build, at most once per running build in a session so a stuck cache can't loop. */
function reloadOnce() {
  try {
    if (sessionStorage.getItem(RELOAD_KEY) === RUNNING) return;
    if (RUNNING) sessionStorage.setItem(RELOAD_KEY, RUNNING);
  } catch {
    /* storage disabled: reload anyway */
  }
  location.reload();
}

async function check(): Promise<boolean> {
  if (!RUNNING) return false;
  try {
    const res = await fetch('/api/build', { cache: 'no-store' });
    if (!res.ok) return stale;
    return noteBuild(((await res.json()) as { build: string | null }).build);
  } catch {
    return stale;
  }
}

/** Starts watching. Called once, as the app starts. */
export function watchBuild() {
  if (!RUNNING) return;
  let startedHidden = document.hidden;
  let hiddenAt: number | null = startedHidden ? Date.now() : null;
  const comeBack = async () => {
    if (await check()) reloadOnce();
  };
  // A page restored from a stale cache checks straight away once visible.
  if (!startedHidden) void comeBack();
  // Restored by Back (or Forward) exactly as it was left: the code too.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void comeBack();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
    } else if (startedHidden) {
      startedHidden = false;
      hiddenAt = null;
      void comeBack();
    } else if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) {
      hiddenAt = null;
      void comeBack();
    }
  });
  setInterval(() => {
    if (!document.hidden) void check();
  }, EVERY_MS);
}

/** Whether this page is out of date, kept current. */
export function useStale(): boolean {
  const [s, set] = useState(stale);
  useEffect(() => {
    const f = () => set(true);
    listeners.add(f);
    if (stale) set(true);
    return () => void listeners.delete(f);
  }, []);
  return s;
}

/** The bar offering the new version, while a page that's in use waits for its moment. */
export function UpdateBar() {
  const out = useStale();
  if (!out) return null;
  return (
    <div class="update-bar" role="status">
      <span>A new version is out.</span>
      <button type="button" class="btn small primary" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
