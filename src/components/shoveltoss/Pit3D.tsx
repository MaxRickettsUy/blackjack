import { useEffect, useRef, useState } from 'preact/hooks';
import type { ShoveltossView } from '../../../shared/shoveltoss.ts';
import type { PitScene, PitState } from './pitScene.ts';

/**
 * The pit drawn in three.js (pitScene.ts), in place of the flat one: the same box, with what's
 * said over it (`children`) laid on top. three.js is fetched the first time one appears. Until it
 * has loaded the pit's sky and grass show; if the device can't do WebGL, `fallback` is shown.
 */
export function Pit3D({ view, children, fallback }: { view: ShoveltossView; children?: preact.ComponentChildren; fallback: preact.ComponentChildren }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PitScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const state: PitState = { phase: view.phase, landing: view.phase === 'landed' ? view.landing : null, toss: view.toss, rest: view.recent[0] ?? null };
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    let alive = true;
    let watch: ResizeObserver | null = null;
    import('./pitScene.ts')
      .then(({ createPitScene }) => {
        if (!alive || !canvas.current) return;
        const s = createPitScene(canvas.current);
        scene.current = s;
        const fit = () => {
          const box = canvas.current?.getBoundingClientRect();
          if (box) s.resize(box.width, box.height);
        };
        fit();
        watch = new ResizeObserver(fit);
        watch.observe(canvas.current);
        s.setState(latest.current);
        setReady(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      watch?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setState(state);
  }, [state.phase, state.landing, state.toss, state.rest]);

  if (failed) return <>{fallback}</>;
  return (
    <div class={`sv-pit sv-pit-3d${ready ? ' ready' : ''}`}>
      <canvas ref={canvas} class="sv-canvas" aria-hidden="true" />
      {children}
    </div>
  );
}
