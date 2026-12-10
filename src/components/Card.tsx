import { useLayoutEffect, useRef } from 'preact/hooks';
import type { PublicCard, Rank, Suit } from '../../shared/types.ts';

// Suits are drawn, not typed, so they look the same on every device and never turn into emoji.
const SUIT_PATHS: Record<Suit, string> = {
  H: 'M12 21.4C5.2 15.6 1.2 12 1.2 7.6 1.2 4.5 3.6 2.2 6.6 2.2c2 0 3.9 1 5.4 3 1.5-2 3.4-3 5.4-3 3 0 5.4 2.3 5.4 5.4 0 4.4-4 8-10.8 13.8z',
  D: 'M12 1.2c2.3 3.9 5.4 7.4 8.6 10.8-3.2 3.4-6.3 6.9-8.6 10.8-2.3-3.9-5.4-7.4-8.6-10.8C6.6 8.6 9.7 5.1 12 1.2z',
  S: 'M12 1.2C9.2 5.6 2 9.4 2 14.3c0 2.8 2.2 4.9 4.9 4.9 1.8 0 3.2-.8 4.2-2-.3 2.5-1.4 4.4-3.1 6.1h8c-1.7-1.7-2.8-3.6-3.1-6.1 1 1.2 2.4 2 4.2 2 2.7 0 4.9-2.1 4.9-4.9C22 9.4 14.8 5.6 12 1.2z',
  C: 'M12 2c2.6 0 4.6 2.1 4.6 4.6 0 1.4-.6 2.6-1.5 3.5.6-.3 1.3-.4 2-.4 2.6 0 4.6 2.1 4.6 4.6s-2 4.6-4.6 4.6c-1.8 0-3.3-1-4.1-2.4.2 2.6 1.3 4.6 3 6.5H8c1.7-1.9 2.8-3.9 3-6.5-.8 1.4-2.3 2.4-4.1 2.4-2.6 0-4.6-2.1-4.6-4.6s2-4.6 4.6-4.6c.7 0 1.4.1 2 .4-.9-.9-1.5-2.1-1.5-3.5C7.4 4.1 9.4 2 12 2z',
};

export const SUIT_NAMES: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const RANK_NAMES: Partial<Record<Rank, string>> = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };

export function SuitIcon({ suit, class: cls, style }: { suit: Suit; class?: string; style?: Record<string, string> }) {
  return (
    <svg class={cls} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SUIT_PATHS[suit]} />
    </svg>
  );
}

// Pip positions as [x%, y%]; pips below the middle are drawn upside down, as on a real deck.
const L = 31, M = 50, R = 69;
const PIPS: Record<string, [number, number][]> = {
  '2': [[M, 20], [M, 80]],
  '3': [[M, 20], [M, 50], [M, 80]],
  '4': [[L, 20], [R, 20], [L, 80], [R, 80]],
  '5': [[L, 20], [R, 20], [M, 50], [L, 80], [R, 80]],
  '6': [[L, 20], [R, 20], [L, 50], [R, 50], [L, 80], [R, 80]],
  '7': [[L, 20], [R, 20], [M, 35], [L, 50], [R, 50], [L, 80], [R, 80]],
  '8': [[L, 20], [R, 20], [M, 35], [L, 50], [R, 50], [M, 65], [L, 80], [R, 80]],
  '9': [[L, 20], [R, 20], [L, 40], [R, 40], [M, 50], [L, 60], [R, 60], [L, 80], [R, 80]],
  '10': [[L, 20], [R, 20], [M, 30], [L, 40], [R, 40], [L, 60], [R, 60], [M, 70], [L, 80], [R, 80]],
};

let animateFrom = 0;
/** Cards on screen when the table first renders appear in place instead of flying in. */
export function settleCardsNow() {
  animateFrom = performance.now() + 400;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Face({ rank, suit }: { rank: Rank; suit: Suit }) {
  const isFace = rank === 'J' || rank === 'Q' || rank === 'K';
  return (
    <div class={`card-face s-${suit.toLowerCase()}`}>
      <div class="idx idx-top">
        <span class={`idx-rank idx-${rank.toLowerCase()}`}>{rank}</span>
        <SuitIcon suit={suit} class="idx-suit" />
      </div>
      <div class="idx idx-bottom">
        <span class={`idx-rank idx-${rank.toLowerCase()}`}>{rank}</span>
        <SuitIcon suit={suit} class="idx-suit" />
      </div>
      {rank === 'A' ? (
        <div class="ace">
          <SuitIcon suit={suit} />
        </div>
      ) : isFace ? (
        <div class="court">
          <SuitIcon suit={suit} class="court-suit" />
          <span class={`court-rank court-${rank.toLowerCase()}`}>{rank}</span>
          <SuitIcon suit={suit} class="court-suit flip" />
        </div>
      ) : (
        <div class="pips">
          {PIPS[rank].map(([x, y], i) => (
            <SuitIcon key={i} suit={suit} class={y > 50 ? 'pip flip' : 'pip'} style={{ left: `${x}%`, top: `${y}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A card on the table. `delay` holds its flight from the deck for that many ms, so a deal goes out
 * one card at a time; until it leaves, the card isn't shown.
 */
export function PlayingCard({ card, style, delay = 0 }: { card: PublicCard; style?: Record<string, string | number>; delay?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const hidden = 'hidden' in card;
  const red = !hidden && (card.suit === 'H' || card.suit === 'D');

  // Fly in from the shoe the first time this card appears.
  useLayoutEffect(() => {
    const node = el.current;
    const shoe = document.getElementById('shoe-mouth');
    if (!node || !shoe || performance.now() < animateFrom || reducedMotion()) return;
    const a = node.getBoundingClientRect();
    const b = shoe.getBoundingClientRect();
    const scale = a.width / node.offsetWidth || 1;
    const dx = (b.left + b.width / 2 - (a.left + a.width / 2)) / scale;
    const dy = (b.top + b.height / 2 - (a.top + a.height / 2)) / scale;
    node.animate(
      [
        // A card waiting its turn stays hidden in the deck (fill: backwards) until it's dealt.
        { transform: `translate(${dx}px, ${dy}px) rotate(-28deg) scale(.8)`, opacity: delay ? 0 : 0.4 },
        { opacity: 1, offset: 0.25 },
        { transform: 'translate(0, 0) rotate(0) scale(1)', opacity: 1 },
      ],
      { duration: 460, delay, fill: 'backwards', easing: 'cubic-bezier(.17,.84,.32,1)' },
    );
  }, []);

  const label = hidden ? 'Face-down card' : `${RANK_NAMES[card.rank] ?? card.rank} of ${SUIT_NAMES[card.suit]}`;

  return (
    <div ref={el} class={`card${hidden ? ' is-hidden' : ''}${red ? ' red' : ''}`} style={style} role="img" aria-label={label}>
      <div class="card-inner">
        {hidden ? <div class="card-face blank" /> : <Face rank={card.rank} suit={card.suit} />}
        <div class="card-back" />
      </div>
    </div>
  );
}
