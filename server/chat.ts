import { CHAT_HISTORY, CHAT_MAX_LENGTH, type ChatMessage } from '../shared/types.ts';
import { isOffensiveName } from './names.ts';
import { GameError, newId } from './table.ts';
import { publicId, type Wallet } from './wallets.ts';

/** One conversation for every game. Only public profile details travel with a message. */
export class GlobalChat {
  private readonly messages: ChatMessage[] = [];

  get history() {
    const since = Date.now() - 30 * 60_000;
    return this.messages.filter((m) => m.at >= since);
  }

  post(wallet: Wallet, raw: unknown): ChatMessage {
    if (!wallet.username) throw new GameError('Pick a username first.');
    if (typeof raw !== 'string' || raw.length > CHAT_MAX_LENGTH)
      throw new GameError(`Keep messages to ${CHAT_MAX_LENGTH} characters.`);
    // One line of plain text. Strip directional overrides and keep emoji sequences intact.
    const text = raw.replace(/[\u202a-\u202e\u2066-\u2069\u200b]/g, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();
    if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(text)) throw new GameError('Write a message first.');
    if (isOffensiveName(text)) throw new GameError('Please rephrase that message.');
    const message = { id: newId(), publicId: publicId(wallet.token), name: wallet.username, emoji: wallet.emoji ?? null, text, at: Date.now() };
    this.messages.push(message);
    if (this.messages.length > CHAT_HISTORY) this.messages.shift();
    return message;
  }
}
