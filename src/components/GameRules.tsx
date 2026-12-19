import { X } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { BETS as BACCARAT_BETS, LIMITS as BACCARAT_LIMITS, paysLabel as baccaratPays } from '../../shared/baccarat.ts';
import { LIMITS as ROULETTE_LIMITS } from '../../shared/roulette.ts';
import { BETS as SHOVEL_BETS, LIMITS as SHOVEL_LIMITS, paysLabel as shovelPays } from '../../shared/shoveltoss.ts';
import { SIDE_BETS, SIDE_INFO, SIDE_LIMITS } from '../../shared/sidebets.ts';
import type { GameKind } from '../../shared/types.ts';
import { CrapsRules } from './craps/CrapsRules.tsx';
import { SlotsRules } from './slots/Machine.tsx';

/**
 * Shared shell for every game's in-table Rules dialog: backdrop, Escape key to close, sticky
 * header with circular close button, and scrollable body.
 */
function RulesModal({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div class="overlay cp-rules" role="dialog" aria-modal="true" aria-labelledby="game-rules-title" onClick={onClose}>
      <div class="cp-rules-card" onClick={(e) => e.stopPropagation()}>
        <header class="cp-rules-head">
          <h2 id="game-rules-title">{title}</h2>
          <button type="button" class="cp-rules-close" onClick={onClose} aria-label="Close" autoFocus>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div class="cp-rules-body">{children}</div>
      </div>
    </div>
  );
}

function BlackjackRules({ onClose }: { onClose: () => void }) {
  return (
    <RulesModal title="How to play blackjack" onClose={onClose}>
      <section>
        <h3>The idea</h3>
        <p>Beat the dealer’s hand without going over 21. Up to five players sit at the same table, each playing against the house from a six-deck shoe.</p>
        <p>Number cards count their face value, face cards count 10, and aces count 1 or 11 — whichever helps your hand most.</p>
      </section>

      <section>
        <h3>A hand</h3>
        <ul>
          <li>Put down your bet and any optional side bets, then press Deal me in.</li>
          <li>You get two cards face up; the dealer gets one up and one down.</li>
          <li>An ace and a 10-value card on your first two cards is a blackjack and pays <strong>3 to 2</strong> (unless the dealer also has blackjack, which is a push).</li>
          <li>The dealer draws to 16 and <strong>stands on all 17s</strong>, including soft 17.</li>
        </ul>
      </section>

      <section>
        <h3>Your moves</h3>
        <dl class="cp-rules-bets">
          <dt>Hit</dt>
          <dd>Take another card. Keep hitting until you stand or bust over 21.</dd>

          <dt>Stand</dt>
          <dd>Keep your hand as it is and pass the turn.</dd>

          <dt>Double</dt>
          <dd>Double your bet for exactly one more card, then stand. Allowed on any first two cards, including after a split.</dd>

          <dt>Split</dt>
          <dd>When your first two cards share the same rank, split them into two separate hands (up to four hands), placing a matching bet on the new hand.</dd>

          <dt>Surrender</dt>
          <dd>On your first two cards, fold the hand and take half your bet back.</dd>

          <dt>Insurance</dt>
          <dd>Offered when the dealer shows an ace. Costs half your bet and pays <strong>2 to 1</strong> if the dealer has blackjack.</dd>
        </dl>
      </section>

      <section>
        <h3>Side bets</h3>
        <p>Optional wagers (${SIDE_LIMITS.min} to ${SIDE_LIMITS.max}) settled independently from your main hand.</p>
        <dl class="cp-rules-bets">
          {SIDE_BETS.map((id) => {
            const info = SIDE_INFO[id];
            return (
              <div key={id} class="rules-dl-group">
                <dt>{info.name}</dt>
                <dd>
                  <p>{info.wins}.</p>
                  <table class="cp-rules-odds">
                    <thead>
                      <tr>
                        <th>Outcome</th>
                        <th>Pays</th>
                      </tr>
                    </thead>
                    <tbody>
                      {info.pays.map(([label, pays]) => (
                        <tr key={label}>
                          <td>{label}</td>
                          <td>{pays} to 1</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul>
          <li>A regular win pays 1 to 1; a tie pushes and returns your bet.</li>
          <li>Turn on basic strategy hints any time with the lightbulb button on your dock.</li>
          <li>You can cap how much of your bankroll sits on the table under Settings in the table menu.</li>
        </ul>
      </section>
    </RulesModal>
  );
}

function HoldemRules({ onClose }: { onClose: () => void }) {
  return (
    <RulesModal title="How to play Texas Hold'em" onClose={onClose}>
      <section>
        <h3>The idea</h3>
        <p>No-limit poker for up to six players. Make the best five-card hand using any combination of your two hole cards and the five community cards — or win the pot uncontested by making everyone else fold.</p>
      </section>

      <section>
        <h3>A hand</h3>
        <ul>
          <li><strong>Blinds:</strong> The two seats left of the dealer button post the small blind and big blind to start the pot. The button moves clockwise after every hand.</li>
          <li><strong>Pre-flop:</strong> Everyone gets two private hole cards, followed by the first round of betting.</li>
          <li><strong>Flop, Turn &amp; River:</strong> Three community cards are dealt on the flop, a fourth on the turn, and a fifth on the river, with a betting round after each.</li>
          <li><strong>Showdown:</strong> If two or more players remain after the river, the best five-card hand takes the pot. Tied hands split evenly.</li>
        </ul>
      </section>

      <section>
        <h3>Your moves</h3>
        <dl class="cp-rules-bets">
          <dt>Check / Call</dt>
          <dd>Pass when nobody has bet on this street, or match the current bet to stay in.</dd>

          <dt>Bet / Raise</dt>
          <dd>Put chips in the pot, or raise at least the size of the previous bet or raise.</dd>

          <dt>All-in</dt>
          <dd>Push your entire table stack. If other players have more chips, a side pot is created for the remaining action.</dd>

          <dt>Fold</dt>
          <dd>Give up your cards and any chips already in the pot.</dd>
        </dl>
      </section>

      <section>
        <h3>Hand rankings (highest to lowest)</h3>
        <ol class="rules-ordered">
          <li><strong>Royal flush:</strong> A, K, Q, J, 10 of the same suit.</li>
          <li><strong>Straight flush:</strong> Five cards in a row of the same suit.</li>
          <li><strong>Four of a kind:</strong> Four cards of the same rank.</li>
          <li><strong>Full house:</strong> Three of a kind plus a pair.</li>
          <li><strong>Flush:</strong> Any five cards of the same suit.</li>
          <li><strong>Straight:</strong> Five cards in sequence of mixed suits.</li>
          <li><strong>Three of a kind:</strong> Three cards of the same rank.</li>
          <li><strong>Two pair:</strong> Two different pairs.</li>
          <li><strong>One pair:</strong> Two cards of the same rank.</li>
          <li><strong>High card:</strong> Highest single card when no hand is made.</li>
        </ol>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul>
          <li>Sitting down buys in for up to 100 big blinds from your bankroll.</li>
          <li>You can top up your stack back to 100 big blinds or sit out hands under Settings in the table menu.</li>
          <li>If your turn clock runs out, the table checks if free or folds; two timeouts in a row sit you out.</li>
        </ul>
      </section>
    </RulesModal>
  );
}

function RouletteRules({ onClose }: { onClose: () => void }) {
  return (
    <RulesModal title="How to play roulette" onClose={onClose}>
      <section>
        <h3>The idea</h3>
        <p>A single-zero European wheel with 37 pockets (0 through 36). Everyone at the table shares one wheel and one layout, with each player’s chips drawn in their own colour.</p>
      </section>

      <section>
        <h3>Bets &amp; payouts</h3>
        <table class="cp-rules-odds">
          <thead>
            <tr>
              <th>Bet</th>
              <th>Covers</th>
              <th>Pays</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Straight up</td>
              <td>1 number (including 0)</td>
              <td>35 to 1</td>
            </tr>
            <tr>
              <td>Split</td>
              <td>2 adjacent numbers</td>
              <td>17 to 1</td>
            </tr>
            <tr>
              <td>Street / Trio</td>
              <td>3 numbers in a row</td>
              <td>11 to 1</td>
            </tr>
            <tr>
              <td>Corner / First four</td>
              <td>4 numbers meeting</td>
              <td>8 to 1</td>
            </tr>
            <tr>
              <td>Six line</td>
              <td>6 numbers (two rows)</td>
              <td>5 to 1</td>
            </tr>
            <tr>
              <td>Dozen / Column</td>
              <td>12 numbers</td>
              <td>2 to 1</td>
            </tr>
            <tr>
              <td>Red, Black, Odd, Even, 1–18, 19–36</td>
              <td>18 numbers</td>
              <td>1 to 1</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3>Placing chips</h3>
        <ul>
          <li>Pick a chip at the bottom, then tap any number, border, intersection, or outside box on the layout.</li>
          <li>Use the eraser to take chips off a spot, or Repeat / 2× / Clear to manage your whole layout quickly.</li>
          <li>Press Spin when you’re done betting. With multiple players, the wheel spins once everyone is ready or the countdown finishes.</li>
        </ul>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul>
          <li>Bets start at ${ROULETTE_LIMITS.minSpot}, up to ${ROULETTE_LIMITS.maxSpin.toLocaleString('en-US')} total per spin.</li>
          <li>If the ball lands on 0 (green), all outside bets lose while bets covering 0 win.</li>
          <li>Every spin is independent, whatever the recent numbers show.</li>
        </ul>
      </section>
    </RulesModal>
  );
}

function BaccaratRules({ onClose }: { onClose: () => void }) {
  return (
    <RulesModal title="How to play baccarat" onClose={onClose}>
      <section>
        <h3>The idea</h3>
        <p>Punto banco from an eight-deck shoe. The dealer deals two hands — <strong>Player</strong> and <strong>Banker</strong> — by fixed rules. Pick which hand will finish closer to 9, or bet on a Tie or Pair.</p>
      </section>

      <section>
        <h3>Card values</h3>
        <ul>
          <li><strong>Aces:</strong> 1 point.</li>
          <li><strong>2 through 9:</strong> face value.</li>
          <li><strong>10, J, Q, K:</strong> 0 points.</li>
          <li>Only the last digit counts, so 7 + 8 = 15 counts as <strong>5</strong>.</li>
        </ul>
      </section>

      <section>
        <h3>Third-card rules</h3>
        <p>Nobody makes decisions once the cards come out:</p>
        <ul>
          <li><strong>Natural:</strong> If either hand starts with 8 or 9 on two cards, both hands stand immediately.</li>
          <li><strong>Player:</strong> Draws a third card on 0–5, and stands on 6–7.</li>
          <li><strong>Banker:</strong> If Player stood, Banker draws on 0–5 and stands on 6–7. If Player drew a third card, Banker draws on 0–2, on 3 unless Player drew 8, on 4 if Player drew 2–7, on 5 if Player drew 4–7, and on 6 if Player drew 6–7.</li>
        </ul>
      </section>

      <section>
        <h3>The bets</h3>
        <dl class="cp-rules-bets">
          {BACCARAT_BETS.map((b) => (
            <div key={b.id} class="rules-dl-group">
              <dt>{b.label}</dt>
              <dd>
                {b.wins}. Pays <strong>{baccaratPays(b)}</strong> (${b.min}–${b.max.toLocaleString('en-US')}).
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul>
          <li>No commission on Banker wins — instead, a Banker win with three cards totalling 7 pushes Banker bets (returns your stake).</li>
          <li>Maximum total wager is ${BACCARAT_LIMITS.maxRound.toLocaleString('en-US')} per round.</li>
          <li>Banker is the best bet on the table, followed by Player. Tie and Pairs carry much higher house edges.</li>
          <li>Every round is independent, whatever the bead road shows.</li>
        </ul>
      </section>
    </RulesModal>
  );
}

function ShoveltossRules({ onClose }: { onClose: () => void }) {
  return (
    <RulesModal title="How to play Shoveltoss" onClose={onClose}>
      <section>
        <h3>The idea</h3>
        <p>The house throws a shovel over a pit of dirt. Bet on whether it lands <strong>Out</strong> of the pit, <strong>In</strong> the pit, <strong>Stick</strong> (blade planted in the dirt), or <strong>Perfect stick</strong> (standing dead upright).</p>
      </section>

      <section>
        <h3>The bets</h3>
        <dl class="cp-rules-bets">
          {SHOVEL_BETS.map((b) => (
            <div key={b.id} class="rules-dl-group">
              <dt>{b.label}</dt>
              <dd>
                {b.wins}. Pays <strong>{shovelPays(b)}</strong>
                {b.step > 1 ? ` in $${b.step} steps` : ''} (${b.min}–${b.max.toLocaleString('en-US')}).
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h3>How landings stack</h3>
        <ul>
          <li>A <strong>Stick</strong> is inside the pit, so it wins both <strong>Stick</strong> and <strong>In</strong>.</li>
          <li>A <strong>Perfect stick</strong> wins <strong>Perfect stick</strong>, <strong>Stick</strong>, and <strong>In</strong> all at once.</li>
          <li>Landing <strong>Out</strong> wins <strong>Out</strong> only.</li>
        </ul>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul>
          <li>Odds per toss: 45% Out, 55% In, 1 in 25 Stick, and 1 in 200 Perfect stick.</li>
          <li>In and Out go up in $5 steps so every payout comes back in whole dollars.</li>
          <li>Maximum total wager is ${SHOVEL_LIMITS.maxToss.toLocaleString('en-US')} per toss.</li>
          <li>In and Out have the best odds on the table. Every toss is independent.</li>
        </ul>
      </section>
    </RulesModal>
  );
}

/** In-game rules dialog for any of the seven casino games. */
export function GameRules({ game, onClose }: { game: GameKind; onClose: () => void }) {
  switch (game) {
    case 'blackjack':
      return <BlackjackRules onClose={onClose} />;
    case 'holdem':
      return <HoldemRules onClose={onClose} />;
    case 'roulette':
      return <RouletteRules onClose={onClose} />;
    case 'baccarat':
      return <BaccaratRules onClose={onClose} />;
    case 'shoveltoss':
      return <ShoveltossRules onClose={onClose} />;
    case 'craps':
      return <CrapsRules onClose={onClose} />;
    case 'slots':
      return <SlotsRules onClose={onClose} />;
  }
}
