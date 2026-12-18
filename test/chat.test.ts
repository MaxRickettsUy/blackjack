import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GlobalChat } from '../server/chat.ts';
import { publicId, Wallets } from '../server/wallets.ts';
import { CHAT_HISTORY, CHAT_MAX_LENGTH } from '../shared/types.ts';

describe('global chat', () => {
  test('the same conversation follows an account between games and shows only public details', () => {
    const chat = new GlobalChat();
    const wallets = new Wallets(() => false);
    const ana = wallets.setUsername('private-token-ana', 'Ana');
    const ben = wallets.setUsername('private-token-ben', 'Ben');
    ana.emoji = '🍀';
    const first = chat.post(ana, '  Hi\n\t everyone! 👋  ');
    assert.deepEqual(first, {
      id: first.id, at: first.at, publicId: publicId(ana.token), name: 'Ana', emoji: '🍀', text: 'Hi everyone! 👋',
    });
    const second = chat.post(ben, 'Hello');
    wallets.setUsername(ana.token, 'Anna');
    const third = chat.post(ana, 'Good luck!');
    assert.equal(third.publicId, first.publicId);
    assert.equal(third.name, 'Anna');
    assert.equal(first.name, 'Ana');
    assert.deepEqual(chat.history, [first, second, third]);
  });

  test('refuses malformed, empty, oversized and offensive messages before adding them', () => {
    const chat = new GlobalChat();
    const wallets = new Wallets(() => false);
    const player = wallets.get('private-token');
    assert.throws(() => chat.post(player, 'Hello'), /username/);
    wallets.setUsername(player.token, 'Ben');
    for (const text of [null, {}, 42, '', '\n\t ', '\u200b\u200d', 'a'.repeat(CHAT_MAX_LENGTH + 1), 'kill yourself']) {
      assert.throws(() => chat.post(player, text));
    }
    assert.deepEqual(chat.history, []);
    assert.equal(chat.post(player, 'a'.repeat(CHAT_MAX_LENGTH)).text.length, CHAT_MAX_LENGTH);
    assert.equal(chat.post(player, '👩‍🚀 \u202ehello').text, '👩‍🚀 hello');
  });

  test('joining or reconnecting gets at most the last 50 messages from the past half hour', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const chat = new GlobalChat();
    const player = new Wallets(() => false).setUsername('private-token', 'Ana');
    for (let i = 0; i <= CHAT_HISTORY; i++) chat.post(player, String(i));
    assert.equal(chat.history.length, CHAT_HISTORY);
    assert.equal(chat.history[0].text, '1');
    t.mock.timers.tick(30 * 60_000 + 1);
    const fresh = chat.post(player, 'Back again!');
    assert.deepEqual(chat.history, [fresh]);
  });
});
