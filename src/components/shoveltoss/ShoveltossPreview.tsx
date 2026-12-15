import { useEffect, useState } from 'preact/hooks';
import { LOOKS, LOOK_IDS, isLookId, lookBack } from '../../../shared/looks.ts';
import {
  type BetId,
  type Bets,
  LANDINGS,
  type Landing,
  RESULTS,
  TOSS_MS,
  type ShovelMove,
  type ShovelPhase,
  type ShovelPlayerView,
  type ShoveltossView,
  addChip,
  betTotal,
  betsProblem,
  landingOf,
  payout,
} from '../../../shared/shoveltoss.ts';
import { money } from '../../format.ts';
import { playBetChange, playChip, useShoveltossSounds } from '../../sound.ts';
import { type Placing, ShoveltossDock } from './ShoveltossDock.tsx';
import { ShoveltossTable } from './ShoveltossTable.tsx';

/**
 * /shoveltoss-preview: the Shoveltoss table and dock (the same ones the game uses), played against
 * a pretend table in the browser: sample players around you, and a toss with a local landing that
 * arrives only when the shovel comes down, as from the server. `?land=stick` makes every toss land
 * that way, to look at each landing. Development only.
 */

const ME = 2;
const TIMES = { clock: 20_000, toss: TOSS_MS, landed: 6_000 };

const OTHERS: { seat: number; name: string; bets: () => Bets }[] = [
  { seat: 0, name: 'Rosa', bets: () => ({ in: 25 }) },
  { seat: 1, name: 'Lou', bets: () => ({ out: 50 }) },
  { seat: 3, name: 'Priya', bets: () => ({ stick: 25, in: 25 }) },
  { seat: 4, name: 'Dmitri', bets: () => ({ perfect: 25, out: 25 }) },
  { seat: 5, name: 'June', bets: () => ({ in: 50 }) },
];

const isLanding = (l: string | null): l is Landing => LANDINGS.some((x) => x.landing === l);

export function ShoveltossPreview() {
  const q = new URLSearchParams(location.search);
  const [count, setCount] = useState(() => Math.max(1, Math.min(6, Number(q.get('players')) || 4)));
  const [theme, setTheme] = useState(() => q.get('theme') ?? '');
  // The three.js pit (Pit3D), unless ?pit=flat asks for the flat one, to compare.
  const [three, setThree] = useState(() => q.get('pit') !== 'flat');
  const [force, setForce] = useState<Landing | ''>(() => {
    const l = q.get('land');
    return isLanding(l) ? l : '';
  });
  useEffect(() => {
    const next = new URLSearchParams({ players: String(count), ...(theme ? { theme } : {}), ...(force ? { land: force } : {}), ...(three ? {} : { pit: 'flat' }) });
    history.replaceState(null, '', `/shoveltoss-preview?${next}`);
  }, [count, theme, force, three]);
  document.title = 'Shoveltoss preview | buddies.casino';

  const [phase, setPhase] = useState<ShovelPhase>('betting');
  const [toss, setToss] = useState(14);
  const [landing, setLanding] = useState<Landing | null>(null);
  const [recent, setRecent] = useState<Landing[]>(['in', 'out', 'in', 'stick', 'out', 'out', 'in', 'in', 'out', 'in', 'perfect', 'out', 'in']);
  const [bank, setBank] = useState(1_000);
  const [mine, setMine] = useState<Bets>({});
  const [undo, setUndo] = useState<Bets[]>([]);
  const [lastBets, setLastBets] = useState<Bets | null>(null);
  const [lastNet, setLastNet] = useState<number | null>(null);
  const [placing, setPlacing] = useState<Placing>(25);
  // The clock to the toss, as on the server: from betting opening, or the first chips after it ran out quiet.
  const [deadline, setDeadline] = useState<number | null>(() => Date.now() + TIMES.clock);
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
    playBetChange(mine as Record<string, number>, next as Record<string, number>);
    setUndo((u) => [...u.slice(-50), mine]);
    setMine(next);
    if (!deadline && betTotal(next)) setDeadline(Date.now() + TIMES.clock);
  };
  const place = (bet: BetId) => {
    if (placing === 'eraser') {
      if (!mine[bet]) return;
      const { [bet]: _, ...rest } = mine;
      change(rest);
    } else change(addChip(mine, bet, placing));
  };
  const goUp = () => {
    setBank((b) => b - betTotal(mine));
    setLastBets(mine);
    setUndo([]);
    setToss((s) => s + 1);
    setDeadline(Date.now() + TIMES.toss);
    setPhase('tossing');
  };
  // Alone at a pretend table, pressing Toss sends it up at once.
  const move = (m: ShovelMove) => {
    if (m.kind === 'ready' && m.ready && phase === 'betting' && betTotal(mine)) goUp();
  };

  // The clock running out: up it goes with your chips, or it waits for some.
  useEffect(() => {
    if (phase !== 'betting' || !deadline) return;
    const t = setTimeout(() => (betTotal(mine) ? goUp() : setDeadline(null)), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(t);
  }, [phase, deadline, mine]);

  useEffect(() => {
    if (phase === 'tossing') {
      const t = setTimeout(() => {
        const l = force || landingOf(Math.floor(Math.random() * RESULTS));
        const back = payout(mine, l).back;
        setDeadline(null);
        setLanding(l);
        setRecent((r) => [l, ...r].slice(0, 50));
        setBank((b) => b + back);
        setLastNet(back - betTotal(mine));
        setPhase('landed');
      }, TIMES.toss);
      return () => clearTimeout(t);
    }
    if (phase === 'landed') {
      const t = setTimeout(() => {
        setPhase('betting');
        setDeadline(Date.now() + TIMES.clock);
        setLanding(null);
        setOthers((os) => os.map((o) => ({ ...o, placed: o.bets() })));
        setMine({});
      }, TIMES.landed);
      return () => clearTimeout(t);
    }
  }, [phase]);

  const player = (seat: number, name: string, bets: Bets, you: boolean): ShovelPlayerView => ({
    id: you ? 'me' : `seat-${seat}`,
    name,
    emoji: null,
    npc: !you,
    seat,
    connected: true,
    bank: you ? bank : 500,
    bets,
    ready: !you && phase === 'betting',
    lastBets: you ? lastBets : null,
    lastNet: you ? lastNet : phase === 'landed' && landing ? payout(bets, landing).back - betTotal(bets) : null,
    wins: phase === 'landed' && landing ? payout(bets, landing).wins : [],
  });
  const view: ShoveltossView = {
    game: 'shoveltoss',
    code: 'PREV',
    phase,
    toss,
    players: [...others.slice(0, count - 1).map((o) => player(o.seat, o.name, o.placed, false)), player(ME, 'You', mine, true)].sort((a, b) => a.seat - b.seat),
    landing: phase === 'landed' ? landing : null,
    recent,
    seats: 6,
    deadline: phase === 'landed' ? null : deadline,
    now: Date.now(),
    waiting: [],
    public: false,
    theme: theme || null,
    secret: false,
    nets: { me: bank + (phase === 'tossing' ? betTotal(mine) : 0) - 1_000 },
  };
  const me = view.players.find((p) => p.id === 'me')!;
  useShoveltossSounds(view, 'me');
  const themed = theme && isLookId(theme) ? theme : null;

  return (
    <div class={`app rl-preview${themed ? ' themed' : ''}`} data-theme={themed ?? undefined} style={themed ? { '--back-img': `url(${lookBack(themed)})` } : undefined}>
      <header class="topbar pk-preview-bar">
        <span class="wordmark small">Shoveltoss</span>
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
            {LOOK_IDS.map((c) => (
              <option key={c} value={c}>
                {LOOKS[c].name}
              </option>
            ))}
          </select>
        </label>
        <label class="pk-pick">
          <span>Lands</span>
          <select value={force} onChange={(e) => setForce((e.target as HTMLSelectElement).value as Landing | '')}>
            <option value="">At random</option>
            {LANDINGS.map((l) => (
              <option key={l.landing} value={l.landing}>
                {l.landing}
              </option>
            ))}
          </select>
        </label>
        <label class="pk-pick">
          <span>Pit</span>
          <select value={three ? '3d' : 'flat'} onChange={(e) => setThree((e.target as HTMLSelectElement).value === '3d')}>
            <option value="3d">3D</option>
            <option value="flat">Flat</option>
          </select>
        </label>
        <span class="rl-bank">{money(bank)}</span>
      </header>
      <main class="rl-table sv-table">
        <ShoveltossTable view={view} me="me" mine={mine} onPlace={place} canBet={phase === 'betting'} three={three} />
        <ShoveltossDock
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
          onUndo={undo.length ? () => (playBetChange(mine as Record<string, number>, undo[undo.length - 1] as Record<string, number>), setMine(undo[undo.length - 1]), setUndo(undo.slice(0, -1))) : null}
          onMove={move}
          onBuyback={() => setToast('A buyback would start here (preview only)')}
          onLeave={() => setToast('Back to the Shoveltoss room (preview only)')}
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
