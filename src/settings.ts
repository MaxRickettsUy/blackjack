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

/** Show the number on each hand. Off, you count your own; Blackjack, Bust and results still show. */
export const useShowTotals = () => useBoolSetting('holecard.showTotals', true);
