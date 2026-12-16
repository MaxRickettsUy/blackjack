import { useEffect, useRef, useState } from 'preact/hooks';
import { LOOKS, LOOK_IDS, isLookId, lookBack } from '../../../shared/looks.ts';
import {
  type BaccaratMove,
  type BaccaratPhase,
  type BaccaratPlayerView,
  type BaccaratView,
  type Bead,
  type BetId,
  type Bets,
  addChip,
  betTotal,
  betsProblem,
  dealRound,
  judge,
  payout,
} from '../../../shared/baccarat.ts';
import type { Card, PublicCard, Rank, Suit } from '../../../shared/types.ts';
import { money } from '../../format.ts';
import { playBetChange, playChip, useBaccaratSounds } from '../../sound.ts';
import { BaccaratDock, type Placing } from './BaccaratDock.tsx';
import { BaccaratTable } from './BaccaratTable.tsx';

/**
 * /baccarat-preview: the baccarat table and dock (the same ones the game uses), played against a
 * pretend table in the browser: sample players around you, and rounds dealt here with the
 * server's timing, each card shown only as it turns. `?deal=natural`, `third` or `tie` deals that
 * kind of round every time, to look at each. Development only.
 */

const ME = 2;
const T = { clock: 20_000, deal: 1_600, turn: 650, hands: 1_000, third: 1_300, thirdTurn: 1_000, decide: 900, result: 5_000 };

const OTHERS: { seat: number; name: string; bets: Bets }[] = [
  { seat: 0, name: 'Rosa', bets: { banker: 25 } },
  { seat: 1, name: 'Lou', bets: { player: 50 } },
  { seat: 3, name: 'Priya', bets: { banker: 10, tie: 5 } },
  { seat: 4, name: 'Dmitri', bets: { player: 25, ppair: 5 } },
  { seat: 5, name: 'June', bets: { banker: 100 } },
];

const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
type Kind = '' | 'natural' | 'third' | 'tie';

let serial = 0;
const randomCard = (): Card => ({ id: `p${serial++}`, rank: RANKS[Math.floor(Math.random() * 13)], suit: SUITS[Math.floor(Math.random() * 4)] });

/** A round dealt off a pretend endless shoe, until it's the kind asked for. */
function dealKind(kind: Kind) {
  for (;;) {
    const r = dealRound(randomCard);
    const o = judge(r.player, r.banker);
    if (!kind || (kind === 'natural' && o.natural) || (kind === 'third' && r.player.length + r.banker.length >= 5) || (kind === 'tie' && o.winner === 'tie')) return r;
  }
}

const sampleRoad = (): Bead[] =>
  [...'BBPBTPPBBBPBPPTBBPB'].map((c, i) => ({ winner: c === 'B' ? 'banker' : c === 'P' ? 'player' : 'tie', playerPair: i === 4, bankerPair: i === 9, natural: i % 5 === 0 }));

export function BaccaratPreview() {
  const q = new URLSearchParams(location.search);
  const [count, setCount] = useState(() => Math.max(1, Math.min(6, Number(q.get('players')) || 4)));
  const [theme, setTheme] = useState(() => q.get('theme') ?? '');
  const [kind, setKind] = useState<Kind>(() => (['natural', 'third', 'tie'].includes(q.get('deal') ?? '') ? (q.get('deal') as Kind) : ''));
  useEffect(() => {
    const next = new URLSearchParams({ players: String(count), ...(theme ? { theme } : {}), ...(kind ? { deal: kind } : {}) });
    history.replaceState(null, '', `/baccarat-preview?${next}`);
  }, [count, theme, kind]);
  document.title = 'Baccarat preview | buddies.casino';

  const [phase, setPhase] = useState<BaccaratPhase>('betting');
  const [round, setRound] = useState(19);
  const [hands, setHands] = useState<{ player: Card[]; banker: Card[] }>({ player: [], banker: [] });
  const [out, setOut] = useState<Set<string>>(new Set());
  const [up, setUp] = useState<Set<string>>(new Set());
  const [road, setRoad] = useState<Bead[]>(sampleRoad);
  const [bank, setBank] = useState(1_000);
  const [mine, setMine] = useState<Bets>({});
  const [riding, setRiding] = useState<Bets>({});
  const [undo, setUndo] = useState<Bets[]>([]);
  const [lastBets, setLastBets] = useState<Bets | null>(null);
  const [lastNet, setLastNet] = useState<number | null>(null);
  const [placing, setPlacing] = useState<Placing>(5);
  const [deadline, setDeadline] = useState<number | null>(() => Date.now() + T.clock);
  const [toast, setToast] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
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
    if (!deadline && betTotal(next)) setDeadline(Date.now() + T.clock);
  };
  const place = (bet: BetId) => {
    if (placing === 'eraser') {
      if (!mine[bet]) return;
      const { [bet]: _, ...rest } = mine;
      change(rest);
    } else change(addChip(mine, bet, placing));
  };

  // The deal and the reveal, on the server's timing (server/baccarat/room.ts).
  const deal = () => {
    const bets = mine;
    const r = dealKind(kind);
    const [p, b] = [r.player, r.banker];
    setBank((x) => x - betTotal(bets));
    setRiding(bets);
    setLastBets(bets);
    setMine({});
    setUndo([]);
    setRound((n) => n + 1);
    setDeadline(null);
    setHands(r);
    setUp(new Set());
    setOut(new Set([p[0], b[0], p[1], b[1]].map((c) => c.id)));
    setPhase('dealing');
    const steps: { after: number; deal?: string; turn?: string }[] = [
      { after: T.deal, turn: p[0].id },
      { after: T.turn, turn: p[1].id },
      { after: T.hands, turn: b[0].id },
      { after: T.turn, turn: b[1].id },
    ];
    for (const c of [p[2], b[2]]) if (c) steps.push({ after: T.third, deal: c.id }, { after: T.thirdTurn, turn: c.id });
    let at = 0;
    for (const s of steps) {
      at += s.after;
      timers.current.push(
        setTimeout(() => {
          setPhase('revealing');
          if (s.deal) setOut((o) => new Set([...o, s.deal!]));
          if (s.turn) setUp((u) => new Set([...u, s.turn!]));
        }, at),
      );
    }
    at += T.decide;
    timers.current.push(
      setTimeout(() => {
        const o = judge(p, b);
        const back = payout(bets, o).back;
        setBank((x) => x + back);
        setLastNet(back - betTotal(bets));
        setRoad((rd) => [...rd, { winner: o.winner, playerPair: o.playerPair, bankerPair: o.bankerPair, natural: o.natural }]);
        setPhase('result');
      }, at),
    );
    timers.current.push(
      setTimeout(() => {
        setPhase('betting');
        setHands({ player: [], banker: [] });
        setOut(new Set());
        setUp(new Set());
        setRiding({});
        setDeadline(Date.now() + T.clock);
      }, at + T.result),
    );
  };
  // Alone at a pretend table, pressing Deal deals at once.
  const move = (m: BaccaratMove) => {
    if (m.kind === 'ready' && m.ready && phase === 'betting' && betTotal(mine)) deal();
  };
  // The clock running out: the cards come out for your chips, or it waits for some.
  useEffect(() => {
    if (phase !== 'betting' || !deadline) return;
    const t = setTimeout(() => (betTotal(mine) ? deal() : setDeadline(null)), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(t);
  }, [phase, deadline, mine]);

  const outcome = phase === 'result' ? judge(hands.player, hands.banker) : null;
  const shown = (cards: Card[]): PublicCard[] => cards.filter((c) => out.has(c.id)).map((c) => (up.has(c.id) ? c : { id: c.id, hidden: true }));
  const player = (seat: number, name: string, bets: Bets, you: boolean): BaccaratPlayerView => ({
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
    lastNet: you ? lastNet : outcome ? payout(bets, outcome).back - betTotal(bets) : null,
    wins: outcome ? payout(bets, outcome).wins : [],
  });
  const view: BaccaratView = {
    game: 'baccarat',
    code: 'PREV',
    phase,
    round,
    players: [...OTHERS.slice(0, count - 1).map((o) => player(o.seat, o.name, o.bets, false)), player(ME, 'You', phase === 'betting' ? mine : riding, true)].sort((a, b) => a.seat - b.seat),
    hands: { player: shown(hands.player), banker: shown(hands.banker) },
    outcome,
    road,
    shoe: { remaining: 312, total: 416 },
    seats: 6,
    deadline: phase === 'betting' ? deadline : null,
    now: Date.now(),
    waiting: [],
    public: false,
    theme: theme || null,
    secret: false,
    nets: { me: bank + (phase === 'dealing' || phase === 'revealing' ? betTotal(riding) : 0) - 1_000 },
  };
  const me = view.players.find((p) => p.id === 'me')!;
  useBaccaratSounds(view, 'me');
  const themed = theme && isLookId(theme) ? theme : null;

  return (
    <div class={`app rl-preview${themed ? ' themed' : ''}`} data-theme={themed ?? undefined} style={themed ? { '--back-img': `url(${lookBack(themed)})` } : undefined}>
      <header class="topbar pk-preview-bar">
        <span class="wordmark small">Baccarat</span>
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
          <span>Deals</span>
          <select value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value as Kind)}>
            <option value="">At random</option>
            <option value="natural">A natural</option>
            <option value="third">Third cards</option>
            <option value="tie">A tie</option>
          </select>
        </label>
        <span class="rl-bank">{money(bank)}</span>
      </header>
      <main class="rl-table bc-table">
        <BaccaratTable view={view} me="me" mine={phase === 'betting' ? mine : riding} onPlace={place} canBet={phase === 'betting'} />
        <BaccaratDock
          view={view}
          me={me}
          skew={0}
          bets={phase === 'betting' ? mine : riding}
          placing={placing}
          onPlacing={(p) => {
            if (p !== placing) playChip();
            setPlacing(p);
          }}
          onBets={change}
          onUndo={
            undo.length
              ? () => {
                  setMine(undo[undo.length - 1]);
                  setUndo(undo.slice(0, -1));
                }
              : null
          }
          onMove={move}
          onBuyback={() => setBank(1_000)}
        />
      </main>
      {toast && (
        <div class="toast" role="alert">
          {toast}
        </div>
      )}
    </div>
  );
}
