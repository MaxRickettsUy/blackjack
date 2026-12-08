/**
 * Arriving from another address of the game (the old Railway one, or www), the server's hand-off
 * page sends this browser's saved BLKJK data along after a "#migrate=" (see server/index.ts). It
 * never reaches the server: browsers keep the part after "#" to themselves.
 *
 * It's adopted only by a browser that has no player here yet, so a link can never replace
 * someone's existing player, and it's wiped from the address bar straight away.
 *
 * Imported first in main.tsx, so it runs before anything reads storage.
 */
const MIGRATE = '#migrate=';

if (location.hash.startsWith(MIGRATE)) {
  try {
    const data = JSON.parse(decodeURIComponent(location.hash.slice(MIGRATE.length))) as Record<string, unknown>;
    if (!localStorage.getItem('holecard.token')) {
      for (const [key, value] of Object.entries(data)) {
        if (key.startsWith('holecard.') && typeof value === 'string' && value.length <= 200) localStorage.setItem(key, value);
      }
    }
  } catch {
    /* nothing usable: start fresh */
  }
  history.replaceState(null, '', location.pathname + location.search);
}
