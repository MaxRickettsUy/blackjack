import { useEffect, useRef, useState } from 'preact/hooks';
import type { TableView } from '../shared/types.ts';

/**
 * Card sounds, synthesised with Web Audio so there are no files to load: a short filtered noise
 * burst reads as a card snapping onto felt. Browsers only allow audio after the first tap or key,
 * so the context is created then.
 */

const MUTE_KEY = 'holecard.muted';
const MUTE_EVENT = 'holecard:muted';

/** Overall loudness; every sound is scaled by this. */
const VOLUME = 0.16;

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

let muted = readMuted();

function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

if (typeof window !== 'undefined') {
  // Touch browsers only count the end of a tap as permission to play, so listen for that too.
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const)
    window.addEventListener(type, unlock, { capture: true });
}

/**
 * One breath of white noise through a broad band-pass filter that can glide in pitch, which is
 * what makes it read as a card sliding rather than something being struck. (Picked by ear from
 * a set of variants: this one sits best between "clunky" and "metallic".)
 */
function swish(
  at: number,
  { from, to = from, q, gain, attack, decay }: { from: number; to?: number; q: number; gain: number; attack: number; decay: number },
) {
  if (!ctx || !noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2; // no two cards sound quite alike
  const vary = 0.94 + Math.random() * 0.12;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from * vary, at);
  filter.frequency.exponentialRampToValueAtTime(to * vary, at + attack + decay);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain * VOLUME, at + attack); // eases in, no click
  env.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  src.connect(filter).connect(env).connect(ctx.destination);
  src.start(at, Math.random() * 0.1);
  src.stop(at + attack + decay + 0.02);
}

function canPlay() {
  return !muted && !!ctx && ctx.state === 'running' && !document.hidden;
}

/** A card sliding out of the shoe across the felt: one airy swish, with the faintest landing. */
export function playDeal(delay = 0) {
  if (!canPlay()) return;
  const t = ctx!.currentTime + delay;
  swish(t, { from: 5200, to: 2600, q: 0.6, gain: 0.14, attack: 0.018, decay: 0.1 });
  swish(t + 0.085, { from: 3000, q: 0.8, gain: 0.04, attack: 0.004, decay: 0.03 });
}

/** The dealer turning the hole card over: a quicker, lighter swish. */
export function playFlip() {
  if (!canPlay()) return;
  const t = ctx!.currentTime;
  swish(t, { from: 3400, to: 4800, q: 0.7, gain: 0.1, attack: 0.012, decay: 0.07 });
}

export function useMuted(): [boolean, () => void] {
  const [m, setM] = useState(muted);
  useEffect(() => {
    const sync = () => setM(muted);
    window.addEventListener(MUTE_EVENT, sync);
    return () => window.removeEventListener(MUTE_EVENT, sync);
  }, []);
  const toggle = () => {
    muted = !muted;
    // Turning sound on plays a card, so you can hear the level straight away.
    if (!muted) {
      unlock();
      void ctx?.resume().then(() => playDeal());
    }
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      /* per-viewer convenience only */
    }
    window.dispatchEvent(new Event(MUTE_EVENT));
  };
  return [m, toggle];
}

function countCards(table: TableView) {
  let dealt = table.dealer.cards.length;
  let hidden = 0;
  for (const c of table.dealer.cards) if ('hidden' in c) hidden++;
  for (const p of table.players) for (const h of p.hands) dealt += h.cards.length;
  return { round: table.round, dealt, hidden };
}

/** Plays a sound for each card that lands and for the hole card turning over. */
export function useTableSounds(table: TableView | null) {
  const prev = useRef<ReturnType<typeof countCards> | null>(null);
  useEffect(() => {
    if (!table) {
      prev.current = null;
      return;
    }
    const now = countCards(table);
    const was = prev.current;
    prev.current = now;
    // Nothing on the first state you see: those cards were already on the table.
    if (!was) return;
    // A new round starts from an empty table; within a round, count what's new since last time.
    const added = now.dealt - (now.round === was.round ? was.dealt : 0);
    // A big jump is a reconnect catching up, not a deal.
    if (added > 0 && added <= 3) for (let i = 0; i < added; i++) playDeal(i * 0.09);
    if (now.round === was.round && now.hidden < was.hidden) playFlip();
  }, [table]);
}
