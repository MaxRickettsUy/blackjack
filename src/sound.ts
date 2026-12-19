import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerView, BlackjackView } from '../shared/types.ts';
import type { CrapsView } from '../shared/craps.ts';
import { type Bets, type RouletteView, betTotal } from '../shared/roulette.ts';
import { sideTotal } from '../shared/sidebets.ts';

/**
 * Table sounds. Recorded clips in public/sounds play when they've loaded (all from Pixabay: by
 * oxidvideos, "Taking Playing Card" 522520 and "Placing Poker Chips" 522521; by spinopel, the
 * spinning roulette wheel, 429832; and by freesound_community, "Dice Roll" 37917); until then, or if they fail, a synthesised stand-in plays instead. Browsers only allow audio after the first tap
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
  // A whole spin, 8.3s: the ball running fast (0-3s), slowing (3-5s), bouncing over the frets
  // (5.1-6.8s) and settling; played to 7.6s (WHEEL_FADE). Fetched only at a roulette table (265 KB).
  wheel: { url: '/sounds/wheel.mp3', start: 0, gain: 0.3 },
  // Dice shaken in a hand (0.1-2.4s, quiet) and thrown down (2.74-3.16s). Played from 2.06s: a
  // moment's rattle as they leave the hand, then the clatter as they hit the far end. Recorded
  // quiet (it peaks 18 dB down), hence the gain, set a little under the chips so the throw doesn't
  // jump out. Fetched only at a craps table (64 KB).
  dice: { url: '/sounds/dice.mp3', start: 2.06, gain: 1.7 },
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
// The wheel and the dice wait until someone sits at their table (loadClip).
const LAZY: readonly Clip[] = ['wheel', 'dice'];
if (typeof window !== 'undefined') for (const name of Object.keys(CLIPS) as Clip[]) if (!LAZY.includes(name)) void fetchClip(name);

/** Fetches a clip that isn't loaded straight away, and decodes it once it can be. Safe to repeat. */
function loadClip(name: Clip) {
  if (!clipData.has(name)) void fetchClip(name);
  if (ctx) decodeClips();
}

/** Decodes any clip not ready yet, fetching it again if the first try failed. Safe to repeat. */
function decodeClips() {
  for (const name of Object.keys(CLIPS) as Clip[]) {
    if (clipBuffers.has(name) || !clipData.has(name)) continue;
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

/** A fresh audio context, with its noise for the synthesised sounds, and the clips decoded for it. */
function openContext() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  clipBuffers.clear();
}

/**
 * Set when a resume didn't take: iPhone Safari can leave the context stuck after it was
 * interrupted (another app, the tab in the background), and only a new one plays again.
 */
let stuck = false;

/** Gets the sound going again if it isn't running: on any tap or key, and when the tab comes back. */
function resume() {
  if (!ctx || ctx.state === 'running') return;
  void ctx.resume().catch(() => {});
  // If it's still not running in a moment, the next tap starts over with a new context.
  const c = ctx;
  setTimeout(() => {
    if (ctx === c && c.state !== 'running' && !document.hidden) stuck = true;
  }, 600);
}

function unlock() {
  // A context that's closed or stuck is replaced; only a tap may start a new one on a phone.
  if (ctx && (ctx.state === 'closed' || stuck)) {
    void ctx.close().catch(() => {});
    ctx = null;
    stuck = false;
  }
  if (!ctx) openContext();
  if (!ctx) return;
  decodeClips();
  // Not only 'suspended': iPhone Safari marks a context 'interrupted' when you leave the tab or the
  // app, and it stays silent until resumed.
  resume();
}

if (typeof window !== 'undefined') {
  // Touch browsers only count the end of a tap as permission to play, so listen for that too.
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const)
    window.addEventListener(type, unlock, { capture: true });
  // Back from another tab or app: try to pick the sound up again straight away (a tap will too).
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) resume();
  });
  window.addEventListener('pageshow', () => resume());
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

/** Chip sounds whenever your bet or side bets change while bets are open, however they changed. */
export function useBetSounds(table: BlackjackView, me: PlayerView) {
  const prev = useRef<{ bet: number; betting: boolean } | null>(null);
  const sides = sideTotal(me.sides);
  useEffect(() => {
    const now = { bet: me.bet + sides, betting: table.phase === 'betting' };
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
  }, [me.bet, sides, table.phase]);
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

function countCards(table: BlackjackView, me: string | null = null) {
  const mine = table.players.find((p) => p.id === me);
  const sideWins = mine ? mine.sideResults.filter((r) => r.net > 0).length : 0;
  let dealt = table.dealer.cards.length;
  let hidden = 0;
  for (const c of table.dealer.cards) if ('hidden' in c) hidden++;
  for (const p of table.players) for (const h of p.hands) dealt += h.cards.length;
  return { round: table.round, phase: table.phase, dealt, hidden, sideWins };
}

/**
 * Your winnings being pushed across: the full run of chips, twice for a blackjack. By default just
 * after the dealer's last card settles; roulette waits for the ball.
 */
export function playPayout(blackjack: boolean, delay = 0.3) {
  if (!canPlay()) return;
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
    const now = countCards(table, me);
    const was = prev.current;
    prev.current = now;
    // Nothing on the first state you see: those cards were already on the table.
    if (!was) return;
    // A new round starts from an empty table; within a round, count what's new since last time.
    const added = now.dealt - (now.round === was.round ? was.dealt : 0);
    // A big jump is a reconnect catching up, not a deal.
    if (added > 0 && added <= 3) for (let i = 0; i < added; i++) playDeal(i * 0.09);
    if (now.round === was.round && now.hidden < was.hidden) playFlip();
    // A side bet of yours won as the cards were dealt (Perfect Pairs, Lucky Ladies).
    const mine = table.players.find((p) => p.id === me);
    const sideWins = mine ? mine.sideResults.filter((r) => r.net > 0).length : 0;
    if (now.round === was.round && sideWins > was.sideWins && now.phase !== 'settling') playPayout(false, 0.1);
    // The round has just settled and you came out ahead.
    if (now.phase === 'settling' && was.phase !== 'settling' && now.round === was.round) {
      const mine = table.players.find((p) => p.id === me);
      if (mine?.lastNet && mine.lastNet > 0) playPayout(mine.hands.some((h) => h.outcome === 'blackjack'));
    }
  }, [table]);
}

// ─── Roulette ────────────────────────────────────────────────────────────

/**
 * The ball running round the wheel's wooden track: a low, breathy rumble that pulses as it goes.
 * Returns a function that lets it die away; it stops by itself after `maxSeconds` in any case.
 */
export function playBallRoll(maxSeconds = 8): () => void {
  if (!canPlay() || !noise) return () => {};
  const c = ctx!;
  const at = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 700;
  filter.Q.value = 0.9;
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(0.09 * VOLUME, at + 0.4);
  // A wobble in loudness, the ball's run round the track: a third either way, after the fade.
  const lfo = c.createOscillator();
  lfo.frequency.value = 6.5;
  const depth = c.createGain();
  depth.gain.value = 0.35;
  const wobble = c.createGain();
  wobble.gain.value = 1;
  lfo.connect(depth).connect(wobble.gain);
  src.connect(filter).connect(env).connect(wobble).connect(c.destination);
  src.start(at);
  lfo.start(at);
  let stopped = false;
  const stop = (fade = 0.35) => {
    if (stopped) return;
    stopped = true;
    const t = c.currentTime;
    env.gain.cancelScheduledValues(t);
    env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    src.stop(t + fade + 0.05);
    lfo.stop(t + fade + 0.05);
  };
  const guard = setTimeout(() => stop(0.6), maxSeconds * 1000);
  return () => {
    clearTimeout(guard);
    stop();
  };
}

/** The ball dropping into its pocket: a run of small clicks over the frets, quickening and dying away. */
export function playBallDrop(delay = 0) {
  if (!canPlay()) return;
  let t = ctx!.currentTime + delay;
  let gap = 0.13;
  for (let i = 0; i < 7; i++) {
    swish(t, { from: 2600 + Math.random() * 1600, q: 3, gain: 0.2 * (1 - i * 0.11), attack: 0.002, decay: 0.022 });
    t += gap * (0.85 + Math.random() * 0.3);
    gap *= 0.72;
  }
}

/**
 * Chips as your own bets change: one chip for one placed, the sweep for chips taken off or
 * cleared, and the run of chips for a whole set going down at once (Repeat, ×2, Same bets).
 */
export function playBetChange(was: Bets, now: Bets) {
  const before = betTotal(was);
  const after = betTotal(now);
  if (after === before) return;
  if (after < before) return playChipsClear();
  const grew = Object.keys(now).filter((k) => (now[k] ?? 0) > (was[k] ?? 0));
  if (grew.length === 1) playChip();
  else playChipRiffle();
}

/** When the recorded spin fades, in seconds from the wheel starting: once the ball has settled. */
const WHEEL_FADE = { from: 6.9, to: 7.6 };

/**
 * The recorded spin, from the ball's launch to it settling, or null if it isn't ready. It starts
 * with the wheel, and its bounces (5.1-6.8s in) fall on the wheel's drop: the number comes 5s in
 * and the ball hops into its pocket from 0.18s to 1.8s after (Wheel.tsx). Played at its own speed,
 * so the bounces stay in step, and faded out once the ball has settled rather than left to run on
 * for its last second and a half. Returns a function that fades it out early.
 */
function playWheelClip(): (() => void) | null {
  const buffer = clipBuffers.get('wheel');
  if (!canPlay() || !buffer) return null;
  const c = ctx!;
  const at = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const env = c.createGain();
  const level = CLIPS.wheel.gain * VOLUME;
  env.gain.setValueAtTime(level, at);
  env.gain.setValueAtTime(level, at + WHEEL_FADE.from);
  env.gain.linearRampToValueAtTime(0, at + WHEEL_FADE.to);
  src.connect(env).connect(c.destination);
  src.start(at, CLIPS.wheel.start);
  src.stop(at + WHEEL_FADE.to + 0.05);
  let ended = false;
  src.onended = () => (ended = true);
  return () => {
    if (ended) return;
    ended = true;
    const t = c.currentTime;
    env.gain.cancelScheduledValues(t);
    env.gain.setValueAtTime(env.gain.value, t);
    env.gain.linearRampToValueAtTime(0, t + 0.3);
    // Older Safari refuses a second stop() (one is already set for the fade's end); the fade alone
    // silences it then.
    try {
      src.stop(t + 0.35);
    } catch {
      /* faded out all the same */
    }
  };
}

/**
 * Roulette's table sounds: the recorded spin from the wheel starting to the ball settling, or,
 * until it has loaded, a synthesised rumble that gives way to a clatter as the number comes in
 * (in step with the wheel's drop: the ball leaves the track 0.2s after); and your winnings once it's
 * settled.
 */
export function useRouletteSounds(table: RouletteView, me: string | null) {
  const prev = useRef<{ phase: string; spin: number } | null>(null);
  const stopRoll = useRef<(() => void) | null>(null);
  /** This spin's sound is the recording, which has its own clatter. */
  const recorded = useRef(false);
  useEffect(() => {
    loadClip('wheel');
    return () => stopRoll.current?.();
  }, []);
  useEffect(() => {
    const now = { phase: table.phase, spin: table.spin };
    const was = prev.current;
    prev.current = now;
    if (!was) return;
    if (now.phase === 'spinning' && (was.phase !== 'spinning' || was.spin !== now.spin)) {
      stopRoll.current?.();
      const clip = playWheelClip();
      recorded.current = !!clip;
      stopRoll.current = clip ?? playBallRoll();
    }
    if (now.phase === 'landed' && was.phase === 'spinning' && !recorded.current) {
      const stop = stopRoll.current;
      stopRoll.current = null;
      setTimeout(() => stop?.(), 200);
      playBallDrop(0.2);
    }
    if (now.phase === 'landed' && was.phase === 'spinning') {
      const mine = table.players.find((p) => p.id === me);
      // Paid once the ball has settled, as the winnings fly to the players (PAY_AFTER in RouletteTable).
      if (mine?.lastNet && mine.lastNet > 0 && betTotal(mine.bets) > 0) playPayout(false, 2.4);
    }
    if (now.phase === 'betting') {
      // A spin cut short (a restart) stops its sound; one that ran its course has finished.
      if (was.phase === 'spinning') stopRoll.current?.();
      stopRoll.current = null;
      // Same bets: your chips go straight back down as betting opens.
      const mine = table.players.find((p) => p.id === me);
      if (was.phase === 'landed' && mine && betTotal(mine.bets) > 0) playChipRiffle();
    }
  }, [table.phase, table.spin]);
}

// ─── Craps ──────────────────────────────────────────────────────────────

/**
 * One die striking something hard: a sharp, slightly tuned clack, the sound of acetate dice. A
 * short ping (the die ringing) under a burst of filtered noise (the hit), both gone in a few
 * hundredths of a second.
 */
function clack(at: number, gain: number, pitch = 1) {
  if (!ctx) return;
  swish(at, { from: 3400 * pitch, q: 4, gain: gain * 0.8, attack: 0.001, decay: 0.03 });
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = (1900 + Math.random() * 500) * pitch;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain * 0.35 * VOLUME, at + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
  osc.connect(env).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.06);
}

/** A die landing on the felt: a soft, low thud. */
function thud(at: number, gain: number) {
  swish(at, { from: 700 + Math.random() * 200, to: 420, q: 1.2, gain, attack: 0.002, decay: 0.05 });
}

/**
 * A throw, in step with the dice crossing the tray (CrapsTable's 1.5s throw), which reach the back
 * wall about 0.8s in. The recording, started 0.12s after the throw so its clatter (0.68s into the
 * part played) lands on the wall; or, until it has loaded, a synthesised one: a couple of soft
 * landings on the felt, the two dice cracking off the far end, then bounces back that quicken
 * and die away as they settle.
 */
export function playDiceThrow() {
  if (!canPlay()) return;
  if (clip('dice', { delay: 0.12, length: 1.1 })) return;
  const t = ctx!.currentTime;
  thud(t + 0.32, 0.12);
  thud(t + 0.5, 0.1);
  clack(t + 0.62, 0.12, 0.9);
  // The far end: both dice, a beat apart.
  clack(t + 0.8, 0.34);
  clack(t + 0.835, 0.28, 1.08);
  let at = t + 0.98;
  let gap = 0.16;
  for (let i = 0; i < 6; i++) {
    if (i % 2) thud(at, 0.08 * (1 - i * 0.12));
    else clack(at, 0.16 * (1 - i * 0.13), 0.95 + Math.random() * 0.15);
    at += gap * (0.8 + Math.random() * 0.4);
    gap *= 0.7;
  }
}

/**
 * Craps' table sounds: the dice as they're thrown, and once they've landed, your winnings pushed
 * across (with the stickman's call) or your chips swept, when the throw did something to your bets.
 */
export function useCrapsSounds(table: CrapsView, me: string | null) {
  const prev = useRef<{ phase: string; throws: number } | null>(null);
  useEffect(() => loadClip('dice'), []);
  useEffect(() => {
    const now = { phase: table.phase, throws: table.throws };
    const was = prev.current;
    prev.current = now;
    if (!was) return;
    if (now.phase === 'throwing' && was.phase !== 'throwing') playDiceThrow();
    if (now.phase === 'result' && was.phase === 'throwing') {
      const mine = table.players.find((p) => p.id === me);
      // Paid as the winnings fly to the players (PAY_AFTER in CrapsTable).
      if (mine?.lastNet && mine.lastNet > 0) playPayout(false, 0.5);
      else if (mine?.lastNet && mine.lastNet < 0) setTimeout(playChipsClear, 400);
    }
  }, [table.phase, table.throws]);
}

// ─── Shoveltoss ──────────────────────────────────────────────────────────

/** The shovel going up: a few swishes as it turns over, fading as it climbs. */
function playShovelUp() {
  if (!canPlay()) return;
  const t = ctx!.currentTime;
  for (let i = 0; i < 4; i++) swish(t + i * 0.135, { from: 520 - i * 60, to: 260, q: 0.9, gain: 0.22 * (1 - i * 0.2), attack: 0.03, decay: 0.12 });
}

/** The shovel coming down: a dull thud into the dirt, a knock for a stick's blade biting in, or a bounce off the grass. */
function playShovelDown(landing: string) {
  if (!canPlay()) return;
  const t = ctx!.currentTime;
  if (landing === 'out') {
    thud(t, 0.16);
    thud(t + 0.16, 0.08);
    return;
  }
  thud(t, 0.26);
  swish(t + 0.01, { from: 1800, to: 900, q: 0.7, gain: 0.08, attack: 0.002, decay: 0.12 }); // the dirt
  if (landing === 'stick' || landing === 'perfect') clack(t + 0.02, 0.14, 0.7);
}

/** Shoveltoss's sounds: the toss, the landing, and your winnings pushed across or your chips swept. */
export function useShoveltossSounds(table: { phase: string; toss: number; landing: string | null; players: { id: string; lastNet: number | null }[] }, me: string | null) {
  const prev = useRef<{ phase: string; toss: number } | null>(null);
  useEffect(() => {
    const now = { phase: table.phase, toss: table.toss };
    const was = prev.current;
    prev.current = now;
    if (!was) return;
    if (now.phase === 'tossing' && was.phase !== 'tossing') playShovelUp();
    if (now.phase === 'landed' && was.phase === 'tossing' && table.landing) {
      // As the shovel hits the ground at the end of its drop (DROP in ShoveltossTable).
      const landing = table.landing;
      setTimeout(() => playShovelDown(landing), 390);
      const mine = table.players.find((p) => p.id === me);
      if (mine?.lastNet && mine.lastNet > 0) playPayout(landing === 'perfect', 0.9);
      else if (mine?.lastNet && mine.lastNet < 0) setTimeout(playChipsClear, 900);
    }
  }, [table.phase, table.toss]);
}

// ─── Baccarat ────────────────────────────────────────────────────────────

/**
 * Baccarat's sounds: a swish for each card out of the shoe (the four of the deal one after
 * another), the turn-over as each card is shown, and your winnings pushed across or your chips
 * swept at the result.
 */
export function useBaccaratSounds(
  table: { phase: string; round: number; hands: { player: { id: string; hidden?: true }[]; banker: { id: string; hidden?: true }[] }; players: { id: string; lastNet: number | null; bets: Record<string, number | undefined> }[] },
  me: string | null,
) {
  const prev = useRef<{ round: number; out: number; up: number; phase: string } | null>(null);
  useEffect(() => {
    const cards = [...table.hands.player, ...table.hands.banker];
    const now = { round: table.round, out: cards.length, up: cards.filter((c) => !c.hidden).length, phase: table.phase };
    const was = prev.current;
    prev.current = now;
    if (!was) return;
    const before = was.round === now.round ? was : { out: 0, up: 0, phase: 'betting' };
    // As the cards leave the shoe (DEAL_STEP apart in BaccaratTable).
    for (let i = 0; i < now.out - before.out; i++) playDeal(i * 0.26);
    if (now.up > before.up) playFlip();
    if (now.phase === 'result' && before.phase !== 'result') {
      const mine = table.players.find((p) => p.id === me);
      if (mine?.lastNet && mine.lastNet > 0) playPayout(false, 0.5);
      else if (mine?.lastNet && mine.lastNet < 0) setTimeout(playChipsClear, 1_100);
    }
  }, [table.round, table.phase, table.hands.player.length, table.hands.banker.length, table.hands.player.filter((c) => !c.hidden).length, table.hands.banker.filter((c) => !c.hidden).length]);
}

/** Slots voices share the table's volume, mute switch and user-gesture audio unlock. */
export function slotTone(hz: number, seconds: number, volume: number, type: OscillatorType = 'sine', end = hz, delay = 0) {
  if (!canPlay()) return;
  const c = ctx!;
  const start = c.currentTime + delay;
  const wave = c.createOscillator();
  const gain = c.createGain();
  wave.type = type;
  wave.frequency.setValueAtTime(hz, start);
  wave.frequency.exponentialRampToValueAtTime(end, start + seconds);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume * VOLUME, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  wave.connect(gain).connect(c.destination);
  wave.start(start);
  wave.stop(start + seconds);
}

export function slotRoll() {
  if (!canPlay()) return;
  for (let i = 0; i < 8; i++) {
    swish(ctx!.currentTime + 0.07 * i, { from: 700, to: 150, q: 0.9, gain: 0.28, attack: 0.02, decay: 0.14 });
  }
}
