import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CircleHelp, Music, Trophy, Volume2, VolumeX, X } from 'lucide-preact';
import { BETS, FOODS, FREE_SPINS, JACKPOT_CONTRIB_CENTS, JACKPOT_ODDS, JACKPOT_SEED, MATCH, MAX_WIN, PAYS, type JackpotView, type SlotPlayer, type Spin, type Step } from '../../../shared/slots.ts';
import { money } from '../../format.ts';
import { playChip, playPayout, slotRoll, slotTone, useMuted } from '../../sound.ts';
import { useSlotMusic } from '../../settings.ts';
import { cascadeSound, dinnerBell, flourish, useMusette } from './audio.ts';
import { DROP_MS, FEAST, mobileArt, opening, reels, SCENE, SHOCK, sizeReels, SPIN_MS, stopAt, WIN_MS, type Phase } from './reels.ts';
import './slots.css';

const idle: Step = { grid: opening, mult: 1, hits: [], paid: 0 };
const finalStep = (spin: Spin | null) => spin?.steps.at(-1) ?? idle;
const title = (grand: boolean) => grand ? 'Le Grand Buffet' : 'Feeding Frenzy';
const cheers = ['', 'Bon Appétit!', 'Très Sloppy!', 'Holy Hog!', 'Le Grand Sloppe'];
const tier = (x: number) => x >= MAX_WIN ? 4 : x >= 100 ? 3 : x >= 40 ? 2 : x >= 10 ? 1 : 0;

export function SlotsRules({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="overlay cp-rules" role="dialog" aria-modal="true" aria-labelledby="sl-rules-title" onClick={onClose}>
      <div class="cp-rules-card" onClick={(e) => e.stopPropagation()}>
        <header class="cp-rules-head">
          <h2 id="sl-rules-title">Le Shoppe De Sloppe</h2>
          <button type="button" class="cp-rules-close" onClick={onClose} aria-label="Close" autoFocus>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div class="cp-rules-body">
          <section>
            <h3>The basics</h3>
            <p>Choose a bet and spin. At least {MATCH} of the same ingredient anywhere pay once per type. The win display includes any returned stake.</p>
            <div class="sl-pays">{FOODS.map(t => <span key={t}>{t} <b>{PAYS[t]}×</b></span>)}</div>
          </section>
          <section>
            <h3>Slop Cascades</h3>
            <p>Winning ingredients fall into the trough. Each refill adds 1× to the multiplier, up to 12×. A spin ends when no matches remain or after 20 boards.</p>
          </section>
          <section>
            <h3>Chef’s Special</h3>
            <p>Golden domes land on the first board only. A wild counts toward every ingredient. Each 2× doubles that board’s payout. Domes clear with a match.</p>
          </section>
          <section>
            <h3>Feeding Frenzy</h3>
            <p>Three domes on a paid spin give {FREE_SPINS} free spins at your bet. Your multiplier starts at 1× and carries over. Four or more unlock Le Grand Buffet starting at 5×. Free spins can’t retrigger.</p>
          </section>
          <section>
            <h3>Progressive Jackpot</h3>
            <p>Starts at {money(JACKPOT_SEED)} and grows by {JACKPOT_CONTRIB_CENTS}% of every paid spin across the casino. Any paid spin can win it, with higher bets giving proportionally better odds (1 in {JACKPOT_ODDS.toLocaleString()} per dollar bet), paid on top of the {MAX_WIN.toLocaleString()}× cap.</p>
            <p>Maximum reel payout is {MAX_WIN.toLocaleString()}× your bet across the entire round, including free spins. Estimated long-run return is about 93.7% including the progressive jackpot (about 90.4% on the reels plus 3.3% from the jackpot).</p>
          </section>
        </div>
      </div>
    </div>
  );
}

type Frame = { phase: Phase; step: Step; previous?: Step; ms: number; feast: boolean };
interface Props {
  player: SlotPlayer;
  jackpot?: JackpotView;
  play?: (bet: number) => void;
  onSpinning?: (spinning: boolean) => void;
  pending?: boolean;
  tools?: preact.ComponentChildren;
  /** Show the inline Rules button in `.sl-tools` (false when the table top bar supplies one). */
  showRules?: boolean;
  /** Quick chat (left) and reactions (right) flanking the status bar under the cabinet. */
  corners?: [preact.ComponentChildren, preact.ComponentChildren];
  children?: preact.ComponentChildren;
}

export function Machine({ player, jackpot, play, onSpinning, pending, tools, corners, showRules = true, children }: Props) {
  const { bank, last, bonus, serial } = player;
  const [stake, setStake] = useState(bonus?.bet ?? last?.bet ?? 5);
  const [rules, setRules] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [music, setMusic] = useSlotMusic();
  const [muted, mute] = useMuted();
  const canvas = useRef<HTMLCanvasElement>(null);
  const paint = useRef<ReturnType<typeof reels> | null>(null);
  const seen = useRef(serial);
  const [phase, setPhase] = useState<Phase>('idle');
  const [ribs, setRibs] = useState(false);
  const [mult, setMult] = useState(bonus?.mult ?? 1);
  const [win, setWin] = useState(last?.total ?? bonus?.total ?? 0);
  const [banner, setBanner] = useState('');
  const [running, setRunning] = useState(false);
  const [night, setNight] = useState(!!bonus);
  const [count, setCount] = useState(bonus?.left ?? 0);
  const [fill, setFill] = useState(0);
  const skip = useRef<(() => void) | null>(null);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const active = phase !== 'idle';
  const busy = active || pending || !ready;
  const bet = bonus?.bet ?? stake;
  const free = active ? last?.free : !!bonus;
  const balance = bank - (active ? last?.paid ?? 0 : 0);
  const afford = !!bonus || bank >= bet;
  const index = BETS.indexOf(bet);
  const label = !play ? 'Watching' : free ? 'Free spin' : 'Spin';
  const frame = useRef<Frame>({ phase: 'idle', step: finalStep(last), ms: 0, feast: !!bonus });
  useLayoutEffect(() => {
    onSpinning?.(active && !!play);
    return () => onSpinning?.(false);
  }, [active, !!play, onSpinning]);
  useMusette(music && !muted, night, phase === 'match' || phase === 'drop');

  useEffect(() => {
    let alive = true;
    const surface = canvas.current!;
    const atlas = new Image();
    let portrait: boolean | undefined;
    // Redraw the current frame on rotation without restarting a spin or its sounds.
    const resize = new ResizeObserver(() => {
      const next = sizeReels(surface);
      if (portrait === next) return;
      portrait = next;
      const f = frame.current;
      paint.current?.(f.step, f.phase, f.ms, f.previous, f.feast, f.step === idle);
      setReady(true);
      for (const url of [FEAST, SHOCK]) new Image().src = portrait ? mobileArt(url) : url;
    });
    atlas.onload = () => {
      if (!alive) return;
      paint.current = reels(surface.getContext('2d')!, atlas);
      resize.observe(surface);
    };
    atlas.onerror = () => { if (alive) setError(true); };
    atlas.src = SCENE;
    return () => { alive = false; resize.disconnect(); };
  }, []);

  // Animate only a new serial. Unrelated table updates and reconnects cannot replay a payout.
  useLayoutEffect(() => {
    if (serial === seen.current) return;
    seen.current = serial;
    if (!last) {
      // A free spin was taken at another table. The wallet carries the new balance and bonus.
      setRunning(false);
      setPhase('idle');
      setNight(!!bonus);
      setRibs(false);
      setCount(bonus?.left ?? 0);
      setMult(bonus?.mult ?? 1);
      setWin(bonus?.total ?? 0);
      setBanner('');
      frame.current = { phase: 'idle', step: idle, ms: 0, feast: !!bonus };
      paint.current?.(idle, 'idle', 0, undefined, !!bonus, true);
      return;
    }
    const result = last;
    const { steps, free, total, paid, grand } = result;
    const hasDome = steps[0].grid.some(t => t === 'wild' || t === 'double');
    let id = 0, timer = 0, collected = total - paid, stopped = false;
    setStake(result.bet);
    setWin(collected);
    setRibs(false);
    setNight(free);
    setCount(free ? (bonus?.left ?? 0) + 1 : 0);
    setMult(free ? steps[0].mult / 2 ** steps[0].grid.filter(t => t === 'double').length : 1);
    setFill(0);
    setBanner('');
    function draw(step: Step, phase: Phase, ms: number, previous?: Step, feast = free) {
      frame.current = { step, phase, ms, previous, feast };
      paint.current?.(step, phase, ms, previous, feast, false);
    }
    function finish() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(id);
      skip.current = null;
      setPhase('idle');
      setWin(total);
      setRibs(false);
      setNight(!!bonus);
      setCount(bonus?.left ?? 0);
      setMult(bonus?.mult ?? 1);
      draw(finalStep(result), 'idle', 0, undefined, !!bonus);
      const end = free && !bonus;
      const big = tier((end ? total : paid) / result.bet);
      const message = result.jackpot ? 'JACKPOT!' : bonus && !free ? title(grand) : cheers[big] || (end ? 'Feast complete' : '');
      if (message) {
        setBanner(message);
        if (result.jackpot) {
          playPayout(true, 0);
          dinnerBell();
          flourish(4);
        } else if (!free && bonus) {
          dinnerBell();
          if (grand) flourish(4);
        } else if (big) {
          playPayout(true, 0);
          flourish(big);
        }
        timer = window.setTimeout(() => setBanner(''), result.jackpot ? (reduced ? 1800 : 4500) : (reduced ? 1400 : 2800));
      }
      if (!bonus || !free) setRunning(false);
    }
    skip.current = finish;
    if (reduced) { finish(); return () => clearTimeout(timer); }

    function animate(n: number, mode: Phase) {
      const step = steps[n];
      const start = performance.now();
      const duration = mode === 'roll' ? SPIN_MS : mode === 'open' ? 660 : mode === 'drop' ? DROP_MS : WIN_MS;
      let nextStop = 0, shown = -1;
      setPhase(mode);
      if (mode === 'roll') slotRoll();
      if (mode === 'open') dinnerBell();
      if (mode === 'match') {
        setMult(step.mult);
        setFill(Math.min(1, (n + 1) / 4));
        setRibs(step.hits.includes('ribs'));
        cascadeSound(n, step.hits.includes('ribs'));
      }
      const tick = (now: number) => {
        const ms = Math.max(0, now - start);
        if (mode === 'roll' && nextStop < 6 && ms >= stopAt(nextStop)) {
          slotTone(230 + nextStop++ * 40, 0.11, 0.7, 'triangle', 95);
        }
        if (mode === 'match') {
          const value = collected + Math.floor(step.paid * Math.min(1, ms / 650));
          if (value !== shown) { setWin(value); shown = value; }
        }
        draw(step, mode, ms, steps[n - 1]);
        if (ms < duration) { id = requestAnimationFrame(tick); return; }
        if (mode === 'roll' && hasDome) return animate(0, 'open');
        if (mode !== 'match' && step.hits.length) return animate(n, 'match');
        if (mode === 'match' && n + 1 < steps.length) {
          collected += step.paid;
          setRibs(false);
          slotTone(340, 0.24, 0.5, 'sine', 80);
          return animate(n + 1, 'drop');
        }
        finish();
      };
      id = requestAnimationFrame(tick);
    }
    animate(0, 'roll');
    return () => { cancelAnimationFrame(id); clearTimeout(timer); skip.current = null; };
  }, [serial]);

  // Only an explicitly started free-spin series can continue without a tap.
  useEffect(() => {
    if (!play || !running || !bonus || busy || banner || rules) return;
    const timer = window.setTimeout(() => play(bonus.bet), 800);
    return () => clearTimeout(timer);
  }, [running, serial, busy, banner, rules, !!play]);

  const change = (delta: number) => { playChip(); setStake(BETS[index + delta]); };
  const spin = () => {
    if (active) return skip.current?.();
    if (banner) return setBanner('');
    if (busy || !afford || !play) return;
    if (bonus) setRunning(true);
    play(bet);
  };
  const caption = error ? 'Artwork could not load. Reload to retry.' : !ready ? 'Setting the table…'
    : !play ? 'Watching ' + player.name : pending ? 'Spinning…'
    : active ? 'Tap the spin button to skip' : bonus ? title(bonus.grand) + ' · ' + bonus.left + ' free spins left'
    : !afford ? bank < BETS[0] ? 'Out of chips' : 'Lower your bet to spin'
    : last ? 'Last round  ' + money(last.total - last.bet, { sign: true }) : 'Match 9 anywhere · 3 domes for free spins';
  const royal = night && (last?.grand ?? bonus?.grand);
  const backdrop = ribs ? SHOCK : night ? FEAST : SCENE;
  const jackpotHit = banner === 'JACKPOT!' && !!last?.jackpot;
  // Don't spoil a jackpot win by resetting the marquee before the reels settle.
  const shownPot = active && last?.jackpot ? last.jackpot : jackpot?.amount;
  const shownLast = active && last?.jackpot ? null : jackpot?.last ?? null;
  return (
    <section class="sl-room" data-spinning={active && !!play || undefined} aria-label="Le Shoppe De Sloppe">
      <div class="sl-tools">
        {showRules && <button onClick={() => setRules(true)} aria-label="How to play"><CircleHelp size={19}/> Rules</button>}
        <button onClick={() => setMusic(!music)} aria-label="Music" title={music ? 'Turn music off' : 'Turn music on'} aria-pressed={music}><Music size={18}/></button>
        <button onClick={mute} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? <VolumeX size={19}/> : <Volume2 size={19}/>}</button>
        {tools}
      </div>
      {shownPot !== undefined && (
        <div class={'sl-jackpot' + (jackpotHit ? ' hit' : '')} title={shownLast ? `Last won by ${shownLast.name} (${money(shownLast.amount)})` : 'Shared across every slots lounge'}>
          <Trophy size={15} aria-hidden="true" />
          <span class="sl-jackpot-label">Jackpot</span>
          <strong class="sl-jackpot-amount">{money(shownPot)}</strong>
          {shownLast && <span class="sl-jackpot-last">Last: {shownLast.name} ({money(shownLast.amount)})</span>}
        </div>
      )}
      <div class="sl-fit">
        <div class={'sl-cabinet' + (royal ? ' sl-royal' : '')} style={{
          '--scene': 'url(' + backdrop + ')',
          '--portrait': 'url(' + mobileArt(backdrop) + ')',
        }}>
          <div class="sl-window">
            <div class={'sl-stage sl-' + phase + (ribs ? ' sl-shock' : '')}>
              {royal && <div class="sl-lights" aria-hidden="true">
                {Array.from({ length: 15 }, (_,i) => <i key={i} style={{left: (i * 6.6 + 3) + '%', animationDelay: (-i * 0.34) + 's'}} />)}
              </div>}
              <div class="sl-whisker" />
              <div class="sl-whisker right" />
              <div class="sl-piglet" />
              <div class="sl-piglet front" />
              <div class="sl-trough" style={{ '--fill': fill }} />
              <canvas ref={canvas} width="1672" height="941" aria-label={active ? 'Reels spinning' : finalStep(last).grid.join(', ')} />
              {(active && (phase === 'match' || phase === 'drop') || night) &&
                <div class="sl-mult">{night && <span>{royal ? '♛ ' : ''}{count} free</span>}{mult}×</div>}
            </div>
          </div>
          <div class="sl-deck">
            <span class="sl-value sl-bank">Balance <b class={balance >= 10000 ? 'long' : ''}>{money(balance)}</b></span>
            <div class="sl-bet">
              <button disabled={!play || busy || !!bonus || !index} onClick={() => change(-1)} aria-label="Decrease bet">−</button>
              <span>{free ? 'Free' : 'Bet'} {money(bet)}</span>
              <button disabled={!play || busy || !!bonus || index === BETS.length-1} onClick={() => change(1)} aria-label="Increase bet">+</button>
            </div>
            <span class="sl-value sl-win">Win <b class={win >= 10000 ? 'long' : ''}>{money(win)}</b></span>
            <button class="sl-spin" aria-label={active ? 'Skip animation' : label} title={label}
              disabled={!play || (!active && (busy || !afford))} onClick={spin}>
              {active ? '»' : bonus ? count : ''}
            </button>
          </div>
          {banner && <button class={'sl-banner' + (banner === 'Feast complete' ? ' sl-summary' : '') + (jackpotHit ? ' sl-jackpot-banner' : '')} onClick={() => setBanner('')}>
            {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ '--i': i, left: (i * 47 % 100) + '%' }}/>)}
            {(jackpotHit || win >= bet * 40) && <div class="sl-splats" aria-hidden="true">{Array.from({ length: 9 }, (_,i) =>
              <b key={i} style={{left: (i * 37 % 98) + '%', top: (i * 61 % 100) + '%', animationDelay: (i * 0.086) + 's'}} />)}</div>}
            <strong>{banner}</strong>
            <span>{jackpotHit && last?.jackpot ? (bonus && !last.free ? `${money(last.jackpot)} · ${FREE_SPINS} free spins` : money(last.jackpot)) : bonus && !last?.free ? '10 free spins · ' + bonus.mult + '×' : money(win)}</span>
          </button>}
        </div>
      </div>
      <div class={'sl-info' + (corners ? ' has-corners' : '')} role="status">
        {corners && <div class="sl-corner sl-corner-left">{corners[0]}</div>}
        <div class="sl-info-mid">
          <span>{caption}</span>
          {play && bonus && (!active || running) && <button disabled={!!pending} onClick={() => { setBanner(''); setRunning(!running); }}>{running ? 'Pause' : 'Play free spins'}</button>}
        </div>
        {corners && <div class="sl-corner sl-corner-right">{corners[1]}</div>}
      </div>
      {children}
      {rules && <SlotsRules onClose={() => setRules(false)} />}
    </section>
  );
}
