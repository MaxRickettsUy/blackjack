import { useEffect, useMemo, useState } from 'preact/hooks';
import { THEMES, THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { money } from '../../format.ts';
import { settleCardsNow } from '../Card.tsx';
import { HoldemDock, type PokerChoice, useRaiseTo } from './HoldemDock.tsx';
import { HoldemTable } from './HoldemTable.tsx';
import { SCENARIOS, type Scenario, sampleTable } from './samples.ts';

/** The stages of a hand in order, and how long Play hand stays on each before moving on. */
const HAND_ORDER: Scenario[] = ['waiting', 'preflop', 'flop', 'turn', 'river', 'showdown'];
const STEP_MS: Record<Scenario, number> = { waiting: 1500, preflop: 4000, flop: 3000, turn: 3000, river: 3500, showdown: 0 };

/**
 * /holdem: the Texas Hold'em table design, drawn from sample hands, before the engine exists.
 * Pick a stage of the hand, how many players, and a theme; narrow the window (or open it on a
 * phone) for the phone layout. Development only: production builds leave it out.
 */
export function HoldemPreview() {
  // The choices live in the address (?hand=flop&players=6&theme=XMAS), so a view can be shared.
  const q = new URLSearchParams(location.search);
  const [scenario, setScenario] = useState<Scenario>(() => (q.get('hand') ?? '') in SCENARIOS ? (q.get('hand') as Scenario) : 'flop');
  const [count, setCount] = useState(() => Math.max(2, Math.min(6, Number(q.get('players')) || 6)));
  const [theme, setTheme] = useState<string>(() => q.get('theme') ?? '');
  useEffect(() => {
    const next = new URLSearchParams({ hand: scenario, players: String(count), ...(theme ? { theme } : {}) });
    history.replaceState(null, '', `/holdem?${next}`);
  }, [scenario, count, theme]);
  const [toast, setToast] = useState<string | null>(null);
  // Play hand: steps through a whole hand, from the deal to the showdown.
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const i = HAND_ORDER.indexOf(scenario);
    if (i === HAND_ORDER.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setScenario(HAND_ORDER[i + 1]), STEP_MS[scenario]);
    return () => clearTimeout(t);
  }, [playing, scenario]);
  // A hand picked from the menu appears in place; while Play hand runs, cards are dealt from the deck.
  useEffect(() => {
    if (!playing) settleCardsNow();
  }, [scenario, count]);
  const play = () => {
    if (playing) return setPlaying(false);
    setScenario('waiting');
    setPlaying(true);
  };
  document.title = "Hold'em preview · buddies.casino";

  const view = useMemo(() => sampleTable(scenario, count, theme || null), [scenario, count, theme]);
  const raise = useRaiseTo(view, 'me');
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const act = (c: PokerChoice) => setToast(`You'd ${c.kind}${c.to ? ` to ${money(c.to)}` : ''} (preview only)`);
  const themed = theme && isThemeCode(theme) ? theme : null;

  return (
    <div class={`app pk-preview${themed ? ' themed' : ''}`} data-theme={themed ?? undefined} style={themed ? { '--back-img': `url(${themeBack(themed)})` } : undefined}>
      <header class="topbar pk-preview-bar">
        <span class="wordmark small">Hold'em</span>
        <label class="pk-pick">
          <span>Hand</span>
          <select
            value={scenario}
            onChange={(e) => {
              setPlaying(false);
              setScenario((e.target as HTMLSelectElement).value as Scenario);
            }}
          >
            {(Object.keys(SCENARIOS) as Scenario[]).map((s) => (
              <option key={s} value={s}>
                {SCENARIOS[s]}
              </option>
            ))}
          </select>
        </label>
        <label class="pk-pick">
          <span>Players</span>
          <select value={count} onChange={(e) => setCount(Number((e.target as HTMLSelectElement).value))}>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label class="pk-pick">
          <span>Theme</span>
          <select value={theme} onChange={(e) => setTheme((e.target as HTMLSelectElement).value)}>
            <option value="">Default</option>
            {THEME_CODES.map((c) => (
              <option key={c} value={c}>
                {THEMES[c].name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" class={`btn ${playing ? 'ghost' : 'primary'} small pk-play`} onClick={play}>
          {playing ? 'Stop' : 'Play hand'}
        </button>
      </header>
      <main class="room">
        <div class="table-col">
          <HoldemTable view={view} me="me" skew={0} reactions={[]} onReact={(e) => setToast(`You'd send ${e} (preview only)`)} onAct={act} raise={raise} />
          <HoldemDock view={view} me="me" skew={0} onAct={act} raise={raise} />
        </div>
      </main>
      {toast && (
        <div class="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
