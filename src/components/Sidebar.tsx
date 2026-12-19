import { useEffect, useRef, useState } from 'preact/hooks';
import { MenuObjectives } from './Objectives.tsx';
import type { ComponentChildren } from 'preact';
import type { ClientMessage, GameKind, TableView } from '../../shared/types.ts';
import { BUYBACK_NAMES, type BuybackGame } from '../../shared/buyback.ts';
import { useShowTotals } from '../settings.ts';
import { LOOKS, isLookId } from '../../shared/looks.ts';
import { useMuted } from '../sound.ts';
import { GAMES, GameArt, LeaderboardArt } from './Lobby.tsx';
import { navClick, useNavigate } from '../nav.ts';
import { useChatViewport } from './GlobalChat.tsx';
import { ProfileTab } from './Profile.tsx';

/**
 * On a phone the sidebar is a bottom sheet: drag it down to close it. The drag starts from the
 * grip, or from anywhere once the sheet (and any list under your finger) is scrolled to the top.
 */
function useDragToClose(ref: { current: HTMLElement | null }, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el || !open) return;
    let startY = 0;
    let startT = 0;
    let dy = 0;
    let armed = false; // could become a drag
    let dragging = false;

    const atTop = (target: EventTarget | null) => {
      if (el.scrollTop > 0) return false;
      for (let n = target as HTMLElement | null; n && n !== el; n = n.parentElement) {
        if (n.scrollTop > 0) return false;
      }
      return true;
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || window.matchMedia('(min-width: 961px)').matches) return;
      const t = e.target as HTMLElement;
      armed = !!t.closest('.sheet-head') || atTop(t);
      dragging = false;
      startY = e.touches[0].clientY;
      startT = e.timeStamp;
      dy = 0;
    };

    const onMove = (e: TouchEvent) => {
      if (!armed) return;
      dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (dy < 0) {
          armed = false; // scrolling up through the content, not a drag
          return;
        }
        if (dy < 6) return;
        dragging = true;
        el.style.transition = 'none';
      }
      e.preventDefault();
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };

    const onEnd = (e: TouchEvent) => {
      if (!dragging) {
        armed = false;
        return;
      }
      const speed = dy / Math.max(1, e.timeStamp - startT); // px per ms
      const shut = dy > Math.min(140, el.offsetHeight * 0.3) || (dy > 30 && speed > 0.5);
      el.style.transition = '';
      el.style.transform = '';
      armed = dragging = false;
      if (shut) close.current();
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.style.transition = '';
      el.style.transform = '';
    };
  }, [open]);
}

/** The menu's Settings tab, under the table's own settings: this device's preferences. */
function SettingsTab({ send }: { send: (m: ClientMessage) => void }) {
  const [showTotals, setShowTotals] = useShowTotals();
  const [muted, toggleMute] = useMuted();
  return (
    <section class="panel">
      <h2 class="panel-title">Sound</h2>
      <label class="listed">
        <span>
          Card and chip sounds
          <span class="listed-note">{muted ? 'Off' : 'Dealing, chips and wins'}</span>
        </span>
        {/* Turning sound on plays a sample card. */}
        <input type="checkbox" role="switch" checked={!muted} onChange={toggleMute} />
      </label>

      <h2 class="panel-title settings-gap">Display</h2>
      <label class="listed">
        <span>
          Show hand totals
          <span class="listed-note">
            {showTotals
              ? "Every blackjack hand's total, and your poker hand's name. Click your cards to hide them"
              : 'Count your own; Blackjack, Bust, results and the showdown still show. Click your cards to show them'}
          </span>
        </span>
        <input type="checkbox" role="switch" checked={showTotals} onChange={(e) => setShowTotals(e.currentTarget.checked)} />
      </label>

      {/* Development only: open any buyback game to try it, whatever your bankroll. */}
      {import.meta.env.DEV && (
        <div class="dev-buybacks">
          <h2 class="panel-title settings-gap">Try a buyback</h2>
          <div class="profile-dev-actions">
            {(Object.keys(BUYBACK_NAMES) as BuybackGame[]).map((game) => (
              <button key={game} type="button" class="btn ghost small" onClick={() => send({ t: 'buyback', game })}>
                {BUYBACK_NAMES[game]}
              </button>
            ))}
          </div>
          <p class="listed-note">Development only. Winnings are added to your bankroll as usual.</p>
        </div>
      )}
    </section>
  );
}

/**
 * The menu's Games tab: today's objectives, then a door to each of the other games and the
 * leaderboard, as at the entrance.
 * A game's door leaves this table for that game's room. The leaderboard is a page of its own (a
 * plain link, as at the entrance), so going back returns you to your seat.
 */
function GamesTab({ here, onGo }: { here: GameKind; onGo: (path: string) => void }) {
  const go = useNavigate();
  const row = (path: string, art: ComponentChildren, name: string, line: string, leave = true) => (
    <a key={path} class="menu-game" href={path} onClick={navClick(path, leave ? onGo : go)}>
      {art}
      <span class="menu-game-text">
        <span class="menu-game-name">{name}</span>
        <span class="menu-game-line">{line}</span>
      </span>
    </a>
  );
  return (
    <nav class="menu-games" aria-label="Games">
      <MenuObjectives />
      {GAMES.filter((g) => g.game !== here).map((g) => row(g.path, <GameArt game={g.game} />, g.name, g.tagline))}
      {row(`/leaderboard?game=${here}`, <LeaderboardArt />, 'Leaderboard', "Who's up the most, overall and for each game", false)}
      <p class="listed-note">Going to another game takes you away from this table.</p>
    </nav>
  );
}

export type MenuTab = 'games' | 'chat' | 'settings' | 'profile';

/**
 * The table menu, for any game. Games leads to the other games; Settings has this table's invite,
 * the game's own settings (`gameTop`, such as blackjack's table stack) and the lobby listing, then
 * this device's preferences; Profile is yours.
 */
export function Sidebar({
  table,
  me,
  open,
  onClose,
  onGo,
  send,
  gameTop,
  tab,
  setTab,
  chat,
  unread,
}: {
  table: TableView;
  me: string | null;
  open: boolean;
  onClose: () => void;
  /** Leave the table for another game's room. */
  onGo: (path: string) => void;
  send: (m: ClientMessage) => void;
  gameTop?: ComponentChildren;
  tab: MenuTab;
  setTab: (tab: MenuTab) => void;
  chat: ComponentChildren;
  unread: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  useDragToClose(sheet, open, onClose);
  useChatViewport(sheet, open && tab === 'chat');
  const invite = `${location.origin}/t/${table.code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this link to invite friends', invite);
    }
  };

  const tabButton = (id: typeof tab, label: string) => (
    <button
      type="button"
      role="tab"
      class={`menu-tab${tab === id ? ' on' : ''}`}
      aria-selected={tab === id}
      aria-label={id === 'chat' && unread ? 'Chat, unread messages' : undefined}
      onClick={() => setTab(id)}
    >
      {label}
      {id === 'chat' && unread && <span class="chat-dot" />}
    </button>
  );

  return (
    <aside class={`sidebar${open ? ' open' : ''}`} aria-label="Table menu" ref={sheet}>
      <div class="sheet-head">
        <span class="sheet-grip" aria-hidden="true" />
        <button class="btn ghost small sheet-close" onClick={onClose}>
          Close
        </button>
      </div>

      <div class="menu-tabs" role="tablist" aria-label="Menu">
        {tabButton('games', 'Games')}
        {tabButton('chat', 'Chat')}
        {tabButton('settings', 'Settings')}
        {tabButton('profile', 'Profile')}
      </div>

      {/* Keep the draft when checking another tab. Chat scrolls above its own input. */}
      <div class="menu-chat" hidden={tab !== 'chat'}>{chat}</div>
      {tab !== 'chat' && <div class="menu-body">
        {tab === 'profile' ? (
          <ProfileTab />
        ) : tab === 'games' ? (
          <GamesTab here={table.game} onGo={onGo} />
        ) : (
          <>
            <div class="invite">
              <div>
                {/* A secret table goes by its name; a table wearing a chosen look is just a table. */}
                <span class="invite-label">{table.secret && isLookId(table.theme) ? LOOKS[table.theme].name : 'Table code'}</span>
                <span class="invite-code">{table.code}</span>
              </div>
              <button class="btn ghost small" onClick={copy}>
                {copied ? 'Link copied' : 'Copy invite link'}
              </button>
            </div>

            {gameTop}

            {/* Themed tables stay private, so they have no switch. */}
            {!table.secret && table.players.some((p) => p.id === me) && (
              <label class="listed">
                <span>
                  Listed in the lobby
                  <span class="listed-note">{table.public ? 'Anyone can find and join this table' : 'Only people with the code can join'}</span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={table.public}
                  onChange={(e) => send({ t: 'visibility', public: e.currentTarget.checked })}
                />
              </label>
            )}

            <SettingsTab send={send} />
          </>
        )}
      </div>}
    </aside>
  );
}
