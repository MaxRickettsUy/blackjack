import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

/** In-app navigation function supplied by App so every internal link uses the same SPA transition. */
export const Navigate = createContext<((to: string) => void) | null>(null);

export const useNavigate = () => useContext(Navigate);

/** Plain clicks move inside the app; modified or middle clicks keep the browser's normal link behaviour. */
export function navClick(path: string, go: ((path: string) => void) | null | undefined) {
  if (!go) return undefined;
  return (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(path);
  };
}
