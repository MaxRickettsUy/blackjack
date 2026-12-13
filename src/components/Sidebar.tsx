import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ClientMessage, GameKind, Leaderboard, LeaderRow, TableView } from '../../shared/types.ts';
import { money } from '../format.ts';
import { BUYBACK_NAMES, type BuybackGame } from '../../shared/buyback.ts';
import { useShowTotals } from '../settings.ts';
import { THEMES, isThemeCode } from '../../shared/themes.ts';
import { useMuted } from '../sound.ts';
import { NameIcon } from './Emoji.tsx';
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

function LeaderLine({ row }: { row: LeaderRow }) {
  return (
    <li class={`leader-row${row.you ? ' mine' : ''}`}>
      <span class="pr-rank">{row.rank}</span>
      <span class="pr-name">
        <NameIcon emoji={row.emoji} />
        {row.name}
        {row.you && <span class="plate-you"> (you)</span>}
      </span>
      <span class={`pr-profit ${row.profit > 0 ? 'up' : row.profit < 0 ? 'down' : ''}`}>{money(row.profit, { sign: true })}</span>
    </li>
  );
}

/**
 * Everyone's all-time standings, by profit. Asked for when the panel shows (always on desktop,
 * when the sheet opens on a phone) and every half minute while it stays up.
 */
/** The standings for the game at this table, with a link to the full leaderboard. */
function LeaderboardPanel({ board, send, visible, game }: { board: Leaderboard | null; send: (m: ClientMessage) => void; visible: boolean; game: GameKind }) {
  useEffect(() => {
    if (!visible) return;
    send({ t: 'leaderboard', game });
    const t = setInterval(() => send({ t: 'leaderboard', game }), 30_000);
    return () => clearInterval(t);
  }, [visible, game]);
  // An answer for another view (from before switching tables) isn't shown here.
  if (board && board.game !== game) board = null;
  const youBelow = board?.you && !board.top.some((r) => r.you);
  // Roulette is counted in spins; the cards in hands.
  const [one, many] = game === 'roulette' ? ['spin', 'spins'] : ['hand', 'hands'];
  return (
    <section class="panel">
      <h2 class="panel-title">{{ blackjack: 'Blackjack', holdem: "Hold'em", roulette: 'Roulette', craps: 'Craps' }[game]} leaderboard</h2>
      {!board ? (
        <p class="panel-empty">Loading…</p>
      ) : board.top.length === 0 ? (
        <p class="panel-empty">Nobody's ranked yet. Play {board.minHands} {many} to get on the board.</p>
      ) : (
        <ol class="leaders">
          {board.top.map((r) => (
            <LeaderLine key={r.rank} row={r} />
          ))}
          {youBelow && (
            <>
              <li class="leader-gap" aria-hidden="true">
                ⋯
              </li>
              <LeaderLine row={board.you!} />
            </>
          )}
        </ol>
      )}
      {board && !board.you && (
        <p class="panel-empty">
          Play {board.minHands - board.yourHands} more {board.minHands - board.yourHands === 1 ? one : many} to be ranked.
        </p>
      )}
      <a class="panel-link" href={`/leaderboard?game=${game}`}>
        Full leaderboard →
      </a>
    </section>
  );
}

/** The menu's Settings tab: per-device preferences. */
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
 * The table menu, for any game: its Table tab has the invite, the lobby listing, the leaderboard
 * and the log, with the game's own sections in two slots: `gameTop` under the invite (a blackjack
 * table stack) and `gameBottom` above the leaderboard (blackjack's bankrolls).
 */
export function Sidebar({
  table,
  me,
  open,
  onClose,
  leaderboard,
  send,
  gameTop,
  gameBottom,
}: {
  table: TableView;
  me: string | null;
  open: boolean;
  onClose: () => void;
  leaderboard: Leaderboard | null;
  send: (m: ClientMessage) => void;
  gameTop?: ComponentChildren;
  gameBottom?: ComponentChildren;
}) {
  // On a phone the sidebar is a sheet that's only visible while open; on desktop it always is.
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 961px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 961px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<'lobby' | 'settings' | 'profile'>('lobby');
  const sheet = useRef<HTMLElement>(null);
  useDragToClose(sheet, open, onClose);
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

  return (
    <aside class={`sidebar${open ? ' open' : ''}`} aria-label="Table details" ref={sheet}>
      <div class="sheet-head">
        <span class="sheet-grip" aria-hidden="true" />
        <button class="btn ghost small sheet-close" onClick={onClose}>
          Close
        </button>
      </div>

      <div class="menu-tabs" role="tablist" aria-label="Menu">
        <button type="button" role="tab" class={`menu-tab${tab === 'lobby' ? ' on' : ''}`} aria-selected={tab === 'lobby'} onClick={() => setTab('lobby')}>
          Table
        </button>
        <button
          type="button"
          role="tab"
          class={`menu-tab${tab === 'settings' ? ' on' : ''}`}
          aria-selected={tab === 'settings'}
          onClick={() => setTab('settings')}
        >
          Settings
        </button>
        <button
          type="button"
          role="tab"
          class={`menu-tab${tab === 'profile' ? ' on' : ''}`}
          aria-selected={tab === 'profile'}
          onClick={() => setTab('profile')}
        >
          Profile
        </button>
      </div>

      {tab === 'profile' ? (
        <ProfileTab />
      ) : tab === 'settings' ? (
        <SettingsTab send={send} />
      ) : (
        <>
      <div class="invite">
        <div>
          {/* A secret table goes by its name; a table wearing a chosen look is just a table. */}
          <span class="invite-label">{table.secret && table.theme && isThemeCode(table.theme) ? THEMES[table.theme].name : 'Table code'}</span>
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

      {gameBottom}

      <LeaderboardPanel board={leaderboard} send={send} visible={(open || wide) && tab === 'lobby'} game={table.game} />

      <section class="panel log-panel">
        <h2 class="panel-title">At the table</h2>
        <ol class="log" aria-live="polite">
          {[...table.log].reverse().map((e) => (
            <li key={e.id} class={`log-${e.tone}`}>
              {e.text}
            </li>
          ))}
          {table.log.length === 0 && <li class="log-info">Nothing yet. Place a bet to start the first round.</li>}
        </ol>
      </section>
        </>
      )}
    </aside>
  );
}
