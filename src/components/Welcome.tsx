import { useEffect, useState } from 'preact/hooks';
import type { Profile } from '../../shared/types.ts';
import { money } from '../format.ts';
import { markWelcomed, playerToken, welcomed } from '../net.ts';
import { playChip, playChipRiffle } from '../sound.ts';
import { chipLabel, toCasinoChips } from './Chip.tsx';

/** Sent when the welcome closes, so the daily game's offer can wait its turn (src/components/Daily.tsx). */
export const WELCOME_CLOSED = 'buddies:welcome-closed';
let welcomeShowing = false;
/** Whether the welcome is on screen now. */
export const welcomeOpen = () => welcomeShowing;

/** What everyone starts with (server/rules.ts). */
const STARTING_BANKROLL = 1000;

/**
 * Whether to greet someone: once, the first time they come to the casino, before they have a
 * bankroll. Someone who already has one is marked as greeted without seeing it. `?welcome` in the
 * address shows it again, to see it while working on it.
 */
function useWelcome(): [boolean, () => void] {
  const [show, setShowState] = useState(false);
  const setShow = (on: boolean) => {
    welcomeShowing = on;
    setShowState(on);
    if (!on) window.dispatchEvent(new Event(WELCOME_CLOSED));
  };
  useEffect(() => {
    let mounted = true;
    // Gone while still open (without being closed): it's no longer on screen, so nothing that waits
    // its turn behind it (the daily game's offer) should go on waiting.
    const gone = () => {
      mounted = false;
      if (welcomeShowing) {
        welcomeShowing = false;
        window.dispatchEvent(new Event(WELCOME_CLOSED));
      }
    };
    if (new URLSearchParams(location.search).has('welcome')) {
      setShow(true);
      return gone;
    }
    if (welcomed()) return gone;
    void (async () => {
      try {
        const res = await fetch('/api/profile', { headers: { 'x-player-token': playerToken() } });
        const p = (await res.json()) as Profile | null;
        if (p) markWelcomed();
        else if (mounted) setShow(true);
      } catch {
        /* no greeting rather than a wrong one */
      }
    })();
    return gone;
  }, []);
  const close = () => {
    markWelcomed();
    setShow(false);
  };
  return [show, close];
}

// The scene, in px: chips this size, stacks this far apart, each chip this much above the last.
const CHIP = 46;
const GAP = 16;
const STEP = 5;
/** The art's height, where the amount sits (its middle), and where the stacks stand. */
const ART_H = 200;
const AMOUNT_Y = 52;
const STACKS_Y = ART_H - 30;

/** When the amount bursts, when the first chip lands after it, and how far apart chips land (ms). */
const BURST = 1300;
const FIRST_CHIP = BURST + 150;
const CHIP_GAP = 70;
const CHIP_FLIGHT = 520;

/**
 * The welcome for someone new: "$1,000" appears, bursts, and comes down as chips in four stacks
 * ($500, $400, $75, $25: a few of each, as a dealer would hand it over), then a word on what it's
 * for and the way in.
 */
export function Welcome() {
  const [show, close] = useWelcome();
  if (!show) return null;
  return <WelcomeScene onClose={close} />;
}

function WelcomeScene({ onClose }: { onClose: () => void }) {
  const stacks = [...toCasinoChips(STARTING_BANKROLL)];
  const k = stacks.length;
  let order = 0;
  const chips = stacks.map(([value, count], i) => {
    // From the middle of the amount to this chip's place, so each seems to break off it.
    const fx = -(i - (k - 1) / 2) * (CHIP + GAP);
    return {
      value,
      count,
      fx,
      delays: Array.from({ length: count }, (_, j) => {
        const fy = AMOUNT_Y - (STACKS_Y - j * STEP - CHIP / 2);
        return { fy, delay: FIRST_CHIP + order++ * CHIP_GAP };
      }),
    };
  });
  const settled = FIRST_CHIP + order * CHIP_GAP + CHIP_FLIGHT;

  // Each chip clicks as it lands, if sound is on and the browser lets it play yet.
  useEffect(() => {
    for (let n = 0; n < order; n++) playChip((FIRST_CHIP + n * CHIP_GAP + CHIP_FLIGHT * 0.8) / 1000);
  }, []);

  const go = () => {
    playChipRiffle();
    onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div class="overlay welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div class="unlock-card welcome-card" style={{ '--burst': `${BURST}ms`, '--settled': `${settled}ms` }}>
        <p class="unlock-kicker">Welcome to buddies.casino</p>
        <div class="welcome-art" style={{ height: `${ART_H}px` }} aria-hidden="true">
          <span class="welcome-amount" style={{ top: `${AMOUNT_Y}px` }}>
            {money(STARTING_BANKROLL)}
          </span>
          <div class="welcome-stacks" style={{ top: `${STACKS_Y}px`, gap: `${GAP}px` }}>
            {chips.map((s) => (
              <div key={s.value} class="welcome-stack">
                <div class="stack" style={{ '--chip': `${CHIP}px`, height: `${CHIP + (s.count - 1) * STEP}px` }}>
                  {s.delays.map((c, j) => (
                    <span
                      key={j}
                      class={`chip chip-${s.value} in-stack welcome-chip`}
                      style={{ bottom: `${j * STEP}px`, '--fx': `${s.fx}px`, '--fy': `${c.fy}px`, animationDelay: `${c.delay}ms` }}
                    >
                      <span class="chip-face">{chipLabel(s.value)}</span>
                    </span>
                  ))}
                </div>
                <span class="welcome-stack-value">{money(s.value * s.count)}</span>
              </div>
            ))}
          </div>
        </div>
        <div class="welcome-words">
          <h2 id="welcome-title" class="unlock-title">
            Your {money(STARTING_BANKROLL)} bankroll
          </h2>
          <p class="unlock-text">Don't blow it all at once… or do. Have fun!</p>
          <div class="unlock-actions">
            <button type="button" class="btn primary" onClick={go} autoFocus>
              Let's play
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
