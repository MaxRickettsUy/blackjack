import { useEffect, useRef, useState } from 'preact/hooks';
import { Download, Moon, RotateCcw, Rotate3D, Sun } from 'lucide-preact';
import type { CoinView, coinScene } from './coinScene.ts';
import type { View as WatchView, watchScene } from './watchScene.ts';
import './vaultArt.css';

type View = CoinView | WatchView;
const coins = new URLSearchParams(location.search).get('item') === 'coins';
const filename = coins ? 'bc-gold-coins.png' : 'deepwater-300.png';
const still = '/art/vault/' + filename;
const name = coins ? 'BC Gold Coins' : 'BOLEX Deepwater 300';
const views: View[] = coins ? ['Set','Front','Edge','Reverse'] : ['Classic','Dial','Profile','Caseback'];
const run = coins ? 10 : 3;

function loadScene() {
  return coins
    ? import('./coinScene.ts').then(m => m.coinScene)
    : import('./watchScene.ts').then(m => m.watchScene);
}

type Scene = ReturnType<typeof watchScene | typeof coinScene>;
function isWatch(scene: Scene | null): scene is ReturnType<typeof watchScene> {
  return !!scene && 'turnBezel' in scene;
}

/** Development catalogue and still export. No inventory or player connection. */
export default function VaultArt() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const drag = useRef<{x: number; y: number; id: number} | null>(null);
  const [mode,setMode] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'still' : 'loading');
  const [view,setView] = useState<View | null>(views[0]);
  const [night,setNight] = useState(false);
  const [edition,setEdition] = useState(1);
  const interactive = mode === 'ready';
  const active = interactive || mode === 'loading';

  useEffect(() => {
    document.title = name + ' · The Vault | buddies.casino';
    if (!active) return;
    const element = canvas.current!;
    function lost() { setMode('unavailable'); }
    element.addEventListener('webglcontextlost',lost);
    let cancelled = false;
    loadScene().then(createScene => {
      if (cancelled || !canvas.current) return;
      scene.current = createScene(canvas.current);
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
      if (isWatch(scene.current)) scene.current.setNight(false);
    }
    setView(next);
    if (next === 'Set' || next === 'Front' || next === 'Edge' || next === 'Reverse') {
      if (!isWatch(scene.current)) scene.current?.view(next);
    } else if (isWatch(scene.current)) scene.current.view(next);
  }
  function chooseEdition(n: number) {
    scene.current?.setEdition(n);
    setEdition(n);
    inspect(coins ? 'Reverse' : 'Caseback');
  }
  function rotate(x: number,y: number) {
    setView(null);
    scene.current?.rotate(x,y);
  }
  function save() {
    const a = document.createElement('a');
    a.download = filename;
    a.href = scene.current?.photograph() ?? still;
    a.click();
  }

  return <main class={'vault-art' + (night && active ? ' undersea' : '')}>
    <header>
      <span class="wordmark small">buddies.casino</span>
      <nav aria-label="Vault collectibles">
        <a href="/vault-art" aria-current={!coins ? 'page' : undefined}>Deepwater 300</a>
        <a href="/vault-art?item=coins" aria-current={coins ? 'page' : undefined}>BC Gold Coins</a>
      </nav>
      <button onClick={save} disabled={mode === 'loading'}><Download size={16}/> Save PNG</button>
    </header>
    <div class="va-spread">
      <section class="va-show" aria-label={'Inspect '+name}>
        <div class="va-stage">
          {active ? <canvas ref={canvas} tabIndex={0} aria-label={name+'. Drag or use arrow keys to rotate.'}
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
          /> : <img src={still} alt={coins ? 'Five gold coins with raised BC initials' : 'BOLEX Deepwater 300 in stainless steel with a black dial'} />}
          {mode === 'loading' && <span role="status">Loading {name}…</span>}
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
        {coins ? <>
          <div class="va-label va-maker">The Vault</div>
          <h1>BC Gold <em>Coins</em></h1>
          <p>5 × 200 g &ensp;·&ensp; 999.9 fine gold &ensp;·&ensp; Reeded edge</p>
        </> : <>
          <div class="va-label va-maker">Bolex</div>
          <h1>Deepwater <em>300</em></h1>
          <p>41 mm &ensp;·&ensp; 904L stainless steel &ensp;·&ensp; Black ceramic</p>
        </>}
        <dl>
          <div><dt>Vault value</dt><dd>{coins ? '$100,000' : '$250,000'} <small>chips</small></dd></div>
          <div><dt>Numbered edition</dt><dd>
            {!interactive ? 'Run of '+run : coins ? (
              <select aria-label="Inspect coin edition" value={edition} onChange={e => chooseEdition(Number(e.currentTarget.value))}>
                {Array.from({length:run}, (_,i) =>
                  <option key={i} value={i+1}>No. {String(i+1).padStart(2,'0')} of {run}</option>
                )}
              </select>
            ) : [1,2,3].map(n =>
              <button key={n} aria-label={'Inspect edition '+n} aria-pressed={edition===n} onClick={() => chooseEdition(n)}>0{n}</button>
            )}
          </dd></div>
        </dl>
        {interactive && !coins && <div class="va-tools">
          <button onClick={() => {
            if (view !== 'Classic' && view !== 'Dial') inspect('Dial');
            if (isWatch(scene.current)) scene.current.turnBezel();
          }}><RotateCcw size={17}/> Turn bezel</button>
          <button aria-pressed={night} onClick={() => {
            if (!night && view !== 'Classic' && view !== 'Dial') inspect('Dial');
            setNight(!night);
            if (isWatch(scene.current)) scene.current.setNight(!night);
          }}>{night ? <Sun size={17}/> : <Moon size={17}/>}{night ? 'Daylight' : 'Night lume'}</button>
        </div>}
      </section>
    </div>
  </main>;
}
