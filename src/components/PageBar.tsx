import { ArrowLeft, House, MessageCircle, Play, UserRound } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { ChatShortcut } from './Emoji.tsx';
import type { Profile } from '../../shared/types.ts';
import { money } from '../format.ts';
import { lastTable, playerToken } from '../net.ts';
import { BANKROLL_CHANGED } from './Weekly.tsx';
import { navClick, useNavigate } from '../nav.ts';

/** Your bankroll, for the pages away from a table: null until it's known, or if you've never sat down. */
export function useBankroll(): number | null {
  const [bankroll, setBankroll] = useState<number | null>(null);
  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/profile', {
          headers: { 'x-player-token': playerToken() },
        });
        const p = (await res.json()) as Profile | null;
        // Everything you have: chips left on a table you've just left count too.
        setBankroll(p ? p.total : null);
      } catch {
        /* no bankroll shown */
      }
    };
    void load();
    // Fetched again when the weekly game's winnings land in it.
    window.addEventListener(BANKROLL_CHANGED, load);
    return () => window.removeEventListener(BANKROLL_CHANGED, load);
  }, []);
  return bankroll;
}

/** Back to the table you were last at, or, if none, into the casino. */
export function BackToTable() {
  const go = useNavigate();
  const table = lastTable();
  const href = table ? `/t/${table}` : '/';
  const label = table ? `Back to table ${table}` : 'Play';
  return (
    <a class="btn ghost small page-bar-btn" href={href} onClick={navClick(href, go)} aria-label={label} title={label}>
      {table ? <ArrowLeft size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
      <span class="page-bar-label">{label}</span>
    </a>
  );
}

/** How far down the page is: past its very top (`moved`), and past its big header (`past`). */
function useScrolled(header: number) {
  const [at, setAt] = useState(() => (typeof window === 'undefined' ? 0 : window.scrollY));
  useEffect(() => {
    const on = () => setAt(window.scrollY);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return { moved: at > 4, past: at > header };
}

/**
 * The bar across the top of every page away from a table. It stays put while the page scrolls
 * under it: the way home on the left, your bankroll and your profile on the right. Once the page's
 * own big header has scrolled away, the page's name (`title`) shows in the bar instead.
 */
export function PageBar({
  home,
  title,
  go,
  profile = true,
  extra,
  narrow = false,
}: {
  /** The way home: a Home button (a game's room), the wordmark (the leaderboard and profiles), or nothing (the home page itself). */
  home: 'button' | 'wordmark' | null;
  /** The page's name, for once its header has scrolled away. */
  title?: string;
  /** In-app navigation, where the page has it; a plain link otherwise. */
  go?: (path: string) => void;
  /** A Profile button: all but your own profile page. */
  profile?: boolean;
  /** Anything else on the right, before Profile (the way back to your table). */
  extra?: ComponentChildren;
  /** The narrow pages' width (the leaderboard and profiles), rather than the casino floor's. */
  narrow?: boolean;
}) {
  const nav = useNavigate();
  const navigate = go ?? nav;
  const bankroll = useBankroll();
  const chat = useContext(ChatShortcut);
  const { moved, past } = useScrolled(narrow ? 60 : 200);
  return (
    <div class={`page-bar${moved ? ' moved' : ''}${narrow ? ' narrow' : ''}`}>
      <div class="page-bar-in">
        {home === 'button' && (
          <a class="btn ghost small page-bar-btn" href="/" onClick={navClick('/', navigate)} aria-label="Home" title="Home">
            <House size={15} aria-hidden="true" />
            <span class="page-bar-label">Home</span>
          </a>
        )}
        {home === 'wordmark' && (
          <a class="wordmark small page-bar-mark" href="/" onClick={navClick('/', navigate)}>
            buddies<span class="page-bar-tld">.casino</span>
          </a>
        )}
        {title && (
          <span class={`page-bar-title${past ? ' on' : ''}`} aria-hidden={!past}>
            {title}
          </span>
        )}
        <span class="page-bar-gap" />
        {bankroll !== null && (
          <span class="page-bar-bank">
            <span class="page-bar-bank-label">Bankroll</span>
            <span class="page-bar-bank-amount">{money(bankroll)}</span>
          </span>
        )}
        {extra}
        {chat && (
          <button
            type="button"
            class="btn ghost small page-bar-btn page-chat-btn"
            onClick={chat.open}
            aria-label={chat.unread ? 'Global chat, unread messages' : 'Global chat'}
            aria-haspopup="dialog"
            title="Global chat"
          >
            <MessageCircle size={18} aria-hidden="true" />
            <span class="page-bar-label">Chat</span>
            {chat.unread && <span class="chat-dot" />}
          </button>
        )}
        {profile && (
          <a class="btn ghost small page-bar-btn" href="/profile" onClick={navClick('/profile', navigate)} aria-label="Profile" title="Profile">
            <UserRound size={15} aria-hidden="true" />
            <span class="page-bar-label">Profile</span>
          </a>
        )}
      </div>
    </div>
  );
}
