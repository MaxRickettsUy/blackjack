import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerView, BlackjackView } from '../shared/types.ts';

/**
 * Table sounds. Recorded clips in public/sounds play when they've loaded (both from Pixabay, by
 * oxidvideos: "Taking Playing Card" 522520 and "Placing Poker Chips" 522521); until then, or if
 * they fail, a synthesised stand-in plays instead. Browsers only allow audio after the first tap
 * or key, so the context is created then.
 */

const MUTE_KEY = 'holecard.muted';
const MUTE_EVENT = 'holecard:muted';

/** Overall loudness; every sound is scaled by this. */
const VOLUME = 0.16;

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/**
 * The recorded clips, with where the sound actually starts (both files open with silence) and how
 * much to scale them: they're mastered to full scale, far hotter than the synthesised sounds.
 */
const CLIPS = {
  card: { url: '/sounds/card.mp3', start: 0.17, gain: 0.5 },
  // Several chips set down in turn: the first clack is 0.11-0.20s, the run ends by 0.36s.
  chips: { url: '/sounds/chips.mp3', start: 0.1, gain: 0.22 },
} as const;
type Clip = keyof typeof CLIPS;

const clipData = new Map<Clip, Promise<ArrayBuffer | null>>();
const clipBuffers = new Map<Clip, AudioBuffer>();

function fetchClip(name: Clip) {
  const p = fetch(CLIPS[name].url)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  clipData.set(name, p);
  return p;
}

// Fetch the files straight away; they can only be decoded once there's an audio context.
if (typeof window !== 'undefined') for (const name of Object.keys(CLIPS) as Clip[]) void fetchClip(name);

/** Decodes any clip not ready yet, fetching it again if the first try failed. Safe to repeat. */
function decodeClips() {
  for (const name of Object.keys(CLIPS) as Clip[]) {
    if (clipBuffers.has(name)) continue;
    void clipData.get(name)!.then((buf) => {
      const data = buf ?? null;
      if (!data) return void fetchClip(name);
      if (!ctx || clipBuffers.has(name)) return;
      // The callback form, which older iPhone Safari needs; newer browsers accept it too.
      ctx.decodeAudioData(
        data.slice(0),
        (decoded) => clipBuffers.set(name, decoded),
        () => {
          /* keep the synthesised stand-in */
        },
      );
    });
  }
}

// A change to this file reloads the page in development. Hot-swapping it would leave the old
// copy, with its own audio context and synthesised sounds, still wired into parts of the page.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());

/**
 * Plays part of a recorded clip, a touch faster or slower each time so repeats don't sound
 * identical. Returns false if the clip isn't ready, so the caller can fall back.
 */
function clip(name: Clip, { delay = 0, length, gain = 1, rate = 1 }: { delay?: number; length?: number; gain?: number; rate?: number } = {}) {
  const buffer = clipBuffers.get(name);
  if (!ctx || !buffer) return false;
  const c = CLIPS[name];
  const at = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
  const env = ctx.createGain();
  const level = c.gain * gain * VOLUME * (0.9 + Math.random() * 0.2);
  env.gain.setValueAtTime(level, at);
  src.connect(env).connect(ctx.destination);
  if (length) {
    // Cut it short with a quick fade, not a click.
    env.gain.setValueAtTime(level, at + length - 0.015);
    env.gain.linearRampToValueAtTime(0, at + length);
    src.start(at, c.start, length + 0.01);
  } else {
    src.start(at, c.start);
  }
  return true;
}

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
  decodeClips();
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
  if (clip('card', { delay })) return;
  const t = ctx!.currentTime + delay;
  swish(t, { from: 5200, to: 2600, q: 0.6, gain: 0.14, attack: 0.018, decay: 0.1 });
  swish(t + 0.085, { from: 3000, q: 0.8, gain: 0.04, attack: 0.004, decay: 0.03 });
}

/** The dealer turning the hole card over: a quicker, lighter swish. */
export function playFlip() {
  if (!canPlay()) return;
  // The same card, pitched up and lighter, so the turn-over is told apart from a deal.
  if (clip('card', { gain: 0.8, rate: 1.2 })) return;
  const t = ctx!.currentTime;
  swish(t, { from: 3400, to: 4800, q: 0.7, gain: 0.1, attack: 0.012, decay: 0.07 });
}

/**
 * A chip set down on the stack: two tiny clicks a few milliseconds apart, the chip landing and
 * settling. Short and only lightly tuned, so it reads as clay, not metal.
 */
export function playChip(delay = 0) {
  if (!canPlay()) return;
  if (clip('chips', { delay, length: 0.1 })) return; // just the first chip
  const t = ctx!.currentTime + delay;
  swish(t, { from: 3600, q: 1.8, gain: 0.22, attack: 0.002, decay: 0.03 });
  swish(t + 0.022, { from: 2900, q: 1.8, gain: 0.12, attack: 0.002, decay: 0.025 });
}

/** Fiddling with your own chips: the run of chips, at a slightly different speed each time. */
export function playChipRiffle() {
  if (!canPlay()) return;
  if (clip('chips', { rate: 0.9 + Math.random() * 0.25, gain: 0.85 })) return;
  for (let i = 0; i < 3; i++) playChip(i * 0.06);
}

/** Chips swept off the bet: a quick, fading rattle. */
export function playChipsClear() {
  if (!canPlay()) return;
  if (clip('chips', { rate: 1.1 })) return; // the whole run, a little quicker
  for (let i = 0; i < 4; i++) {
    const t = ctx!.currentTime + i * 0.035 + Math.random() * 0.01;
    swish(t, { from: 3300 - i * 150, q: 1.6, gain: 0.18 * (1 - i * 0.2), attack: 0.002, decay: 0.028 });
  }
}

/** Chip sounds whenever your bet changes while bets are open, however it was changed. */
export function useBetSounds(table: BlackjackView, me: PlayerView) {
  const prev = useRef<{ bet: number; betting: boolean } | null>(null);
  useEffect(() => {
    const now = { bet: me.bet, betting: table.phase === 'betting' };
    const was = prev.current;
    prev.current = now;
    // Only changes made during betting: not the first state you see, nor the server's own resets.
    if (!was || !was.betting || !now.betting || was.bet === now.bet) return;
    if (now.bet === 0) playChipsClear();
    else if (now.bet > was.bet * 1.5 && was.bet > 0) {
      // Doubling: a few chips go on, so the whole run.
      if (canPlay() && !clip('chips')) {
        playChip();
        playChip(0.07);
      }
    } else playChip();
  }, [me.bet, table.phase]);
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

function countCards(table: BlackjackView) {
  let dealt = table.dealer.cards.length;
  let hidden = 0;
  for (const c of table.dealer.cards) if ('hidden' in c) hidden++;
  for (const p of table.players) for (const h of p.hands) dealt += h.cards.length;
  return { round: table.round, phase: table.phase, dealt, hidden };
}

/** Your winnings being pushed across: the full run of chips, twice for a blackjack. */
export function playPayout(blackjack: boolean) {
  if (!canPlay()) return;
  const delay = 0.3; // just after the dealer's last card settles
  if (!clip('chips', { delay })) {
    playChip(delay);
    playChip(delay + 0.08);
    playChip(delay + 0.16);
  }
  if (blackjack) clip('chips', { delay: delay + 0.28, gain: 0.8, rate: 1.05 });
}

/** Plays a sound for each card that lands, the hole card turning over, and your winnings. */
export function useTableSounds(table: BlackjackView | null, me: string | null) {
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
    // The round has just settled and you came out ahead.
    if (now.phase === 'settling' && was.phase !== 'settling' && now.round === was.round) {
      const mine = table.players.find((p) => p.id === me);
      if (mine?.lastNet && mine.lastNet > 0) playPayout(mine.hands.some((h) => h.outcome === 'blackjack'));
    }
  }, [table]);
}
