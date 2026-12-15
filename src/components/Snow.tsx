import { useMemo } from 'preact/hooks';

/**
 * Snow over the Holiday table (and any table in its look), whatever the game: flakes drifting down over the table and
 * its dock. Never in the way: taps go through it, it sits under the menu and pop-ups, and it's left
 * out for anyone who asks their device for less motion.
 */

const FLAKES = 34;

/** The same flakes on every render, spread across the table, already falling when it appears. */
function flakes() {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: FLAKES }, (_, i) => {
    const size = 4 + rand() * 9;
    const fall = 9 + rand() * 10;
    return {
      key: i,
      left: `${(i + rand()) * (100 / FLAKES)}%`,
      size,
      // Bigger flakes are nearer: a little faster and brighter, and drawn as a crystal.
      fall: `${fall - size * 0.35}s`,
      delay: `${-rand() * fall}s`,
      sway: `${3 + rand() * 3}s`,
      drift: `${(rand() - 0.5) * 36}px`,
      opacity: 0.35 + (size / 13) * 0.55,
      crystal: size > 9,
    };
  });
}

export function Snow() {
  const list = useMemo(flakes, []);
  return (
    <div class="snow" aria-hidden="true">
      {list.map((f) => (
        <span key={f.key} class="snow-fall" style={{ left: f.left, animationDuration: f.fall, animationDelay: f.delay }}>
          <span class="snow-flake" style={{ width: `${f.size}px`, height: `${f.size}px`, opacity: f.opacity, '--drift': f.drift, animationDuration: f.sway }}>
            {f.crystal ? (
              <svg viewBox="-12 -12 24 24">
                <g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none">
                  {[0, 60, 120].map((a) => (
                    <g key={a} transform={`rotate(${a})`}>
                      <path d="M0 -11V11M0 -7l-3 -3M0 -7l3 -3M0 7l-3 3M0 7l3 3" />
                    </g>
                  ))}
                </g>
              </svg>
            ) : (
              <span class="snow-dot" />
            )}
          </span>
        </span>
      ))}
    </div>
  );
}
