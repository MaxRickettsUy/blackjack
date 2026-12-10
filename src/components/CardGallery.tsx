import { useState } from 'preact/hooks';
import type { PublicCard, Rank, Suit } from '../../shared/types.ts';
import { THEME_CODES, themeBack } from '../../shared/themes.ts';
import { PlayingCard, SUIT_NAMES } from './Card.tsx';

/**
 * /cards: every card face and the back, drawn by the real PlayingCard component and styles at the
 * sizes the game uses, on the felt, for checking the designs side by side. Development only
 * (`pnpm dev`): production builds leave it out, so /cards there is just the landing page.
 */

const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const SIZES: { px: number; where: string }[] = [
  { px: 140, where: 'Close-up (not used in the game)' },
  { px: 84, where: 'Desktop table: every hand and the dealer' },
  { px: 76, where: 'Phone: your hand' },
  { px: 62, where: 'Phone: your hands after one split' },
  { px: 60, where: "Phone: the dealer's hand" },
  { px: 46, where: 'Phone: three or more split hands' },
  { px: 30, where: "Phone: other players' rows" },
];

function Slot({ card, cw, label }: { card: PublicCard; cw: number; label: string }) {
  return (
    <figure class="cg-slot">
      <div class="cg-card" style={{ '--cw': `${cw}px`, width: `${cw}px`, height: `${cw * 1.405}px` }}>
        <PlayingCard card={card} style={{ left: 0, top: 0 }} />
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export function CardGallery() {
  const [cw, setCw] = useState(84);
  document.title = 'Cards · buddies.casino';
  return (
    <main class="cg-page">
      <header class="cg-head">
        <h1 class="cg-title">Card gallery</h1>
        <div class="cg-sizes" role="radiogroup" aria-label="Card size">
          {SIZES.map((s) => (
            <button key={s.px} type="button" role="radio" aria-checked={cw === s.px} class={`cg-size${cw === s.px ? ' on' : ''}`} onClick={() => setCw(s.px)}>
              {s.px}px
            </button>
          ))}
        </div>
        <p class="cg-where">{SIZES.find((s) => s.px === cw)?.where}</p>
      </header>

      {SUITS.map((suit) => (
        <section key={suit} class="cg-row" aria-label={SUIT_NAMES[suit]}>
          <h2 class="cg-suit">{SUIT_NAMES[suit]}</h2>
          <div class="cg-cards">
            {RANKS.map((rank) => (
              <Slot key={rank} card={{ id: `${rank}${suit}`, rank, suit }} cw={cw} label={rank} />
            ))}
          </div>
        </section>
      ))}

      <section class="cg-row" aria-label="Face down">
        <h2 class="cg-suit">Face down</h2>
        <div class="cg-cards">
          <Slot card={{ id: 'back', hidden: true }} cw={cw} label="Default" />
          {/* Each themed table's own back. */}
          {THEME_CODES.map((code) => ({ key: code, src: themeBack(code), label: code })).map(
            (b) => (
              <div key={b.key} class="themed" style={{ '--back-img': `url(${b.src})` }}>
                <Slot card={{ id: `back-${b.key}`, hidden: true }} cw={cw} label={b.label} />
              </div>
            ),
          )}
        </div>
      </section>
    </main>
  );
}
