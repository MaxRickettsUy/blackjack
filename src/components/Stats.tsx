import type { PlayerRecord } from '../../shared/types.ts';
import { money } from '../format.ts';

/** One number and what it counts. A long number shrinks to fit its tile (`--len`, in the CSS). */
function Stat({ value, label }: { value: string | number; label: string }) {
  const text = typeof value === 'number' ? value.toLocaleString() : value;
  return (
    <div class="stat">
      <span class="stat-value" style={{ '--len': text.length }}>
        {text}
      </span>
      <span class="stat-label">{label}</span>
    </div>
  );
}

const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;
const tone = (n: number) => (n > 0 ? ' up' : n < 0 ? ' down' : '');

/** A game someone has played: its name and what they're up or down at it, over its numbers. */
function Game({ name, net, four, children }: { name: string; net: number; four?: boolean; children: preact.ComponentChildren }) {
  return (
    <li class="stats-game">
      <div class="stats-game-head">
        <h4 class="stats-game-name">{name}</h4>
        <span class={`stats-game-net${tone(net)}`}>{money(net, { sign: true })}</span>
      </div>
      <div class={`stats-row${four ? ' four' : ''}`}>{children}</div>
    </li>
  );
}

/**
 * A player's record, yours or anyone's: a few numbers across everything, then a card for each
 * game they've played, with what they're up or down at it.
 */
export function RecordStats({ record }: { record: PlayerRecord }) {
  const { stats, holdem, roulette, craps, shoveltoss, baccarat, slots } = record;
  const rounds = stats.hands + (slots?.spins ?? 0) + (holdem?.hands ?? 0) + (roulette?.spins ?? 0) + (craps?.hands ?? 0) + (shoveltoss?.tosses ?? 0) + (baccarat?.rounds ?? 0);
  if (rounds === 0) return <p class="profile-note">No rounds played yet.</p>;
  return (
    <section class="stats" aria-label="Stats">
      <div class="stats-row stats-overall four">
        <Stat value={rounds} label={rounds === 1 ? 'Round played' : 'Rounds played'} />
        <Stat value={money(stats.peak)} label="Best bankroll" />
        <Stat value={stats.rebuys} label={stats.rebuys === 1 ? 'Buyback' : 'Buybacks'} />
        <Stat value={record.objectives} label={record.objectives === 1 ? 'Objective done' : 'Objectives done'} />
      </div>
      <ul class="stats-games">
        {slots && slots.spins > 0 && (
          <Game name="Le Shoppe De Sloppe" net={slots.net} four>
            <Stat value={slots.spins} label="Paid spins" />
            <Stat value={slots.bonuses} label="Bonuses" />
            <Stat value={pct(slots.won, slots.spins)} label="Won" />
            <Stat value={money(slots.biggestWin)} label="Best round" />
          </Game>
        )}
        {shoveltoss && shoveltoss.tosses > 0 && (
          <Game name="Shoveltoss" net={shoveltoss.net}>
            <Stat value={shoveltoss.tosses} label="Tosses" />
            <Stat value={pct(shoveltoss.won, shoveltoss.tosses)} label="Won" />
            <Stat value={shoveltoss.sticks} label={shoveltoss.sticks === 1 ? 'Stick hit' : 'Sticks hit'} />
          </Game>
        )}
        {stats.hands > 0 && (
          <Game name="Blackjack" net={record.blackjackNet}>
            <Stat value={stats.hands} label="Hands" />
            <Stat value={pct(stats.won, stats.hands)} label="Won" />
            <Stat value={stats.blackjacks} label="Blackjacks" />
          </Game>
        )}
        {holdem && holdem.hands > 0 && (
          <Game name="Texas Hold'em" net={holdem.net}>
            <Stat value={holdem.hands} label="Hands" />
            <Stat value={holdem.won} label="Pots won" />
            <Stat value={money(holdem.biggestPot)} label="Biggest pot" />
          </Game>
        )}
        {baccarat && baccarat.rounds > 0 && (
          <Game name="Baccarat" net={baccarat.net}>
            <Stat value={baccarat.rounds} label="Rounds" />
            <Stat value={pct(baccarat.won, baccarat.rounds)} label="Won" />
            <Stat value={money(baccarat.biggestWin)} label="Best round" />
          </Game>
        )}
        {roulette && roulette.spins > 0 && (
          <Game name="Roulette" net={roulette.net}>
            <Stat value={roulette.spins} label="Spins" />
            <Stat value={pct(roulette.won, roulette.spins)} label="Won" />
            <Stat value={money(roulette.biggestWin)} label="Best spin" />
          </Game>
        )}
        {craps && craps.hands > 0 && (
          <Game name="Craps" net={craps.net} four>
            <Stat value={craps.hands} label="Hands" />
            <Stat value={pct(craps.won, craps.hands)} label="Won" />
            <Stat value={craps.pointsMade} label="Points made" />
            <Stat value={`${craps.longestHand} throws`} label="Longest roll" />
          </Game>
        )}
      </ul>
    </section>
  );
}
