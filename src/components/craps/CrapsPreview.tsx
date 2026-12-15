import { useEffect, useState } from 'preact/hooks';
import {
  type Bets,
  type CrapsMove,
  type CrapsPhase,
  type CrapsPlayerView,
  type CrapsView,
  type Dice,
  LIMITS,
  type Outcome,
  type Point,
  type Throw,
  betTotal,
  betsProblem,
  judge,
  maxOdds,
  nextPoint,
  stickmanCall,
} from '../../../shared/craps.ts';
import { THEMES, THEME_CODES, isThemeCode, themeBack } from '../../../shared/themes.ts';
import { money } from '../../format.ts';
import { useDiceOnFelt } from '../../settings.ts';
import { playBetChange, playChip, useCrapsSounds } from '../../sound.ts';
import { CrapsDock, type Placing } from './CrapsDock.tsx';
import { CrapsTable } from './CrapsTable.tsx';
import { apply, tapChanges } from './tap.ts';

/**
 * /craps-preview: the craps table and dock (the same ones the game uses), played against a
 * pretend table in the browser: sample players around you with their own ways of betting, and
 * fair dice whose faces arrive only once they've landed, as from the server. Pick who has the dice
 * to see each dock. Narrow the window for a phone, widen it for the wide felt. Development only.
 */

const ME = 2;
const TIMES = { wakes: 3_000, throw: 1_500, result: 3_000 };

type Style = 'right' | 'sixeight' | 'come' | 'dark' | 'field';
const OTHERS: { seat: number; name: string; style: Style }[] = [
  { seat: 0, name: 'Rosa', style: 'right' },
  { seat: 1, name: 'Lou', style: 'sixeight' },
  { seat: 3, name: 'Priya', style: 'come' },
  { seat: 4, name: 'Dmitri', style: 'dark' },
  { seat: 5, name: 'June', style: 'field' },
];

/** What a pretend player adds before a throw, in their style. */
function wants(style: Style, bets: Bets, point: Point | null): Bets {
  const c: Bets = {};
  const has = (id: string) => (bets[id] ?? 0) > 0;
  if (point === null) {
    if (style === 'right' || style === 'come') if (!has('pass')) c.pass = 10;
    if (style === 'dark' && !has('dont')) c.dont = 10;
    return c;
  }
  if ((style === 'right' || style === 'come') && has('pass') && !has('odds-pass')) c['odds-pass'] = maxOdds(bets, 'odds-pass', point);
  if (style === 'dark' && has('dont') && !has('odds-dont')) c['odds-dont'] = maxOdds(bets, 'odds-dont', point);
  if (style === 'come' && !has('come') && Object.keys(bets).filter((id) => /^come\d/.test(id)).length < 2) c.come = 10;
  if (style === 'sixeight') for (const id of ['place6', 'place8']) if (!has(id)) c[id] = 12;
  if (style === 'field') {
    if (!has('field')) c.field = 5;
    if (!has('hard8')) c.hard8 = 2;
  }
  return c;
}

const roll = (): Dice => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];

export function CrapsPreview() {
  const q = new URLSearchParams(location.search);
  const [count, setCount] = useState(() => Math.max(1, Math.min(6, Number(q.get('players')) || 5)));
  const [theme, setTheme] = useState(() => q.get('theme') ?? '');
  const [shooterIs, setShooterIs] = useState<'me' | 'npc' | 'friend'>(() => (['me', 'npc', 'friend'].includes(q.get('shooter') ?? '') ? (q.get('shooter') as 'me') : 'me'));
  useEffect(() => {
    const next = new URLSearchParams({ players: String(count), shooter: shooterIs, ...(theme ? { theme } : {}) });
    history.replaceState(null, '', `/craps-preview?${next}`);
  }, [count, theme, shooterIs]);
  document.title = 'Craps preview | buddies.casino';

  const [diceOnFelt, setDiceOnFelt] = useDiceOnFelt();
  const [phase, setPhase] = useState<CrapsPhase>('betting');
  const [point, setPoint] = useState<Point | null>(null);
  const [dice, setDice] = useState<Dice | null>(null);
  const [call, setCall] = useState<string | null>(null);
  const [throws, setThrows] = useState(31);
  const [handThrows, setHandThrows] = useState(0);
  const [recent, setRecent] = useState<Throw[]>([
    { dice: [3, 4], point: 6 },
    { dice: [2, 2], point: 6 },
    { dice: [5, 1], point: null },
    { dice: [6, 5], point: null },
    { dice: [4, 3], point: 9 },
    { dice: [5, 4], point: 9 },
    { dice: [6, 3], point: null },
  ]);
  const [rollFrom, setRollFrom] = useState(() => Date.now() + TIMES.wakes);
  // Draw again as Roll wakes, so the tray takes a flick from then.
  const [, wake] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => wake((n) => n + 1), Math.max(0, rollFrom - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [rollFrom]);
  const [bank, setBank] = useState(1_000);
  const [mine, setMine] = useState<Bets>({});
  const [undo, setUndo] = useState<Bets[]>([]);
  const [myOutcomes, setMyOutcomes] = useState<Outcome[]>([]);
  const [myNet, setMyNet] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [placing, setPlacing] = useState<Placing>(5);
  const [others, setOthers] = useState(() => OTHERS.map((o) => ({ ...o, bets: wants(o.style, {}, null), outcomes: [] as Outcome[], net: null as number | null })));
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const change = (changes: Bets) => {
    const next = apply(mine, changes);
    const problem = betsProblem(mine, { ...mine, ...changes }, point, bank);
    if (problem) return setToast(problem);
    playBetChange(mine, next);
    setUndo((u) => [...u.slice(-50), mine]);
    setBank((b) => b - (betTotal(next) - betTotal(mine)));
    setMine(next);
  };
  const place = (target: string) => {
    const c = tapChanges(mine, target, placing, point);
    if (c) change(c);
  };
  const throwNow = () => {
    setPhase('throwing');
    setReady(false);
    setUndo([]);
  };
  const move = (m: CrapsMove) => {
    if (m.kind === 'roll' && phase === 'betting') {
      if (point === null && !mine.pass && !mine.dont) return setToast("Bet the Pass Line or Don't Pass to shoot.");
      throwNow();
    }
    if (m.kind === 'ready') setReady(m.ready);
  };

  // An NPC shooter throws a few seconds after Roll wakes, or at once once you're ready.
  useEffect(() => {
    if (phase !== 'betting' || shooterIs !== 'npc') return;
    const t = setTimeout(throwNow, ready ? 300 : Math.max(0, rollFrom - Date.now()) + 2_000);
    return () => clearTimeout(t);
  }, [phase, shooterIs, ready, rollFrom]);

  useEffect(() => {
    if (phase === 'throwing') {
      const t = setTimeout(() => {
        const d = roll();
        const mineJudged = judge(mine, point, d);
        setMine(mineJudged.left);
        setBank((b) => b + mineJudged.back);
        setMyOutcomes(mineJudged.outcomes);
        setMyNet(betTotal(mine) ? mineJudged.net : null);
        setOthers((os) =>
          os.map((o) => {
            const r = judge(o.bets, point, d);
            return { ...o, bets: r.left, outcomes: r.outcomes, net: betTotal(o.bets) ? r.net : null };
          }),
        );
        setDice(d);
        setCall(stickmanCall(point, d));
        setRecent((r) => [{ dice: d, point }, ...r].slice(0, 20));
        setThrows((n) => n + 1);
        const total = d[0] + d[1];
        setHandThrows((n) => (point !== null && total === 7 ? 0 : n + 1));
        setPoint(nextPoint(point, total));
        setPhase('result');
      }, TIMES.throw);
      return () => clearTimeout(t);
    }
    if (phase === 'result') {
      const t = setTimeout(() => {
        setPhase('betting');
        setRollFrom(Date.now() + TIMES.wakes);
        setOthers((os) => os.map((o) => ({ ...o, bets: apply(o.bets, wants(o.style, o.bets, point)) })));
      }, TIMES.result);
      return () => clearTimeout(t);
    }
  }, [phase]);

  const seated = others.slice(0, count - 1);
  const shooterSeat = shooterIs === 'me' ? ME : shooterIs === 'npc' ? (seated.find((o) => o.style !== 'field')?.seat ?? ME) : (seated[0]?.seat ?? ME);
  const player = (seat: number, name: string, bets: Bets, you: boolean, outcomes: Outcome[], net: number | null): CrapsPlayerView => ({
    id: you ? 'me' : `seat-${seat}`,
    name,
    emoji: null,
    npc: !you && !(shooterIs === 'friend' && seat === shooterSeat),
    seat,
    connected: true,
    bank: you ? bank : 800,
    bets,
    shoots: true,
    ready: you && ready,
    outcomes: phase === 'result' ? outcomes : [],
    lastNet: phase === 'result' ? net : null,
    handNet: 0,
  });
  const view: CrapsView = {
    game: 'craps',
    code: 'PREV',
    phase,
    point,
    shooter: shooterSeat === ME ? 'me' : `seat-${shooterSeat}`,
    rollFrom: phase === 'betting' ? rollFrom : null,
    dice: phase === 'throwing' ? null : dice,
    call: phase === 'throwing' ? null : call,
    handThrows,
    throws,
    recent,
    longest: { name: 'Rosa', throws: 23 },
    players: [...seated.map((o) => player(o.seat, o.name, o.bets, false, o.outcomes, o.net)), player(ME, 'You', mine, true, myOutcomes, myNet)].sort((a, b) => a.seat - b.seat),
    seats: 6,
    limits: LIMITS,
    deadline: null,
    now: Date.now(),
    waiting: [],
    public: false,
    theme: theme || null,
    secret: false,
    // Bets leave the bankroll as they go down, but they're still yours until a throw settles them.
    nets: { me: bank + betTotal(mine) - 1_000 },
  };
  const me = view.players.find((p) => p.id === 'me')!;
  useCrapsSounds(view, 'me');
  const canThrow = phase === 'betting' && shooterIs === 'me' && Date.now() >= rollFrom && (point !== null || !!mine.pass || !!mine.dont);
  const themed = theme && isThemeCode(theme) ? theme : null;

  return (
    <div class={`app rl-preview cp-preview${themed ? ' themed' : ''}`} data-theme={themed ?? undefined} style={themed ? { '--back-img': `url(${themeBack(themed)})` } : undefined}>
      <header class="topbar pk-preview-bar">
        <span class="wordmark small">Craps</span>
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
          <span>Dice</span>
          <select value={shooterIs} onChange={(e) => setShooterIs((e.target as HTMLSelectElement).value as 'me')}>
            <option value="me">You</option>
            <option value="npc">An NPC</option>
            <option value="friend">A friend</option>
          </select>
        </label>
        <label class="pk-pick">
          <span>Throw</span>
          <select value={diceOnFelt ? 'felt' : 'tray'} onChange={(e) => setDiceOnFelt((e.target as HTMLSelectElement).value === 'felt')}>
            <option value="tray">Tray</option>
            <option value="felt">Across the felt</option>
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
        <span class="rl-bank">{money(bank)}</span>
      </header>
      <main class="rl-table">
        <CrapsTable view={view} me="me" mine={mine} onPlace={place} canBet={phase !== 'throwing'} onThrow={canThrow ? throwNow : undefined} diceOnFelt={diceOnFelt} />
        <CrapsDock
          view={view}
          me={me}
          skew={0}
          bets={mine}
          placing={placing}
          onPlacing={(p) => {
            if (p !== placing) playChip();
            setPlacing(p);
          }}
          onChange={change}
          onUndo={
            undo.length
              ? () => {
                  const prev = undo[undo.length - 1];
                  playBetChange(mine, prev);
                  setBank((b) => b + betTotal(mine) - betTotal(prev));
                  setMine(prev);
                  setUndo(undo.slice(0, -1));
                }
              : null
          }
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
