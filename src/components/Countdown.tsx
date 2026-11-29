import { useEffect, useRef, useState } from 'preact/hooks';

/** Seconds left until a server deadline, as text or as a draining bar. */
export function Countdown({ deadline, skew, bar }: { deadline: number | null; skew: number; bar?: boolean }) {
  const [now, setNow] = useState(() => Date.now() + skew);
  const start = useRef({ deadline, at: Date.now() + skew });
  if (start.current.deadline !== deadline) start.current = { deadline, at: Date.now() + skew };

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + skew), bar ? 100 : 250);
    return () => clearInterval(t);
  }, [skew, bar]);

  if (!deadline) return null;
  const left = Math.max(0, deadline - now);
  if (bar) {
    const span = Math.max(1, deadline - start.current.at);
    return (
      <span class={`timer-bar${left < 6000 ? ' low' : ''}`} aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.min(1, left / span)})` }} />
      </span>
    );
  }
  return <span class="countdown">{Math.ceil(left / 1000)}</span>;
}
