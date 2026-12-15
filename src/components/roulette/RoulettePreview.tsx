import { useEffect, useState } from 'preact/hooks';
import { type Bets, LIMITS, type RouletteMove, type RoulettePhase, type RoulettePlayerView, type RouletteView, betTotal, betsProblem, payout } from '../../../shared/roulette.ts';
import { THEMES, THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { money } from '../../format.ts';
import { playBetChange, playChip, useRouletteSounds } from '../../sound.ts';
import { type Placing, RouletteDock } from './RouletteDock.tsx';
import { RouletteTable } from './RouletteTable.tsx';

/**
 * /roulette-preview: the roulette table and dock (the same ones the game uses), played against a
 * pretend table in the browser: sample players around you, and a spin with a local result that
 * arrives only when the ball lands, as from the server. Narrow the window for the upright phone
 * layout, widen it for the wide one. Development only.
 */

const ME = 2;
const TIMES = { spin: 5_000, landed: 6_000 };

const OTHERS: { seat: number; name: string; bets: () => Bets }[] = [
  { seat: 0, name: 'Rosa', bets: () => ({ [Math.random() < 0.5 ? 'red' : 'black']: 25 }) },
  { seat: 1, name: 'Lou', bets: () => ({ n7: 5, n17: 5, n23: 5, n32: 5 }) },
  { seat: 3, name: 'Priya', bets: () => ({ 'c13-17': 5, 'c20-24': 5, 's8-11': 5, st28: 5, 'c26-30': 5, 's17-20': 5 }) },
  { seat: 4, name: 'Dmitri', bets: () => ({ d1: 25, d3: 25 }) },
  { seat: 5, name: 'June', bets: () => ({ black: 10, n17: 1 }) },
];

export function RoulettePreview() {
  const q = new URLSearchParams(location.search);
  const [count, setCount] = useState(() => Math.max(1, Math.min(6, Number(q.get('players')) || 4)));
  const [theme, setTheme] = useState(() => q.get('theme') ?? '');
  const [targets, setTargets] = useState(() => q.get('targets') === '1');
  useEffect(() => {
    const next = new URLSearchParams({ players: String(count), ...(theme ? { theme } : {}), ...(targets ? { targets: '1' } : {}) });
    history.replaceState(null, '', `/roulette-preview?${next}`);
  }, [count, theme, targets]);
  document.title = 'Roulette preview | buddies.casino';

  const [phase, setPhase] = useState<RoulettePhase>('betting');
  const [spin, setSpin] = useState(12);
  const [result, setResult] = useState<number | null>(null);
  const [recent, setRecent] = useState<number[]>([17, 4, 0, 32, 21, 9, 26, 11, 30, 2, 35, 18]);
  const [bank, setBank] = useState(1_000);
  const [mine, setMine] = useState<Bets>({});
  const [undo, setUndo] = useState<Bets[]>([]);
  const [lastBets, setLastBets] = useState<Bets | null>(null);
  const [lastNet, setLastNet] = useState<number | null>(null);
  const [same, setSame] = useState(false);
  const [placing, setPlacing] = useState<Placing>(5);
  const [others, setOthers] = useState(() => OTHERS.map((o) => ({ ...o, placed: o.bets() })));
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  const change = (next: Bets) => {
    const problem = betsProblem(next, bank);
    if (problem) return setToast(problem);
    playBetChange(mine, next);
    setUndo((u) => [...u.slice(-50), mine]);
    setMine(next);
  };
  const place = (spot: string) => {
    if (placing === 'eraser') {
      if (!mine[spot]) return;
      const { [spot]: _, ...rest } = mine;
      change(rest);
    } else change({ ...mine, [spot]: (mine[spot] ?? 0) + placing });
  };
  // Alone at a pretend table, pressing Spin starts the wheel at once.
  const move = (m: RouletteMove) => {
    if (m.kind === 'ready' && m.ready && phase === 'betting' && betTotal(mine)) {
      setBank((b) => b - betTotal(mine));
      setLastBets(mine);
      setUndo([]);
      setSpin((s) => s + 1);
      setPhase('spinning');
    }
    if (m.kind === 'same') setSame(m.on);
  };

  useEffect(() => {
    if (phase === 'spinning') {
      const t = setTimeout(() => {
        const n = Math.floor(Math.random() * 37);
        const back = payout(mine, n).back;
        setResult(n);
        setRecent((r) => [n, ...r].slice(0, 20));
        setBank((b) => b + back);
        setLastNet(back - betTotal(mine));
        setSame(false);
        setPhase('landed');
      }, TIMES.spin);
      return () => clearTimeout(t);
    }
    if (phase === 'landed') {
      const t = setTimeout(() => {
        setPhase('betting');
        setResult(null);
        setOthers((os) => os.map((o) => ({ ...o, placed: o.bets() })));
        setMine(same && lastBets && betTotal(lastBets) <= bank ? lastBets : {});
      }, TIMES.landed);
      return () => clearTimeout(t);
    }
  }, [phase, same]);

  const player = (seat: number, name: string, bets: Bets, you: boolean): RoulettePlayerView => ({
    id: you ? 'me' : `seat-${seat}`,
    name,
    emoji: null,
    npc: !you,
    seat,
    connected: true,
    bank: you ? bank : 500,
    bets,
    ready: !you && phase === 'betting',
    sameBets: you && same,
    lastBets: you ? lastBets : null,
    lastNet: you ? lastNet : phase === 'landed' && result !== null ? payout(bets, result).back - betTotal(bets) : null,
    wins: phase === 'landed' && result !== null ? payout(bets, result).wins : [],
  });
  const view: RouletteView = {
    game: 'roulette',
    code: 'PREV',
    phase,
    spin,
    players: [...others.slice(0, count - 1).map((o) => player(o.seat, o.name, o.placed, false)), player(ME, 'You', mine, true)].sort((a, b) => a.seat - b.seat),
    result: phase === 'landed' ? result : null,
    recent,
    seats: 6,
    limits: LIMITS,
    deadline: null,
    now: Date.now(),
    waiting: [],
    public: false,
    theme: theme || null,
    secret: false,
    // Your chips leave the bankroll as the wheel spins, but they're yours until the ball lands.
    nets: { me: bank + (phase === 'spinning' ? betTotal(mine) : 0) - 1_000 },
  };
  const me = view.players.find((p) => p.id === 'me')!;
  useRouletteSounds(view, 'me');
  const themed = theme && isThemeCode(theme) ? theme : null;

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
        <RouletteTable view={view} me="me" mine={mine} onPlace={place} canBet={phase === 'betting'} />
        <RouletteDock
          view={view}
          me={me}
          skew={0}
          bets={phase === 'betting' ? mine : me.bets}
          placing={placing}
          onPlacing={(p) => {
            if (p !== placing) playChip();
            setPlacing(p);
          }}
          onBets={change}
          onUndo={undo.length ? () => (playBetChange(mine, undo[undo.length - 1]), setMine(undo[undo.length - 1]), setUndo(undo.slice(0, -1))) : null}
          onMove={move}
          onBuyback={() => setToast('A buyback would start here (preview only)')}
        />
      </main>
      {toast && (
        <div class="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
