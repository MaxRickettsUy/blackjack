import { useEffect, useState } from 'preact/hooks';

/**
 * Per-device preferences from the menu's Settings tab, kept in localStorage. Every component that
 * reads one updates together when it changes.
 */

const EVENT = 'holecard:settings';

function read(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function useBoolSetting(key: string, fallback: boolean): [boolean, (on: boolean) => void] {
  const [value, setValue] = useState(() => read(key, fallback));
  useEffect(() => {
    const sync = () => setValue(read(key, fallback));
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const set = (on: boolean) => {
    try {
      localStorage.setItem(key, on ? '1' : '0');
    } catch {
      /* a per-device convenience only */
    }
    setValue(on);
    window.dispatchEvent(new Event(EVENT));
  };
  return [value, set];
}

/**
 * Show the number on each blackjack hand, and your poker hand's name on your cards. Off, you count
 * your own; Blackjack, Bust, results and the showdown still show. Switched in Settings, or by
 * clicking your own cards (useTotalsToggle).
 */
export const useShowTotals = () => useBoolSetting('holecard.showTotals', true);

/**
 * Makes your own cards a switch for the totals (blackjack) or your hand's name (poker): click or
 * tap them, or focus them and press Enter or Space. Spread onto the element holding the cards.
 */
export function useTotalsToggle(what: 'total' | 'hand name') {
  const [on, set] = useShowTotals();
  const toggle = () => set(!on);
  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-pressed': on,
    'aria-label': on ? `Hide your ${what}` : `Show your ${what}`,
    title: on ? `Click your cards to hide the ${what}` : `Click your cards to show the ${what}`,
    onClick: toggle,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggle();
    },
  };
}

/**
 * Craps: the dice thrown across the felt, from its right-hand edge to the left, and coming
 * to rest on the layout, rather than tumbling in their own tray above it. An experiment for now,
 * off by default; switched in the craps table menu.
 */
export const useDiceOnFelt = () => useBoolSetting('holecard.diceOnFelt', false);

export const useSlotMusic = () => useBoolSetting('holecard.slotMusic', true);
