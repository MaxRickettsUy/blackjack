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
export const REACTIONS = ['👍', '👏', '😂', '😮', '😬', '😭', '🔥', '🎉'] as const;

export const isIcon = (e: unknown): e is string => typeof e === 'string' && (ICONS as readonly string[]).includes(e);
export const isReaction = (e: unknown): e is string => typeof e === 'string' && (REACTIONS as readonly string[]).includes(e);
