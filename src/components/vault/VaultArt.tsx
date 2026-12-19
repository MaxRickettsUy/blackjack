import { useEffect, useRef, useState } from 'preact/hooks';
import { Download, Moon, RotateCcw, Rotate3D, Sun } from 'lucide-preact';
import type { View, watchScene } from './watchScene.ts';
import './vaultArt.css';

const still = '/art/vault/deepwater-300.png';
const views: View[] = ['Classic','Dial','Profile','Caseback'];

/** Development catalogue and still export. No inventory or player connection. */
export default function VaultArt() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof watchScene> | null>(null);
  const drag = useRef<{x: number; y: number; id: number} | null>(null);
  const [mode,setMode] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'still' : 'loading');
  const [view,setView] = useState<View | null>('Classic');
  const [night,setNight] = useState(false);
  const [edition,setEdition] = useState(1);
  const interactive = mode === 'ready';
  const active = interactive || mode === 'loading';

  useEffect(() => {
    document.title = 'BOLEX Deepwater 300 · The Vault | buddies.casino';
    if (!active) return;
    const element = canvas.current!;
    function lost() { setMode('unavailable'); }
    element.addEventListener('webglcontextlost',lost);
    let cancelled = false;
    import('./watchScene.ts').then(({watchScene}) => {
      if (cancelled || !canvas.current) return;
      scene.current = watchScene(canvas.current);
      setMode('ready');
    }).catch(error => {
      console.error(error);
      if (!cancelled) setMode('unavailable');
    });
    return () => {
      element.removeEventListener('webglcontextlost',lost);
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  },[active]);

  function inspect(next: View) {
    if (next === 'Caseback' || next === 'Profile') {
      setNight(false);
      scene.current?.setNight(false);
    }
    setView(next);
    scene.current?.view(next);
  }
  function rotate(x: number,y: number) {
    setView(null);
    scene.current?.rotate(x,y);
  }
  function save() {
    const a = document.createElement('a');
    a.download = 'deepwater-300.png';
    a.href = scene.current?.photograph() ?? still;
    a.click();
  }

  return <main class={'vault-art' + (night && active ? ' undersea' : '')}>
    <header>
      <span class="wordmark small">buddies.casino</span>
      <span class="va-label">The Vault</span>
      <button onClick={save} disabled={mode === 'loading'}><Download size={16}/> Save PNG</button>
    </header>
    <div class="va-spread">
      <section class="va-show" aria-label="Inspect watch">
        <div class="va-stage">
          {active ? <canvas ref={canvas} tabIndex={0} aria-label="BOLEX watch. Drag or use arrow keys to rotate."
            onPointerDown={e => {
              if (!e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {x:e.clientX,y:e.clientY,id:e.pointerId};
            }}
            onPointerMove={e => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const scale = Math.PI/e.currentTarget.clientWidth;
              rotate((e.clientX-d.x)*scale,(e.clientY-d.y)*scale);
              d.x = e.clientX;
              d.y = e.clientY;
            }}
            onLostPointerCapture={() => { drag.current = null; }}
            onKeyDown={e => {
              if (!e.key.startsWith('Arrow')) return;
              e.preventDefault();
              rotate(e.key==='ArrowRight' ? .2 : e.key==='ArrowLeft' ? -.2 : 0,
                e.key==='ArrowDown' ? .2 : e.key==='ArrowUp' ? -.2 : 0);
            }}
          /> : <img src={still} alt="BOLEX Deepwater 300 in stainless steel with a black dial" />}
          {mode === 'loading' && <span role="status">Loading watch…</span>}
        </div>
        {interactive && <>
          <div class="va-hint"><Rotate3D size={17}/> Drag to rotate</div>
          <div class="va-views" role="group" aria-label="Viewing angle">
            {views.map(v => <button key={v} aria-pressed={view===v} onClick={() => inspect(v)}>{v}</button>)}
          </div>
        </>}
        {mode === 'still' && <button onClick={() => setMode('loading')}>View in 3D</button>}
        {mode === 'unavailable' && <span class="va-hint">Still view · 3D requires WebGL</span>}
      </section>
      <section class="va-details">
        <div class="va-label va-maker">Bolex</div>
        <h1>Deepwater <em>300</em></h1>
        <p>41 mm &ensp;·&ensp; 904L stainless steel &ensp;·&ensp; Black ceramic</p>
        <dl>
          <div><dt>Vault value</dt><dd>$250,000 <small>chips</small></dd></div>
          <div><dt>Numbered edition</dt><dd>
            {interactive ? [1,2,3].map(n =>
              <button key={n} aria-label={'Inspect edition '+n} aria-pressed={edition===n} onClick={() => {
                scene.current?.setEdition(n);
                setEdition(n);
                inspect('Caseback');
              }}>0{n}</button>
            ) : 'Run of 3'}
          </dd></div>
        </dl>
        {interactive && <div class="va-tools">
          <button onClick={() => {
            if (view !== 'Classic' && view !== 'Dial') inspect('Dial');
            scene.current?.turnBezel();
          }}><RotateCcw size={17}/> Turn bezel</button>
          <button aria-pressed={night} onClick={() => {
            if (!night && view !== 'Classic' && view !== 'Dial') inspect('Dial');
            setNight(!night);
            scene.current?.setNight(!night);
          }}>{night ? <Sun size={17}/> : <Moon size={17}/>}{night ? 'Daylight' : 'Night lume'}</button>
        </div>}
      </section>
    </div>
  </main>;
}
