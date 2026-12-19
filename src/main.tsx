// First, before anything reads storage: adopt a player carried over from another address.
import './migrate.ts';
// No pinch or double-tap zoom, on any page.
import './zoom.ts';
import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource-variable/hanken-grotesk';
import './styles.css';

import { CircleHelp, LogOut, Menu } from 'lucide-preact';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { settleCardsNow } from './components/Card.tsx';
import { BuybackModal } from './components/Buyback.tsx';
import { GameRules } from './components/GameRules.tsx';
import { Weekly } from './components/Weekly.tsx';
import { ObjectiveDoneNote } from './components/Objectives.tsx';
import { CardGallery } from './components/CardGallery.tsx';
import { HoldemPreview } from './components/holdem/HoldemPreview.tsx';
import { CrapsPreview } from './components/craps/CrapsPreview.tsx';
import { ShoveltossArt } from './components/shoveltoss/ShoveltossArt.tsx';
import { ShoveltossPreview } from './components/shoveltoss/ShoveltossPreview.tsx';
import { RoulettePreview } from './components/roulette/RoulettePreview.tsx';
import { LeaderboardPage } from './components/LeaderboardPage.tsx';
import { Lobby, gamePath } from './components/Lobby.tsx';
import { Secrets } from './components/Secrets.tsx';
import { FirstVisit } from './components/SignUp.tsx';
import { Snow } from './components/Snow.tsx';
import { PlayerPage, ProfilePage, UnlockPopup } from './components/Profile.tsx';
import { type MenuTab, Sidebar } from './components/Sidebar.tsx';
import { ChatShortcut } from './components/Emoji.tsx';
import { GlobalChat, PageChat } from './components/GlobalChat.tsx';
import { money } from './format.ts';
import { isLookId, lookBack } from '../shared/looks.ts';
import { lastTable, savedEmoji, useAccount, useConnection } from './net.ts';
import { BlackjackBank, BlackjackPlay, BlackjackStackSetting } from './games/blackjack.tsx';
import { HoldemBank, HoldemPlay, HoldemSeatSettings } from './games/holdem.tsx';
import { CrapsBank, CrapsPlay, CrapsSeatSettings } from './games/craps.tsx';
import { ShoveltossBank, ShoveltossPlay } from './games/shoveltoss.tsx';
import { BaccaratBank, BaccaratPlay } from './games/baccarat.tsx';
import { SlotsBank, SlotsPlay } from './games/slots.tsx';
import { SlotsPreview } from './components/slots/SlotsPreview.tsx';
import { BaccaratPreview } from './components/baccarat/BaccaratPreview.tsx';
import { RouletteBank, RoulettePlay } from './games/roulette.tsx';
import { UpdateBar, isStale, watchBuild } from './build.tsx';
import { Navigate } from './nav.ts';

const codeFromPath = (path: string) => path.match(/^\/t\/([A-Za-z]{4})\/?$/)?.[1]?.toUpperCase() ?? null;

type StandaloneRoute = { kind: 'leaderboard' } | { kind: 'profile' } | { kind: 'player'; id: string };
function standaloneRoute(pathname: string): StandaloneRoute | null {
  const clean = pathname.replace(/\/$/, '') || '/';
  if (clean === '/leaderboard') return { kind: 'leaderboard' };
  if (clean === '/profile') return { kind: 'profile' };
  if (/^\/p\/[^/]+$/.test(clean)) return { kind: 'player', id: decodeURIComponent(clean.slice(3)).toUpperCase() };
  return null;
}

function App() {
  const conn = useConnection();
  // The address, kept as state so moving between every page re-renders in-app without reloading.
  const [path, setPath] = useState(() => location.pathname + location.search);
  const pathname = path.split('?')[0];
  const standalone = standaloneRoute(pathname);
  const code = codeFromPath(pathname);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [tab, setTab] = useState<MenuTab>('games');
  const [slotSpinning, setSlotSpinning] = useState(false);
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

  // Returning to an invite link, or to the app at all, sits you straight back down at your table
  // as your username, once it's known; so does an invite link the moment you've picked one.
  const account = useAccount();
  const rejoined = useRef(false);
  useEffect(() => {
    if (!account || rejoined.current) return;
    rejoined.current = true;
    // Standalone pages keep the Back to table link without taking a seat in the background.
    const back = standalone ? null : code ?? lastTable();
    if (back) conn.join(account.username, back);
    else conn.listen();
  }, [account]);
  useEffect(() => {
    const onPop = () => {
      if (isStale()) return location.reload();
      setSheet(false);
      setRulesOpen(false);
      setPath(location.pathname + location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!conn.error || !conn.table) return;
    setToast(conn.error.message);
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [conn.error]);

  const joined = Boolean(conn.table && conn.playerId);
  const go = (to: string) => {
    // Out of date: load the next page fresh, onto the new build, rather than moving within this one.
    if (isStale()) return location.assign(to);
    setSheet(false);
    setRulesOpen(false);
    const targetPath = to.split('?')[0];
    const targetStandalone = standaloneRoute(targetPath);
    const targetCode = codeFromPath(targetPath);
    if (targetStandalone) {
      // Keep any live seat connected so "Back to table" returns straight away.
      if (to !== location.pathname + location.search) history.pushState(null, '', to);
      setPath(to);
      window.scrollTo(0, 0);
      return;
    }
    if (targetCode) {
      if (joined && conn.table!.code !== targetCode) {
        setTab('games');
        conn.leave(to);
      } else if (to !== location.pathname + location.search) {
        history.pushState(null, '', to);
      }
      setPath(to);
      window.scrollTo(0, 0);
      if (account && (!joined || conn.table!.code !== targetCode)) conn.join(account.username, targetCode);
      return;
    }
    if (joined) {
      setTab('games');
      conn.leave(to);
    } else if (to !== location.pathname + location.search) {
      history.pushState(null, '', to);
    }
    setPath(to);
    window.scrollTo(0, 0);
  };

  // Back in the lobby, pick up an icon you may have changed on the menu's Profile tab meanwhile.
  useEffect(() => {
    if (!joined) {
      setEmojiState(savedEmoji());
      setRulesOpen(false);
    }
  }, [joined]);
  // Cards already on the table when you sit down appear in place rather than flying in.
  const wasJoined = useRef(false);
  if (joined && !wasJoined.current) settleCardsNow();
  wasJoined.current = joined;

  useEffect(() => {
    const me = conn.table?.players.find((p) => p.id === conn.playerId);
    // Blackjack uses the bankroll or table stack, Hold’em uses chips, and the other games use the bankroll.
    const chips = me ? ('bankroll' in me ? me.bankroll : 'stack' in me ? me.stack : me.bank) : null;
    // Away from a table (or viewing Leaderboard/Profile), that page names itself.
    if (conn.table && !standalone) document.title = `Table ${conn.table.code}${chips !== null ? ` (${money(chips)})` : ''}`;
  }, [conn.table, conn.playerId, standalone]);

  // The card back is fetched as you sit down (the default, or a themed table's own), so the
  // dealer's hole card never shows blank while it loads.
  const tableTheme = conn.table?.theme;
  useEffect(() => {
    new Image().src = isLookId(tableTheme) ? lookBack(tableTheme) : '/backs/default.jpg';
  }, [tableTheme]);

  if (standalone) {
    return (
      <Navigate.Provider value={go}>
        <PageChat conn={conn}>
          {standalone.kind === 'leaderboard' ? (
            <LeaderboardPage />
          ) : standalone.kind === 'profile' ? (
            <ProfilePage />
          ) : (
            <PlayerPage key={standalone.id} id={standalone.id} />
          )}
        </PageChat>
      </Navigate.Provider>
    );
  }
  if (!joined) {
    return (
      <Navigate.Provider value={go}>
        <PageChat conn={conn}>
          <Lobby
            // Afresh once the account is known, so the rooms start from your username.
            key={account ? 'account' : 'none'}
            path={pathname}
            code={code}
            initialName={account?.username ?? ''}
            busy={conn.status === 'connecting' || conn.status === 'reconnecting'}
            error={conn.error && !conn.error.atTable ? conn.error.message : null}
            go={go}
            onJoin={(name, c, game, stakes, look) => conn.join(name, c, game, stakes, look)}
            emoji={emoji}
            onEmoji={setEmoji}
          />
          {/* The secret tables, once; then the week's free game, offered as you come in, whether to the lobby or straight to your table. */}
          <Secrets />
          <Weekly />
        </PageChat>
      </Navigate.Provider>
    );
  }

  // The shell around every table: the top bar, the menu, pop-ups and the connection. The game
  // supplies its table and dock, the chips in the top bar, and its own sections of the menu.
  const table = conn.table!;
  const theme = isLookId(table.theme) ? table.theme : null;
  // Leaving takes you back to the room of the game you were playing, to pick another table, or
  // from the menu's Games tab to another game's room.
  const leaveTo = (to: string) => {
    setSheet(false);
    setRulesOpen(false);
    setTab('games');
    conn.leave(to);
    if (isStale()) return location.replace(to);
    setPath(to);
    window.scrollTo(0, 0);
  };
  const leave = () => leaveTo(gamePath(table.game));
  let play: preact.ComponentChildren;
  let bank: preact.ComponentChildren = null;
  let menuTop: preact.ComponentChildren = null;
  if (table.game === 'blackjack') {
    const me = table.players.find((p) => p.id === conn.playerId);
    play = <BlackjackPlay table={table} conn={conn} onLeave={leave} />;
    if (me) {
      bank = <BlackjackBank me={me} net={table.nets[me.id]} />;
      menuTop = <BlackjackStackSetting table={table} me={me} send={conn.send} />;
    }
  } else if (table.game === 'holdem') {
    const me = table.players.find((p) => p.id === conn.playerId);
    play = <HoldemPlay table={table} conn={conn} />;
    if (me) {
      bank = <HoldemBank me={me} net={table.nets[me.id]} />;
      menuTop = <HoldemSeatSettings table={table} me={me} send={conn.send} />;
    }
  } else if (table.game === 'roulette') {
    const me = table.players.find((p) => p.id === conn.playerId);
    play = <RoulettePlay table={table} conn={conn} />;
    if (me) bank = <RouletteBank me={me} net={table.nets[me.id]} />;
  } else if (table.game === 'shoveltoss') {
    const me = table.players.find((p) => p.id === conn.playerId);
    play = <ShoveltossPlay table={table} conn={conn} />;
    if (me) bank = <ShoveltossBank me={me} net={table.nets[me.id]} />;
  } else if (table.game === 'slots') {
    const me = table.players.find(p => p.id === conn.playerId);
    play = <SlotsPlay table={table} conn={conn} onSpinning={setSlotSpinning} />;
    if (me) bank = <SlotsBank me={me} net={table.nets[me.id]} spinning={slotSpinning} />;
  } else if (table.game === 'craps') {
    const me = table.players.find((p) => p.id === conn.playerId);
    play = <CrapsPlay table={table} conn={conn} />;
    if (me) {
      bank = <CrapsBank me={me} net={table.nets[me.id]} />;
      menuTop = <CrapsSeatSettings me={me} send={conn.send} />;
    }
  } else {
    const me = table.players.find((p) => p.id === conn.playerId);
    play = <BaccaratPlay table={table} conn={conn} />;
    if (me) bank = <BaccaratBank me={me} net={table.nets[me.id]} />;
  }

  return (
    <Navigate.Provider value={go}>
    <div
      class={`app${theme ? ' themed' : ''}`}
      data-theme={theme ?? undefined}
      // A themed table's card back, used by every face-down card (see .themed .card-back).
      style={theme ? { '--back-img': `url(${lookBack(theme)})` } : undefined}
    >
      <header class="topbar">
        {/* The name, shortened to "buddies" on a narrow phone, where the top bar is full. */}
        <span class="wordmark small">
          buddies<span class="wordmark-tld">.casino</span>
        </span>
        {conn.status !== 'open' && <span class="conn-warn">Reconnecting…</span>}
        {bank}
        {/* How to play this game: an icon on a phone, a labelled button on desktop. */}
        <button
          class="rules-btn"
          onClick={() => setRulesOpen(true)}
          aria-label="How to play"
          title="How to play"
        >
          <CircleHelp size={18} aria-hidden="true" />
          <span class="rules-label">Rules</span>
        </button>
        {/* Leave the table: a labelled button on desktop, an exit icon on a phone. */}
        <button
          class="leave-btn"
          onClick={leave}
          aria-label="Leave table"
          title="Leave table"
        >
          <LogOut size={18} aria-hidden="true" />
          <span class="leave-label">Leave table</span>
        </button>
        {/* Opens the table menu (other games, the table's code and settings, your profile) on a phone. */}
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
          <ChatShortcut.Provider value={{
            unread: conn.unread,
            open: () => {
              setTab('chat');
              if (!matchMedia('(min-width: 961px)').matches) setSheet(true);
            },
          }}>
            {play}
          </ChatShortcut.Provider>
          {/* The Holiday table's snow, whichever game is wearing it. */}
          {theme === 'holiday' && <Snow />}
        </div>
        {sheet && <div class="sheet-backdrop" onClick={() => setSheet(false)} />}
        <Sidebar
          table={table}
          me={conn.playerId}
          open={sheet}
          onClose={() => setSheet(false)}
          onGo={leaveTo}
          send={conn.send}
          gameTop={menuTop}
          tab={tab}
          setTab={setTab}
          unread={conn.unread}
          chat={<GlobalChat conn={conn} />}
        />
      </main>
      {toast && (
        <div class="toast" role="alert">
          {toast}
        </div>
      )}
      {conn.objectiveNote && <ObjectiveDoneNote key={conn.objectiveNote.id} note={conn.objectiveNote} onDone={conn.dismissObjectiveNote} />}
      {rulesOpen && <GameRules game={table.game} onClose={() => setRulesOpen(false)} />}
      <Secrets />
      <Weekly />
      {conn.buyback && (
        <BuybackModal view={conn.buyback} onMove={(move) => conn.send({ t: 'buyback-move', move })} onCollect={() => conn.send({ t: 'buyback-collect' })} />
      )}
      {conn.unlocked && (
        <UnlockPopup
          key={conn.unlocked.look}
          look={conn.unlocked.look}
          reward={conn.unlocked.reward}
          kicker={conn.unlocked.kicker}
          onClose={conn.dismissUnlocked}
          onViewCollection={() => {
            conn.dismissUnlocked();
            go('/profile');
          }}
        />
      )}
    </div>
    </Navigate.Provider>
  );
}

const path = location.pathname.replace(/\/$/, '');
// Pages left open across a deploy reload onto the new build (src/build.tsx).
watchBuild();
render(
  <>
    {/* The new-version bar, over any page. */}
    <UpdateBar />
    {
  // Production builds leave out the card gallery and game previews.
  import.meta.env.DEV && path === '/cards' ? (
    <CardGallery />
  ) : import.meta.env.DEV && path === '/holdem' ? (
    <HoldemPreview />
  ) : import.meta.env.DEV && path === '/roulette-preview' ? (
    <RoulettePreview />
  ) : import.meta.env.DEV && path === '/craps-preview' ? (
    <CrapsPreview />
  ) : import.meta.env.DEV && path === '/shoveltoss-preview' ? (
    <ShoveltossPreview />
  ) : import.meta.env.DEV && path === '/slots-preview' ? (
    <SlotsPreview />
  ) : import.meta.env.DEV && path === '/baccarat-preview' ? (
    <BaccaratPreview />
  ) : import.meta.env.DEV && path === '/shoveltoss-art' ? (
    <ShoveltossArt />
  ) : (
    <App />
  )}
    {/* A first visit picks a username (or logs in) on any page but the development tools. */}
    {!/^\/(cards|holdem|roulette-preview|craps-preview|shoveltoss-preview|slots-preview|baccarat-preview|shoveltoss-art)$/.test(path) && <FirstVisit />}
  </>,
  document.getElementById('app')!,
);
