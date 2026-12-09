// First, before anything reads storage: adopt a player carried over from another address.
import './migrate.ts';
import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource-variable/hanken-grotesk';
import './styles.css';

import { LogOut, Menu } from 'lucide-preact';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { settleCardsNow } from './components/Card.tsx';
import { Dock } from './components/Dock.tsx';
import { BuybackModal } from './components/Buyback.tsx';
import { CardGallery } from './components/CardGallery.tsx';
import { HoldemPreview } from './components/holdem/HoldemPreview.tsx';
import { LeaderboardPage } from './components/LeaderboardPage.tsx';
import { Lobby } from './components/Lobby.tsx';
import { ProfilePage, UnlockPopup } from './components/Profile.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { Table } from './components/Table.tsx';
import { money } from './format.ts';
import { isThemeCode, themeBack } from '../shared/themes.ts';
import { lastTable, savedEmoji, savedName, useConnection } from './net.ts';
import { useTableSounds } from './sound.ts';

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
    // Your chips at this table: blackjack's bankroll (or stack), or your Hold'em stack.
    const chips = me ? ('bankroll' in me ? me.bankroll : me.stack) : null;
    document.title = conn.table ? `Table ${conn.table.code}${chips !== null ? ` (${money(chips)})` : ''}` : 'BLKJK';
  }, [conn.table, conn.playerId]);

  // The card back is fetched as you sit down (the default, or a themed table's own), so the
  // dealer's hole card never shows blank while it loads.
  const tableTheme = conn.table?.theme;
  useEffect(() => {
    new Image().src = tableTheme && isThemeCode(tableTheme) ? themeBack(tableTheme) : '/backs/default.jpg';
  }, [tableTheme]);

  useTableSounds(joined && conn.table?.game === 'blackjack' ? conn.table : null, conn.playerId);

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
  // Hold'em tables arrive with the poker engine (docs/casino-plan.md, part 2); none can be opened yet.
  if (table.game !== 'blackjack') {
    return (
      <main class="lb-page">
        <p class="lobby-error" role="alert">
          This table plays Texas Hold'em, which isn't open yet.
        </p>
      </main>
    );
  }
  const theme = table.theme && isThemeCode(table.theme) ? table.theme : null;
  const me = table.players.find((p) => p.id === conn.playerId);

  return (
    <div
      class={`app${theme ? ' themed' : ''}`}
      data-theme={theme ?? undefined}
      // A themed table's card back, used by every face-down card (see .themed .card-back).
      style={theme ? { '--back-img': `url(${themeBack(theme)})` } : undefined}
    >
      <header class="topbar">
        <span class="wordmark small">BLKJK</span>
        {conn.status !== 'open' && <span class="conn-warn">Reconnecting…</span>}
        {me && (
          <span class="topbar-bank">
            {/* With a table stack set, the top bar shows the stack and, smaller, the whole bankroll. */}
            <span class="topbar-label">{me.stackLimit !== null ? 'Stack' : 'Bankroll'}</span>
            <span class="topbar-value">{money(me.bankroll)}</span>
            {me.stackLimit !== null && <span class="topbar-bank-total">of {money(me.bank)}</span>}
          </span>
        )}
        {/* Leave the table: a labelled button on desktop, an exit icon on a phone. */}
        <button
          class="leave-btn"
          onClick={() => {
            setSheet(false);
            conn.leave();
            setCode(null);
          }}
          aria-label="Leave table"
          title="Leave table"
        >
          <LogOut size={18} aria-hidden="true" />
          <span class="leave-label">Leave table</span>
        </button>
        {/* Opens the table menu (code, invite link, bankrolls, leaderboard, log) on a phone. */}
        <button
          class="table-btn"
          onClick={() => setSheet(true)}
          aria-expanded={sheet}
          aria-label={`Table menu: ${table.code}, ${table.players.length} ${table.players.length === 1 ? 'player' : 'players'}`}
          title="Table menu"
        >
          <Menu size={20} aria-hidden="true" />
        </button>
      </header>
      <main class="room">
        <div class="table-col">
          <Table table={table} me={conn.playerId} skew={conn.skew} send={conn.send} reactions={conn.reactions} />
          {me ? (
            <Dock
              table={table}
              me={me}
              send={conn.send}
              skew={conn.skew}
              onLeave={() => {
                setSheet(false);
                conn.leave();
                setCode(null);
              }}
            />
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
          leaderboard={conn.leaderboard}
          send={conn.send}
        />
      </main>
      {toast && (
        <div class="toast" role="alert">
          {toast}
        </div>
      )}
      {conn.buyback && <BuybackModal view={conn.buyback} send={conn.send} />}
      {conn.unlocked && (
        <UnlockPopup
          theme={conn.unlocked}
          onClose={conn.dismissUnlocked}
          onViewCollection={() => {
            conn.dismissUnlocked();
            location.href = '/profile';
          }}
        />
      )}
    </div>
  );
}

const path = location.pathname.replace(/\/$/, '');
render(
  // The card gallery and the Hold'em preview are development tools: production builds leave them out.
  path === '/leaderboard' ? (
    <LeaderboardPage />
  ) : path === '/profile' ? (
    <ProfilePage />
  ) : import.meta.env.DEV && path === '/cards' ? (
    <CardGallery />
  ) : import.meta.env.DEV && path === '/holdem' ? (
    <HoldemPreview />
  ) : (
    <App />
  ),
  document.getElementById('app')!,
);
