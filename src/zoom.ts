/**
 * No zooming anywhere (with index.html's viewport and touch-action in styles.css). iPhone Safari
 * ignores `user-scalable=no` for pinches, for accessibility, so it's stopped here: Safari's own
 * pinch gestures, and any touch moving with two fingers or more.
 *
 * Safari also ignores touch-action for double taps on some things (a chip, a side bet circle, a
 * spot on the roulette layout), so a second tap that comes quickly after the last one has its
 * default cancelled, which is what the zoom hangs off, and is carried out here instead: a click on
 * what was tapped, or focus for a text field. Two quick taps on a chip still add two chips. Only
 * real taps count: a finger that moved (a scroll) or stayed down isn't one.
 */
if (typeof document !== 'undefined') {
  const stop = (e: Event) => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );

  /** A tap: down and up within this long, without moving further than this. */
  const TAP_MS = 350;
  const TAP_MOVE = 12;
  /** A second tap this soon after the last is what Safari would zoom on. */
  const DOUBLE_MS = 350;

  let start: { x: number; y: number; at: number } | null = null;
  let lastTap = 0;
  document.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      start = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (e) => {
      const t = e.changedTouches[0];
      const now = Date.now();
      const tap = !!start && e.touches.length === 0 && now - start.at < TAP_MS && Math.hypot(t.clientX - start.x, t.clientY - start.y) < TAP_MOVE;
      start = null;
      if (!tap) return;
      const double = now - lastTap < DOUBLE_MS;
      lastTap = now;
      if (!double || !e.cancelable || !(e.target instanceof HTMLElement)) return;
      // The roulette layout places chips on pointerup and cancels its own touches (Layout.tsx).
      if (e.target.closest('.rl-board') && !e.target.closest('.rl-corner-slot')) return;
      e.preventDefault();
      const field = e.target.closest<HTMLElement>('input, textarea, select');
      if (field) field.focus();
      else e.target.click();
    },
    { passive: false },
  );
}
