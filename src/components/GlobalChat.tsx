import { ArrowDown, MessageCircle, Send, X } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CHAT_MAX_LENGTH } from '../../shared/types.ts';
import type { Connection } from '../net.ts';
import { ChatShortcut, NameIcon } from './Emoji.tsx';

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

type ChatConnection = Pick<Connection, 'status' | 'publicId' | 'messages' | 'unread' | 'markChatRead' | 'sendChat'>;

export function useChatViewport(sheet: { current: HTMLElement | null }, open: boolean) {
  // On phones the keyboard can cover a fixed bottom sheet without changing 100dvh.
  useEffect(() => {
    const viewport = window.visualViewport;
    const el = sheet.current;
    if (!open || !viewport || !el) return;
    const fit = () => {
      el.style.setProperty('--chat-height', `${viewport.height}px`);
      el.style.setProperty('--chat-bottom', `${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      el.style.removeProperty('--chat-height');
      el.style.removeProperty('--chat-bottom');
    };
  }, [open]);
}

/** The page bar opens the same chat as the table sidebar. Closing it keeps the draft. */
export function PageChat({ conn, children }: { conn: ChatConnection; children: ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useChatViewport(dialog, open);
  const show = () => {
    dialog.current?.showModal();
    setOpen(true);
  };
  const close = () => dialog.current?.close();

  return (
    <ChatShortcut.Provider value={{ open: show, unread: conn.unread }}>
      {children}
      <dialog
        ref={dialog}
        class="page-chat"
        aria-label="Global chat"
        onClose={() => setOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      >
        <div class="menu-chat">
          <GlobalChat conn={conn} onClose={close} />
        </div>
      </dialog>
    </ChatShortcut.Provider>
  );
}

export function GlobalChat({ conn, onClose }: { conn: ChatConnection; onClose?: () => void }) {
  const { messages, publicId, unread } = conn;
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [visible, setVisible] = useState(false);
  const [following, setFollowing] = useState(true);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const unavailable = conn.status !== 'open' ? 'Reconnecting…' : null;

  // A phone can have Chat selected while the whole sheet is offscreen.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setFollowing(true);
    });
    observer.observe(log.current!);
    return () => observer.disconnect();
  }, []);

  // Keep the latest message above the composer as the phone keyboard or an error appears.
  useLayoutEffect(() => {
    if (!visible || !following) return;
    const el = log.current!;
    const resize = new ResizeObserver(() => { el.scrollTop = el.scrollHeight; });
    resize.observe(el);
    return () => resize.disconnect();
  }, [visible, following]);

  useLayoutEffect(() => {
    if (!visible || !following) return;
    const el = log.current!;
    el.scrollTop = el.scrollHeight;
    if (unread) conn.markChatRead();
  }, [visible, following, messages, unread]);

  // Card animations and clock updates can redraw the table many times between messages.
  const rows = useMemo(() => messages.map((m) => (
    <div key={m.id} class={`chat-message${m.publicId === publicId ? ' mine' : ''}`}>
      <div class="chat-by">
        <strong><NameIcon emoji={m.emoji} /><bdi>{m.name}</bdi>{m.publicId === publicId && ' (you)'}</strong>
        <time dateTime={new Date(m.at).toISOString()}>{time.format(m.at)}</time>
      </div>
      <div dir="auto">{m.text}</div>
    </div>
  )), [messages, publicId]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (unavailable || sending || !draft.trim()) return;
    input.current?.focus();
    setSending(true);
    const problem = await conn.sendChat(draft.trim());
    setSending(false);
    setError(problem);
    if (!problem) {
      setDraft('');
      setFollowing(true);
    }
  };

  return (
    <>
      <div class="chat-head">
        <h2 class="panel-title">Global chat</h2>
        <span>Visible to everyone</span>
        {onClose && (
          <button type="button" class="btn ghost small" onClick={onClose} aria-label="Close chat">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      <div class="chat-log" role="log" aria-label="Global chat" ref={log} onScroll={(e) => {
        const el = e.currentTarget;
        if (visible && el.clientHeight) setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
      }}>
        {!messages.length && (
          <div class="chat-empty">
            <MessageCircle size={28} aria-hidden="true" />
            <strong>Say hello to everyone</strong>
            <span>Everyone in the lobby and at every table can read and reply here.</span>
          </div>
        )}
        {rows}
      </div>
      {!following && (
        <button type="button" class="btn ghost small chat-latest" onClick={() => setFollowing(true)}>
          <ArrowDown size={14} aria-hidden="true" /> {unread ? 'New messages' : 'Latest'}
        </button>
      )}
      <form class="chat-compose" onSubmit={submit}>
        {error && <div role="alert">{error}</div>}
        <label class="field inline">
          <input
            ref={input}
            aria-label="Message everyone"
            placeholder={unavailable ?? 'Message everyone…'}
            value={draft}
            onInput={(e) => { setDraft(e.currentTarget.value); setError(null); }}
            maxLength={CHAT_MAX_LENGTH}
            readOnly={sending}
            autoComplete="off"
            enterKeyHint="send"
          />
        </label>
        <button type="submit" class="btn primary" disabled={!!unavailable || !draft.trim() || sending} aria-label="Send message">
          <Send size={18} aria-hidden="true" />
        </button>
        {draft.length >= CHAT_MAX_LENGTH - 30 && <small>{draft.length} / {CHAT_MAX_LENGTH}</small>}
      </form>
    </>
  );
}
