import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { QUICK_CHAT, REACTIONS } from '../../shared/emoji.ts';
import type { Suit } from '../../shared/types.ts';
import type { Reaction } from '../net.ts';
import { SuitIcon } from './Card.tsx';
import { Countdown } from './Countdown.tsx';
import { ChatButton, IconPicker, NameIcon, ReactButton, Reactions } from './Emoji.tsx';

/** The small shared pieces: the countdown, suit icons, and everything to do with emoji and quick chat. */
const meta: Meta = { title: 'Shared/Small pieces' };
export default meta;

/** Seconds left until a deadline, as a number or as the draining bar along a dock or seat. */
export const Timer: StoryObj<{ seconds: number; bar: boolean }> = {
  args: { seconds: 20, bar: false },
  render: ({ seconds, bar }) => {
    // A fresh deadline whenever the controls change.
    const deadline = Date.now() + seconds * 1000;
    return (
      <div style={{ position: 'relative', width: bar ? '360px' : 'auto', height: bar ? '12px' : 'auto', fontSize: '28px' }}>
        <Countdown key={`${seconds}${bar}`} deadline={deadline} skew={0} bar={bar} />
      </div>
    );
  },
};

export const Suits: StoryObj<{ size: number }> = {
  args: { size: 40 },
  render: ({ size }) => (
    <div style={{ display: 'flex', gap: '16px' }}>
      {(['S', 'H', 'D', 'C'] as Suit[]).map((s) => (
        <SuitIcon key={s} suit={s} style={{ width: `${size}px`, height: `${size}px`, fill: s === 'H' || s === 'D' ? '#c8102e' : '#f2ead8' }} />
      ))}
    </div>
  ),
};

/** The icon beside a name (or nothing, without one). */
export const NameWithIcon: StoryObj<{ emoji: string }> = {
  args: { emoji: '🦊' },
  render: ({ emoji }) => (
    <span style={{ fontSize: '18px' }}>
      <NameIcon emoji={emoji || null} />
      Max
    </span>
  ),
};

/** Choosing your icon: on the lobby's name field and the profile. */
export const ChooseAnIcon: StoryObj<{ up: boolean }> = {
  args: { up: false },
  render: ({ up }) => {
    const [icon, setIcon] = useState<string | null>('🦊');
    return (
      <div style={{ padding: up ? '320px 0 0' : '0 0 320px' }}>
        <IconPicker value={icon} onChange={setIcon} up={up} />
      </div>
    );
  },
};

/** Reactions and quick chat: the two buttons, and what rises from a seat when someone sends one. */
export const ReactAndChat: StoryObj = {
  render: () => {
    const [list, setList] = useState<Reaction[]>([]);
    const send = (emoji: string) => setList((l) => [...l.slice(-6), { id: Date.now(), playerId: 'me', emoji }]);
    return (
      <div style={{ position: 'relative', width: '520px', height: '340px', border: '1px dashed rgb(255 255 255 / 0.15)', borderRadius: '14px' }}>
        <div style={{ position: 'absolute', left: '50%', bottom: '60px' }}>
          <Reactions list={list} playerId="me" label="Max" />
        </div>
        <ChatButton onSay={send} />
        <ReactButton onReact={send} />
      </div>
    );
  },
};

/** Every reaction and quick-chat line, rising at once. */
export const EveryReaction: StoryObj = {
  render: () => (
    <div style={{ display: 'flex', gap: '60px', paddingTop: '120px' }}>
      {[...REACTIONS.slice(0, 4), QUICK_CHAT[1]].map((e, i) => (
        <div key={e} style={{ position: 'relative', width: '10px' }}>
          <Reactions list={[{ id: i, playerId: 'me', emoji: e }]} playerId="me" />
        </div>
      ))}
    </div>
  ),
};
