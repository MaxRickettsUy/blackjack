import { Eraser, Repeat2, Undo2 } from 'lucide-preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type Bets, LIMITS, betTotal, colourOf, payout, scaleBets } from '../../../shared/roulette.ts';
import { THEMES, THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { money } from '../../format.ts';
import { Chip, type Denomination } from '../Chip.tsx';
import { Layout, type SeatBets } from './Layout.tsx';
import { Wheel } from './Wheel.tsx';

/**
 * /roulette-preview: the roulette table on a phone (docs/casino-plan.md, 4.7), sketched before it's
 * wired to the server. Chips go down for real here and the wheel spins locally, with sample
 * players around you. Open it on a phone, or narrow the window. Development only.
 */

const CHIPS: Denomination[] = [1, 5, 25, 100, 500];
const ME = 2;
const TIMES = { spin: 4_000, landed: 5_500, wheelAfterLanding: 2_400 };

const OTHERS: { seat: number; name: string; bets: () => Bets }[] = [
  { seat: 0, name: 'Rosa', bets: () => ({ [Math.random() < 0.5 ? 'red' : 'black']: 25 }) },
  { seat: 1, name: 'Lou', bets: () => ({ n7: 5, n17: 5, n23: 5, n32: 5 }) },
  { seat: 3, name: 'Priya', bets: () => ({ 'c13-17': 5, 'c20-24': 5, 's8-11': 5, st28: 5, 'c26-30': 5, 's17-20': 5 }) },
  { seat: 4, name: 'Dmitri', bets: () => ({ d1: 25, d3: 25 }) },
  { seat: 5, name: 'June', bets: () => ({ black: 10, n17: 1 }) },
];

type Phase = 'betting' | 'spinning' | 'landed';

export function RoulettePreview() {
  const q = new URLSearchParams(location.search);
  const [count, setCount] = useState(() => Math.max(1, Math.min(6, Number(q.get('players')) || 4)));
  const [theme, setTheme] = useState(() => q.get('theme') ?? '');
  const [targets, setTargets] = useState(() => q.get('targets') === '1');
  useEffect(() => {
    const next = new URLSearchParams({ players: String(count), ...(theme ? { theme } : {}), ...(targets ? { targets: '1' } : {}) });
    history.replaceState(null, '', `/roulette-preview?${next}`);
  }, [count, theme, targets]);
  document.title = 'Roulette preview · buddies.casino';

  const [phase, setPhase] = useState<Phase>('betting');
  const [result, setResult] = useState<number | null>(null);
  const [recent, setRecent] = useState<number[]>([17, 4, 0, 32, 21, 9, 26, 11, 30, 2, 35, 18]);
  const [bank, setBank] = useState(1_000);
  const [mine, setMine] = useState<Bets>({});
  const [undo, setUndo] = useState<Bets[]>([]);
  const [lastBets, setLastBets] = useState<Bets | null>(null);
  const [lastNet, setLastNet] = useState<number | null>(null);
  const [sameBets, setSameBets] = useState(false);
  const [chip, setChip] = useState<Denomination | 'eraser'>(5);
  const [others, setOthers] = useState(() => OTHERS.map((o) => ({ ...o, placed: o.bets() })));
  const [showWheel, setShowWheel] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const seated = others.slice(0, count - 1);
  const total = betTotal(mine);

  const seats: SeatBets[] = [...seated.map((o) => ({ seat: o.seat, mine: false, bets: o.placed })), { seat: ME, mine: true, bets: mine }];
  const wonSpots = useMemo(() => {
    if (phase !== 'landed' || result === null) return new Set<string>();
    return new Set(seats.flatMap((s) => payout(s.bets, result).wins.map((w) => w.spot)));
  }, [phase, result, mine, others, count]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  const change = (next: Bets) => {
    const problem = betTotal(next) > LIMITS.maxSpin ? `The most on one spin is ${money(LIMITS.maxSpin)}` : betTotal(next) > bank ? "That's more than your bankroll" : null;
    if (problem) return setToast(problem);
    setUndo((u) => [...u.slice(-40), mine]);
    setMine(next);
  };

  const onPlace = (spot: string) => {
    if (chip === 'eraser') {
      if (!mine[spot]) return;
      const { [spot]: _, ...rest } = mine;
      change(rest);
    } else change({ ...mine, [spot]: (mine[spot] ?? 0) + chip });
  };

  const spin = () => {
    if (!total) return;
    setBank((b) => b - total);
    setLastBets(mine);
    setPhase('spinning');
    setShowWheel(true);
    setUndo([]);
  };

  // The local spin: the ball rolls with no destination, then the number arrives, as from the server.
  useEffect(() => {
    if (phase === 'spinning') {
      const t = setTimeout(() => {
        const n = Math.floor(Math.random() * 37);
        const back = payout(mine, n).back;
        setResult(n);
        setRecent((r) => [n, ...r].slice(0, 20));
        setBank((b) => b + back);
        setLastNet(back - total);
        setSameBets(true);
        setPhase('landed');
      }, TIMES.spin);
      return () => clearTimeout(t);
    }
    if (phase === 'landed') {
      const hide = setTimeout(() => setShowWheel(false), TIMES.wheelAfterLanding);
      const t = setTimeout(() => {
        setPhase('betting');
        setResult(null);
        setOthers((os) => os.map((o) => ({ ...o, placed: o.bets() })));
        setMine(sameBets && lastBets && betTotal(lastBets) <= bank ? lastBets : {});
      }, TIMES.landed);
      return () => {
        clearTimeout(hide);
        clearTimeout(t);
      };
    }
  }, [phase, sameBets]);

  const themed = theme && isThemeCode(theme) ? theme : null;
  const canRepeat = !!lastBets && total === 0 && betTotal(lastBets) <= bank;
  const canDouble = total > 0 && total * 2 <= Math.min(bank, LIMITS.maxSpin);

  let dock: preact.ComponentChildren;
  if (phase === 'betting') {
    dock = (
      <>
        <div class="rl-rack" role="radiogroup" aria-label="Chip to place">
          {CHIPS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={chip === v} class={`chip-btn rl-pick${chip === v ? ' on' : ''}`} onClick={() => setChip(v)} aria-label={money(v)}>
              <Chip value={v} size={44} />
            </button>
          ))}
          <button type="button" role="radio" aria-checked={chip === 'eraser'} class={`rl-eraser rl-pick${chip === 'eraser' ? ' on' : ''}`} onClick={() => setChip('eraser')} aria-label="Take chips off">
            <Eraser size={20} />
          </button>
        </div>
        <div class="dock-buttons rl-buttons">
          <button type="button" class="btn ghost rl-icon" disabled={!undo.length} onClick={() => (setMine(undo[undo.length - 1]), setUndo(undo.slice(0, -1)))} aria-label="Undo">
            <Undo2 size={18} />
          </button>
          {canRepeat ? (
            <button type="button" class="btn ghost" onClick={() => change(lastBets!)}>
              <Repeat2 size={16} /> Repeat
            </button>
          ) : (
            <button type="button" class="btn ghost" disabled={!canDouble} onClick={() => change(scaleBets(mine, 2))}>
              ×2
            </button>
          )}
          <button type="button" class="btn ghost" disabled={!total} onClick={() => change({})}>
            Clear
          </button>
          <button type="button" class="btn primary rl-spin" disabled={!total} onClick={spin}>
            Spin{total ? ` ${money(total)}` : ''}
          </button>
        </div>
      </>
    );
  } else if (phase === 'spinning') {
    dock = (
      <p class="dock-note rl-dock-note">
        No more bets · {money(betTotal(lastBets ?? {}))} on the wheel
      </p>
    );
  } else {
    dock = (
      <div class="rl-landed">
        <p class="dock-note rl-dock-note">
          <span class={`rl-dot ${colourOf(result!)}`}>{result}</span>
          {lastNet! > 0 ? (
            <>
              You won <strong class="up">{money(lastNet!)}</strong>
            </>
          ) : lastNet! < 0 ? (
            <>
              You lost <strong class="down">{money(-lastNet!)}</strong>
            </>
          ) : (
            'You broke even'
          )}
        </p>
        <button type="button" class={`btn ${sameBets ? 'primary' : 'ghost'} small`} onClick={() => setSameBets(!sameBets)} aria-pressed={sameBets}>
          {sameBets ? 'Same bets next spin ✓' : 'Same bets next spin'}
        </button>
      </div>
    );
  }

  return (
    <div class={`app rl-preview${themed ? ' themed' : ''}${targets ? ' rl-show-targets' : ''}`} data-theme={themed ?? undefined} style={themed ? { '--back-img': `url(${themeBack(themed)})` } : undefined}>
      <header class="topbar pk-preview-bar">
        <span class="wordmark small">Roulette</span>
        <label class="pk-pick">
          <span>Players</span>
          <select value={count} onChange={(e) => setCount(Number((e.target as HTMLSelectElement).value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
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
        <label class="pk-pick rl-check">
          <span>Targets</span>
          <input type="checkbox" checked={targets} onChange={(e) => setTargets((e.target as HTMLInputElement).checked)} />
        </label>
        <span class="rl-bank">{money(bank)}</span>
      </header>

      <main class="rl-table">
        <div class="rl-head">
          <div class="rl-mini">
            <Wheel spinning={false} result={recent[0] ?? null} size={52} />
          </div>
          <div class="rl-head-rows">
            <ol class="rl-recent" aria-label="Recent numbers, newest first">
              {recent.map((n, i) => (
                <li key={`${recent.length - i}`} class={`rl-dot ${colourOf(n)}${i === 0 ? ' latest' : ''}`}>
                  {n}
                </li>
              ))}
            </ol>
            <ul class="rl-players" aria-label="Players">
              {[...seats]
                .sort((a, b) => a.seat - b.seat)
                .map((s) => {
                  const name = s.mine ? 'You' : others.find((o) => o.seat === s.seat)!.name;
                  return (
                    <li key={s.seat} class={`rl-player${s.mine ? ' mine' : ''}`} data-seat={s.seat}>
                      <span class="rl-swatch" />
                      {name}
                      <span class="rl-player-bet">{betTotal(s.bets) ? money(betTotal(s.bets)) : '–'}</span>
                    </li>
                  );
                })}
            </ul>
          </div>
        </div>

        <div class="rl-board-wrap">
          <Layout seats={seats} onPlace={onPlace} disabled={phase !== 'betting'} result={phase === 'betting' ? null : result} wonSpots={wonSpots} />
          {showWheel && (
            <div class={`rl-stage${phase === 'landed' ? ' landed' : ''}`}>
              <Wheel spinning={phase === 'spinning'} result={phase === 'landed' ? result : null} size={Math.min(300, innerWidth - 64)} />
              <p class="rl-call">
                {phase === 'spinning' ? 'No more bets' : <span class={`rl-dot big ${colourOf(result!)}`}>{result}</span>}
                {phase === 'landed' && <span class="rl-call-word">{colourOf(result!) === 'green' ? 'Zero' : colourOf(result!) === 'red' ? 'Red' : 'Black'}</span>}
              </p>
            </div>
          )}
        </div>

        <div class="dock rl-dock">{dock}</div>
      </main>
      {toast && (
        <div class="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
