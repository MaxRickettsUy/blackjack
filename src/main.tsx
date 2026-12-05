import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource-variable/hanken-grotesk';
import './styles.css';

import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { settleCardsNow } from './components/Card.tsx';
import { Dock } from './components/Dock.tsx';
import { Lobby } from './components/Lobby.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { Table } from './components/Table.tsx';
import { money } from './format.ts';
import { lastTable, savedEmoji, savedName, useConnection } from './net.ts';
import { useMuted, useTableSounds } from './sound.ts';

const codeFromPath = () => location.pathname.match(/^\/t\/([A-Za-z]{4})\/?$/)?.[1]?.toUpperCase() ?? null;

function App() {
  const conn = useConnection();
  const [code, setCode] = useState(codeFromPath);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  // Your icon: kept on this device, and sent to the table when it changes.
  const [emoji, setEmojiState] = useState(savedEmoji);
  const setEmoji = (e: string | null) => {
    setEmojiState(e);
    conn.setEmoji(e);
  };

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  // Returning to an invite link, or to the app at all, with a saved name sits you straight back
  // down at your table, with the bankroll you had there.
  useEffect(() => {
    const name = savedName();
    const back = code ?? lastTable();
    if (back && name) conn.join(name, back);
    const onPop = () => setCode(codeFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!conn.error || !conn.table) return;
    setToast(conn.error.message);
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [conn.error]);

  const joined = conn.table && conn.playerId;
  // Cards already on the table when you sit down appear in place rather than flying in.
  const wasJoined = useRef(false);
  if (joined && !wasJoined.current) settleCardsNow();
  wasJoined.current = !!joined;

  useEffect(() => {
    const me = conn.table?.players.find((p) => p.id === conn.playerId);
    document.title = conn.table ? `Table ${conn.table.code}${me ? ` (${money(me.bankroll)})` : ''}` : 'BLKJK';
  }, [conn.table, conn.playerId]);

  const [muted, toggleMute] = useMuted();
  useTableSounds(joined ? conn.table : null, conn.playerId);

  if (!joined) {
    return (
      <Lobby
        code={code}
        initialName={savedName()}
        busy={conn.status === 'connecting' || conn.status === 'reconnecting'}
        error={conn.error?.message ?? null}
        onJoin={(name, c) => conn.join(name, c)}
        emoji={emoji}
        onEmoji={setEmoji}
      />
    );
  }

  const table = conn.table!;
  const me = table.players.find((p) => p.id === conn.playerId);

  return (
    <div class="app">
      <header class="topbar">
        <span class="wordmark small">BLKJK</span>
        {conn.status !== 'open' && <span class="conn-warn">Reconnecting…</span>}
        {me && (
          <span class="topbar-bank">
            <span class="topbar-label">Bankroll</span>
            <span class="topbar-value">{money(me.bankroll)}</span>
          </span>
        )}
        <button
          class={`sound-btn${muted ? ' muted' : ''}`}
          onClick={toggleMute}
          aria-pressed={!muted}
          aria-label={muted ? 'Turn card sounds on' : 'Turn card sounds off'}
          title={muted ? 'Sound off' : 'Sound on'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path class="sound-speaker" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
            {muted ? (
              <path class="sound-waves" d="M16 9.5l5 5M21 9.5l-5 5" />
            ) : (
              <path class="sound-waves" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
            )}
          </svg>
        </button>
        <button class="table-btn" onClick={() => setSheet(true)} aria-expanded={sheet}>
          <span class="table-btn-code">{table.code}</span>
          <span class="table-btn-count">
            {table.players.length} {table.players.length === 1 ? 'player' : 'players'}
          </span>
        </button>
      </header>
      <main class="room">
        <div class="table-col">
          <Table table={table} me={conn.playerId} skew={conn.skew} send={conn.send} reactions={conn.reactions} />
          {me ? (
            <Dock table={table} me={me} send={conn.send} skew={conn.skew} />
          ) : (
            <section class="dock">
              <p class="dock-note">
                {table.waiting.some((w) => w.id === conn.playerId)
                  ? "The table's full for this hand. You'll sit down as soon as it ends."
                  : "You've left your seat."}
              </p>
            </section>
          )}
        </div>
        {sheet && <div class="sheet-backdrop" onClick={() => setSheet(false)} />}
        <Sidebar
          table={table}
          me={conn.playerId}
          open={sheet}
          onClose={() => setSheet(false)}
          emoji={me?.emoji ?? emoji}
          onEmoji={setEmoji}
          leaderboard={conn.leaderboard}
          send={conn.send}
          onLeave={() => {
            setSheet(false);
            conn.leave();
            setCode(null);
          }}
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

render(<App />, document.getElementById('app')!);
