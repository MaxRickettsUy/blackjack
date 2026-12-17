import { useEffect, useState } from 'preact/hooks';
import { BUYBACK_MAX, type BuybackMove, type BuybackView } from '../../shared/buyback.ts';
import { money } from '../format.ts';
import { playerToken } from '../net.ts';
import { BuybackModal } from './Buyback.tsx';
import { claim, release, whenFree } from '../dialogs.ts';

/**
 * The weekly game (server/daily.ts, still "daily" in the code): once a week, whatever your
 * bankroll, one of the buyback games on the house. Offered when you come to the casino, on the lobby or straight back at your table,
 * in the welcome's card; it plays in the buyback card. `?daily` in the address offers it again
 * in development.
 */

/** Tells the lobby to fetch your bankroll again, once the week's winnings are in it. */
export const BANKROLL_CHANGED = 'buddies:bankroll';

/** Turned down this visit: not offered again until the page is opened anew. */
let notNow = false;

async function daily<T>(path: string, body?: unknown): Promise<T> {
  let tz: string | undefined;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* the server uses UTC */
  }
  const res = await fetch(`/api/daily${path}`, {
    method: body === undefined && path === '' ? 'GET' : 'POST',
    headers: { 'x-player-token': playerToken(), 'content-type': 'application/json', ...(tz ? { 'x-time-zone': tz } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const out = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(out.error ?? "Couldn't reach the casino. Try again.");
  return out;
}

export function Daily() {
  const [stage, setStage] = useState<'none' | 'offer' | 'playing'>('none');
  const [view, setView] = useState<BuybackView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const again = import.meta.env.DEV && new URLSearchParams(location.search).has('daily');

  useEffect(() => {
    if (notNow) return;
    let mounted = true;
    let stopWaiting = () => {};
    void daily<{ available: boolean; view?: BuybackView }>('')
      .then((d) => {
        if (!mounted) return;
        // A game started and not collected (the page reloaded mid-game) picks up where it was.
        if (d.view) {
          claim('daily');
          setView(d.view);
          setStage('playing');
        } else if (d.available || again) {
          // Never on top of another pop-up: the offer waits its turn (src/dialogs.ts).
          stopWaiting = whenFree('daily', () => setStage('offer'));
        }
      })
      .catch(() => {
        /* no offer rather than a broken one */
      });
    return () => {
      mounted = false;
      stopWaiting();
      release('daily');
    };
  }, []);
  // Done with (turned down, or collected): the next pop-up's turn.
  useEffect(() => {
    if (stage === 'none') release('daily');
  }, [stage]);

  const play = async () => {
    setBusy(true);
    setError(null);
    try {
      setView(await daily<BuybackView>(again ? '/start?again' : '/start', {}));
      setStage('playing');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const later = () => {
    notNow = true;
    setStage('none');
  };
  const move = (m: BuybackMove) => {
    void daily<BuybackView>('/move', { move: m })
      .then(setView)
      .catch(() => {
        /* the card stays as it was; the move can be made again */
      });
  };
  const collect = () => {
    void daily<{ amount: number }>('/collect', {})
      .catch(() => null)
      .then(() => {
        window.dispatchEvent(new Event(BANKROLL_CHANGED));
        setStage('none');
      });
  };

  if (stage === 'playing' && view) return <BuybackModal view={view} onMove={move} onCollect={collect} kicker="Weekly bonus" />;
  if (stage !== 'offer') return null;
  return (
    <div class="overlay welcome" role="dialog" aria-modal="true" aria-labelledby="daily-title">
      <div class="unlock-card welcome-card daily-card">
        <p class="unlock-kicker">Weekly bonus</p>
        <h2 id="daily-title" class="unlock-title">
          This week's game is on the house
        </h2>
        <p class="unlock-text">Once a week, whatever your bankroll: play for up to {money(BUYBACK_MAX)}.</p>
        {error && <p class="field-hint daily-error">{error}</p>}
        <div class="unlock-actions">
          <button type="button" class="btn ghost" onClick={later} disabled={busy}>
            Not now
          </button>
          <button type="button" class="btn primary" onClick={() => void play()} disabled={busy} autoFocus>
            {busy ? 'Dealing…' : 'Play'}
          </button>
        </div>
      </div>
    </div>
  );
}
