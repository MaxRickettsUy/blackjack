/**
 * No zooming anywhere (with index.html's viewport and touch-action in styles.css). iPhone Safari
 * ignores `user-scalable=no` for pinches, for accessibility, so it's stopped here: Safari's own
 * pinch gestures, and any touch moving with two fingers or more. And as a backstop for double-tap
 * zoom: a second tap within 300ms somewhere that isn't a control has its default (the zoom)
 * cancelled. Controls are left alone, so two quick taps on a chip or a button still count twice.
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

  // The roulette layout cancels its own touches' defaults (Layout.tsx), so it's left to that.
  const CONTROLS = 'button, a, input, select, textarea, label, summary, [role="button"], [role="radio"], .rl-board';
  let lastTap = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = Date.now();
      const quick = now - lastTap < 300;
      lastTap = now;
      if (!quick || e.touches.length > 0) return;
      if (!(e.target instanceof Element) || e.target.closest(CONTROLS)) return;
      e.preventDefault();
    },
    { passive: false },
  );
}
