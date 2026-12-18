import { ArrowRight, MessageCircle, SmilePlus } from 'lucide-preact';
import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { ICONS, QUICK_CHAT, REACTIONS, isQuickChat } from '../../shared/emoji.ts';
import type { Reaction } from '../net.ts';

/** Closes a popover on a tap outside it or on Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return ref;
}

/** The icon someone chose, shown before their name. */
export function NameIcon({ emoji }: { emoji: string | null }) {
  return emoji ? (
    <span class="name-icon" aria-hidden="true">
      {emoji}
    </span>
  ) : null;
}

/** A button showing your icon that opens a grid of choices. */
export function IconPicker({ value, onChange, up = false }: { value: string | null; onChange: (e: string | null) => void; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const choose = (e: string | null) => {
    onChange(e);
    setOpen(false);
  };
  return (
    <div class="icon-picker" ref={ref}>
      <button
        type="button"
        class={`icon-current${value ? '' : ' empty'}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={value ? `Your icon: ${value}. Change it` : 'Choose an icon to show beside your name'}
        title="Your icon"
      >
        {value ?? '＋'}
      </button>
      {open && (
        <div class={`emoji-pop${up ? ' up' : ''}`} role="listbox" aria-label="Choose your icon">
          {ICONS.map((e) => (
            <button key={e} type="button" class={`emoji-opt${e === value ? ' on' : ''}`} role="option" aria-selected={e === value} onClick={() => choose(e)}>
              {e}
            </button>
          ))}
          <button type="button" class="emoji-none" onClick={() => choose(null)}>
            No icon
          </button>
        </div>
      )}
    </div>
  );
}

/** The reaction button on the table: opens the reactions, which stay open for a quick few taps. */
export function ReactButton({ onReact }: { onReact: (e: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div class="react-fab" ref={ref}>
      {open && (
        <div class="react-pop" role="toolbar" aria-label="Send a reaction">
          {REACTIONS.map((e) => (
            <button key={e} type="button" class="react-opt" onClick={() => onReact(e)} aria-label={`React ${e}`}>
              {e}
            </button>
          ))}
        </div>
      )}
      <button type="button" class={`react-toggle${open ? ' on' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Reactions">
        <SmilePlus size={22} aria-hidden="true" />
      </button>
    </div>
  );
}

/** The same conversation opens in the table menu during play and in a dialog elsewhere. */
export const ChatShortcut = createContext<{ open: () => void; unread: boolean } | null>(null);

/**
 * The quick-chat button, opposite the reaction button: a few words to send the table, which rise
 * from your seat like a reaction. Stays open for a quick few taps, as the reactions do.
 */
export function ChatButton({ onSay }: { onSay: (line: string) => void }) {
  const chat = useContext(ChatShortcut);
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div class="react-fab chat-fab" ref={ref}>
      <button type="button" class={`react-toggle${open ? ' on' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={chat?.unread ? 'Quick chat, unread global messages' : 'Quick chat'}>
        <MessageCircle size={21} aria-hidden="true" />
        {chat?.unread && <span class="chat-dot" />}
      </button>
      {open && (
        <div class="react-pop chat-pop" role="toolbar" aria-label="Say something">
          {chat && (
            <button type="button" class="chat-opt chat-link" onClick={() => { setOpen(false); chat.open(); }}>
              Global chat <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
          {QUICK_CHAT.map((line) => (
            <button key={line} type="button" class="chat-opt" onClick={() => onSay(line)}>
              {line}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Reactions rising from one seat. Each drifts a little sideways, by its id, so a burst fans out. */
export function Reactions({ list, playerId, label }: { list: Reaction[]; playerId: string; label?: string }) {
  const mine = list.filter((r) => r.playerId === playerId);
  if (!mine.length) return null;
  return (
    <div class="reactions" aria-hidden="true">
      {mine.map((r) => (
        <span key={r.id} class="reaction" style={{ '--dx': `${((r.id * 37) % 41) - 20}px` }}>
          {/* Quick chat rises as words in a bubble; a reaction as the emoji itself. */}
          {isQuickChat(r.emoji) ? <span class="reaction-chat">{r.emoji}</span> : r.emoji}
          {label && <span class="reaction-name">{label}</span>}
        </span>
      ))}
    </div>
  );
}
