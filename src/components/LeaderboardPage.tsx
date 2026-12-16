import { ArrowLeft, ChevronDown, Play } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { type LeaderGame, type Leaderboard, type LeaderRow, isLeaderGame } from '../../shared/types.ts';
import { money } from '../format.ts';
import { lastTable, playerToken } from '../net.ts';
import { NameIcon } from './Emoji.tsx';

/** What a view counts: hands at the card games and craps (a shooter's hand), spins at roulette, tosses at Shoveltoss, and rounds of any overall. */
const unit = (game: LeaderGame): [string, string] =>
  game === 'roulette' ? ['spin', 'spins'] : game === 'shoveltoss' ? ['toss', 'tosses'] : game === 'all' ? ['round', 'rounds'] : ['hand', 'hands'];

function Row({ row, game }: { row: LeaderRow; game: LeaderGame }) {
  return (
    <li class={`lb-row${row.you ? ' mine' : ''}${row.rank <= 3 ? ` top${row.rank}` : ''}`}>
      <span class="lb-rank">{row.rank}</span>
      {/* The name opens their profile (yours, for your own row). */}
      <a class="lb-name" href={row.you ? '/profile' : `/p/${row.id}`}>
        <NameIcon emoji={row.emoji} />
        {row.name}
        {row.you && <span class="plate-you"> (you)</span>}
        <span class="lb-id">{row.id}</span>
      </a>
      <span class="lb-hands">
        {row.hands.toLocaleString()} {unit(game)[row.hands === 1 ? 0 : 1]}
      </span>
      <span class={`lb-profit ${row.profit > 0 ? 'up' : row.profit < 0 ? 'down' : ''}`}>{money(row.profit, { sign: true })}</span>
    </li>
  );
}

/** /leaderboard: everyone's all-time standings, refreshed every half minute. */
const VIEWS: { game: LeaderGame; label: string }[] = [
  { game: 'all', label: 'Overall' },
  { game: 'blackjack', label: 'Blackjack' },
  { game: 'holdem', label: "Hold'em" },
  { game: 'roulette', label: 'Roulette' },
  { game: 'craps', label: 'Craps' },
  { game: 'shoveltoss', label: 'Shoveltoss' },
];

export function LeaderboardPage() {
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Overall, or one game's standings; kept in the address (?game=holdem) so a view can be linked.
  const [game, setGame] = useState<LeaderGame>(() => {
    const g = new URLSearchParams(location.search).get('game');
    return isLeaderGame(g) ? g : 'all';
  });
  const choose = (g: LeaderGame) => {
    setGame(g);
    setBoard(null);
    history.replaceState(null, '', g === 'all' ? '/leaderboard' : `/leaderboard?game=${g}`);
  };

  useEffect(() => {
    document.title = 'Leaderboard | buddies.casino';
    const load = async () => {
      try {
        // Your token goes in a header so the server can mark your row; it never appears in a URL.
        const res = await fetch(`/api/leaderboard?game=${game}`, { headers: { 'x-player-token': playerToken() } });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? 'Could not load the leaderboard.');
        setBoard(body as Leaderboard);
        setError(null);
      } catch (e) {
        setError((e as Error).message || 'Could not load the leaderboard.');
      }
    };
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [game]);

  const table = lastTable();
  const youBelow = board?.you && !board.top.some((r) => r.you);

  return (
    <main class="lb-page">
      <header class="lb-head">
        <a class="wordmark small lb-home" href="/">
          buddies.casino
        </a>
        <a class="btn ghost small" href={table ? `/t/${table}` : '/'}>
          {table ? <ArrowLeft size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {table ? `Back to table ${table}` : 'Play'}
        </a>
      </header>

      {/* The title, and which standings: overall or one game's, picked from a list. */}
      <div class="lb-top">
        <h1 class="lb-title">Leaderboard</h1>
        <label class="lb-game">
          <select value={game} aria-label="Standings" onChange={(e) => choose((e.target as HTMLSelectElement).value as LeaderGame)}>
            {VIEWS.map((v) => (
              <option key={v.game} value={v.game}>
                {v.label}
              </option>
            ))}
          </select>
          <ChevronDown size={18} aria-hidden="true" />
        </label>
      </div>

      {error && <p class="lb-note">{error}</p>}
      {!board && !error && <p class="lb-note">Loading…</p>}
      {board && board.top.length === 0 && <p class="lb-note">Nobody's ranked yet. Play {board.minHands} {unit(game)[1]} to be first on the board.</p>}
      {board && board.top.length > 0 && (
        <ol class="lb-list">
          {board.top.map((r) => (
            <Row key={r.rank} row={r} game={game} />
          ))}
          {youBelow && (
            <>
              <li class="leader-gap" aria-hidden="true">
                ⋯
              </li>
              <Row row={board.you!} game={game} />
            </>
          )}
        </ol>
      )}
      {board && !board.you && board.yourHands > 0 && (
        <p class="lb-note">
          You've played {board.yourHands} {unit(game)[board.yourHands === 1 ? 0 : 1]}. {board.minHands - board.yourHands} more to be ranked.
        </p>
      )}
    </main>
  );
}
