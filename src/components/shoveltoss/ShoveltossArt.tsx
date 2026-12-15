import { useEffect, useRef } from 'preact/hooks';
import type { Landing } from '../../../shared/shoveltoss.ts';

/**
 * /shoveltoss-art: the 3D pit alone, filling the window, for the lobby's still picture of
 * Shoveltoss (public/art/shoveltoss.jpg). Development only. To make the picture again, open this
 * at 600 by 300 (1200 by 600 pixels) with WebGL on, screenshot it, and save it as a JPEG.
 * `?land=perfect` (or in, out, stick) and `?toss=` pick the pose; `window.artReady` is set once
 * it's drawn.
 */
export function ShoveltossArt() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const landing = (q.get('land') ?? 'stick') as Landing;
    const toss = Number(q.get('toss')) || 7;
    let dispose = () => {};
    void import('./pitScene.ts').then(({ createPitScene }) => {
      if (!canvas.current) return;
      // Closer and lower than at the table: the pit and the stuck shovel fill the picture.
      const s = createPitScene(canvas.current, { at: [0.8, 2.5, 6.0], look: [0.1, 0.3, -0.2], fov: 36 });
      s.resize(window.innerWidth, window.innerHeight);
      s.setState({ phase: 'landed', landing, toss, rest: landing });
      dispose = s.dispose;
      requestAnimationFrame(() => requestAnimationFrame(() => ((window as unknown as { artReady: boolean }).artReady = true)));
    });
    return () => dispose();
  }, []);
  document.title = 'Shoveltoss art | buddies.casino';
  return <canvas ref={canvas} style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', display: 'block' }} />;
}
