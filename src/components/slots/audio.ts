import { useEffect, useRef } from 'preact/hooks';
import { slotTone } from '../../sound.ts';

const pitch = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** An original musette in 3/4. Two slightly detuned reeds over alternating bass and chords. */
export function useMusette(on: boolean, feast: boolean, fast: boolean) {
  const beat = useRef(0);
  useEffect(() => {
    if (!on) return;
    const tune = feast
      ? [76, 79, 84, 83, 81, 79, 77, 81, 84, 86, 84, 81, 79, 83, 86, 89, 88, 86, 84, 79, 76, 79, 81, 83]
      : [69, 72, 76, 81, 79, 76, 77, 76, 74, 69, 72, 74, 76, 74, 71, 68, 71, 74, 72, 71, 69, 64, 68, 71];
    const chords = feast ? [[48,52,55],[53,57,60],[43,47,50],[48,52,55]] : [[45,48,52],[50,53,57],[40,44,47],[45,48,52]];
    const tick = () => {
      const i = beat.current++ % tune.length;
      const chord = chords[Math.floor(i / 6)];
      if (i % 3 === 0) slotTone(pitch(chord[0]), 0.37, 0.3, 'triangle');
      else for (const n of chord) slotTone(pitch(n + 12), 0.18, 0.06, 'triangle');
      for (const ratio of [1, 1.006]) slotTone(pitch(tune[i]) * ratio, 0.34, 0.048, 'sawtooth');
    };
    const timer = window.setInterval(tick, fast ? 155 : feast ? 211 : 285);
    return () => clearInterval(timer);
  }, [on, feast, fast]);
}

export function dinnerBell() {
  for (const delay of [0, 0.24]) {
    slotTone(1319, 0.82, 0.48, 'sine', 1319, delay);
    slotTone(2670, 0.38, 0.2, 'sine', 2670, delay);
  }
}

export function cascadeSound(index: number, ribs: boolean) {
  const note = pitch(65 + Math.min(index, 8) * 2);
  for (const [i, ratio] of [1, 1.25, 1.5, 2].entries()) slotTone(note * ratio, 0.32, 0.42, 'triangle', note * ratio, i * 0.065);
  if (ribs) {
    slotTone(490, 0.38, 0.35, 'triangle', 135, 0.22);
  } else {
    for (const delay of [0.21, 0.36]) slotTone(580, 0.16, 0.18, 'sawtooth', 1250, delay);
  }
}

/** Brass-like rising chords for the buffet and increasingly long win flourishes. */
export function flourish(level: number) {
  const notes = [60, 64, 67, 72, 76, 79, 84, 88].slice(0, 3 + level);
  for (const [i, n] of notes.entries()) {
    const length = i === notes.length - 1 ? 0.65 : 0.23;
    slotTone(pitch(n), length, 0.28, 'triangle', pitch(n), i * 0.085);
    slotTone(pitch(n - 12), length, 0.05, 'sawtooth', pitch(n - 12), i * 0.085);
  }
}
