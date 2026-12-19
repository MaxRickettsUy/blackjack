/**
 * Emoji people can pick to show beside their name. A fixed list, checked on the server, so a
 * name tag can never carry arbitrary text. The robot is kept for NPCs.
 */
export const ICONS = [
  '😎', '🦊', '🐻', '🐼', '🐸', '🐵', '🦁', '🐯', '🐙', '🦄', '🐶', '🐱',
  '👻', '👽', '🤠', '🥷', '🧙', '🧛', '🍀', '🔥', '⭐', '🌙', '🍕', '🌵',
  '🎲', '💎', '👑', '🎩', '🚀', '🦖', '🐢', '🦉',
] as const;

/** Reactions anyone seated can send; they float up from the sender's seat for the whole table. */
export const REACTIONS = ['👍', '👏', '😂', '😍', '😮', '😬', '😭', '😡', '🔥', '🎉', '🤑', '😤', '💀', '🫣', '👋'] as const;

export const isIcon = (e: unknown): e is string => typeof e === 'string' && (ICONS as readonly string[]).includes(e);
/**
 * Quick chat: a few words anyone seated can send, floating up from their seat as reactions do. A
 * fixed list, checked on the server. Typed messages stay in global chat.
 */
export const QUICK_CHAT = ['wow', "let's go!", 'cmon!', '&@#!', 'omg', 'insane', 'okay', 'rigged', 'bang!'] as const;

export const isQuickChat = (e: unknown): e is string => typeof e === 'string' && (QUICK_CHAT as readonly string[]).includes(e);
/** A reaction or a quick-chat line: either may be sent as a reaction. */
export const isReaction = (e: unknown): e is string => isQuickChat(e) || (typeof e === 'string' && (REACTIONS as readonly string[]).includes(e));
