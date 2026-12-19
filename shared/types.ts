import type { SlotStats, SlotsView } from './slots.ts';
import type { BuybackGame, BuybackMove, BuybackView } from './buyback.ts';
import type { HoldemView, PokerAction } from './holdem.ts';
import type { CrapsMove, CrapsView } from './craps.ts';
import type { RouletteMove, RouletteView } from './roulette.ts';
import type { ShovelMove, ShoveltossView } from './shoveltoss.ts';
import type { BaccaratMove, BaccaratView } from './baccarat.ts';
import type { SideBet, SideBets, SideResult } from './sidebets.ts';

// Wire protocol shared by the server and the browser. The server is the only
// source of truth: it sends the whole public table state after every change.

export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface Card {
  id: string;
  rank: Rank;
  suit: Suit;
}

/** The dealer's hole card before it's turned over. Same id as the real card, so it flips in place. */
export interface HiddenCard {
  id: string;
  hidden: true;
}

export type PublicCard = Card | HiddenCard;

export type HandStatus = 'playing' | 'stood' | 'bust' | 'blackjack' | 'doubled' | 'surrendered';
export type Outcome = 'win' | 'lose' | 'push' | 'blackjack' | 'surrender';

export interface HandView {
  id: string;
  cards: Card[];
  bet: number;
  total: number;
  soft: boolean;
  status: HandStatus;
  outcome: Outcome | null;
  /** Net result of this hand once settled (negative when lost). */
  net: number | null;
}

export interface PlayerStats {
  hands: number;
  won: number;
  lost: number;
  pushed: number;
  blackjacks: number;
  peak: number;
  rebuys: number;
  /**
   * Money received from rebuys and buybacks, which profit counts as money put in. Missing in older
   * saves, where every rebuy was $1,000 (see moneyIn).
   */
  granted?: number;
  /** The bankroll they were given to start with. Missing in saves from before 1.0: $1,000. */
  start?: number;
}

/** A player's Hold'em record, kept beside their blackjack stats (which stay in PlayerStats). */
export interface HoldemStats {
  hands: number;
  /** Pots won, at showdown or when everyone else folded. */
  won: number;
  showdowns: number;
  biggestPot: number;
  /** Chips won less chips lost, over every hand. */
  net: number;
}

/** A player's roulette record, beside the other games'. */
export interface RouletteStats {
  spins: number;
  /** Spins they came out ahead on. */
  won: number;
  /** The most they've come out ahead on one spin. */
  biggestWin: number;
  /** Winnings less losses, over every spin. */
  net: number;
}

/** A player's craps record, beside the other games'. A hand is one shooter's turn with the dice. */
export interface CrapsStats {
  /** Shooters' hands they had money on. */
  hands: number;
  /** Hands they came out ahead on. */
  won: number;
  /** Points they made with the dice in their own hand. */
  pointsMade: number;
  /** Their longest hand as the shooter, in throws. */
  longestHand: number;
  /** The most they've come out ahead on one throw. */
  biggestWin: number;
  /** Winnings less losses, over every throw. */
  net: number;
}

/** A player's Shoveltoss record, beside the other games'. */
export interface ShoveltossStats {
  tosses: number;
  /** Tosses they came out ahead on. */
  won: number;
  /** Sticks they had money on Stick or Perfect stick for. */
  sticks: number;
  /** The most they've come out ahead on one toss. */
  biggestWin: number;
  /** Winnings less losses, over every toss. */
  net: number;
}

/** A player's baccarat record, beside the other games'. */
export interface BaccaratStats {
  rounds: number;
  /** Rounds they came out ahead on. */
  won: number;
  /** Rounds they played that a hand won with a natural 8 or 9. */
  naturals: number;
  /** The most they've come out ahead on one round. */
  biggestWin: number;
  /** Winnings less losses, over every round. */
  net: number;
}

/** What every new player is given to start with. */
export const STARTING_BANKROLL = 500;

/** What a player started with, and each rebuy gave, in saves from before 1.0 (see PlayerStats). */
export const OLD_GRANT = 1000;

/** Everything a player has been given to play with: the starting bankroll plus rebuys and buybacks. */
export function moneyIn(stats: PlayerStats) {
  return (stats.start ?? OLD_GRANT) + (stats.granted ?? stats.rebuys * OLD_GRANT);
}

export interface PlayerView {
  id: string;
  name: string;
  seat: number | null;
  /** What they're playing with at this table: their table stack if they set one, else their bankroll. */
  bankroll: number;
  /** Their whole bankroll, across every table. */
  bank: number;
  /** The buy-in they chose to bring to this table, or null for their whole bankroll. */
  stackLimit: number | null;
  connected: boolean;
  /** Chips sitting in the betting circle (not yet taken from the bankroll). */
  bet: number;
  ready: boolean;
  /** null: not offered or undecided; 0: declined; >0: amount staked. */
  insurance: number | null;
  insuranceDecided: boolean;
  hands: HandView[];
  /** A house NPC rather than a person. */
  npc: boolean;
  /** The emoji they chose to show beside their name, if any. */
  emoji: string | null;
  /** Net result of the player's last round, shown until the next deal. */
  lastNet: number | null;
  /** The opening bet of the last round the player was dealt into, for "Same bet". */
  lastBet: number | null;
  /** Chose "Same bet" while the last round settled: dealt in again automatically when betting opens. */
  rebet: boolean;
  /** ...at last round's bet, half it, or double it. */
  rebetSize: RebetSize;
  /** Bankroll after each settled round, oldest first. */
  history: number[];
  stats: PlayerStats;
  /** Side bets (shared/sidebets.ts): being placed while betting, this round's stakes after. */
  sides: SideBets;
  /** This round's side bets as they're settled: Perfect Pairs and Lucky Ladies on the deal, Bust It at the end. */
  sideResults: SideResult[];
  /** Each round's net since they sat down, oldest first, the latest ten: the win/loss tracker over their seat. */
  recent: number[];
}

export type Phase = 'betting' | 'dealing' | 'insurance' | 'playing' | 'dealer' | 'settling';

export interface ActionOptions {
  hit: boolean;
  stand: boolean;
  double: boolean;
  split: boolean;
  surrender: boolean;
}

export interface Rules {
  decks: number;
  minBet: number;
  maxBet: number;
  startingBankroll: number;
  seats: number;
}

/** The games the casino plays. A table plays one, for its whole life. */
export type GameKind = 'blackjack' | 'holdem' | 'roulette' | 'craps' | 'shoveltoss' | 'baccarat' | 'slots';
export const GAME_KINDS: readonly GameKind[] = ['blackjack', 'holdem', 'roulette', 'craps', 'shoveltoss', 'baccarat', 'slots'];
export const isGameKind = (g: unknown): g is GameKind => GAME_KINDS.includes(g as GameKind);

/** What every table's view has, whatever its game (docs/casino-plan.md, 1.2). */
export interface TableCommon {
  game: GameKind;
  code: string;
  /** Epoch ms when the current countdown ends. */
  deadline: number | null;
  /** The server's clock when this view was made, to correct for the client's. */
  now: number;
  /** People waiting for an NPC to finish its hand and give up a seat. */
  waiting: { id: string; name: string }[];
  /** Listed in the lobby for anyone to join. */
  public: boolean;
  /**
   * The look the table is dressed in (a look id from shared/looks.ts: felt, rail, card backs,
   * printing): a secret table's own, or one its opener chose from their collection. Null for the
   * classic look. Never a secret table's code: only the server knows which code is which look.
   */
  theme: string | null;
  /** A secret table (its code is the theme's): never listed, and finding it unlocks its card back. */
  secret: boolean;
  /** Each seated person's profit or loss since they sat down here, by player id (no house players). */
  nets: Record<string, number>;
}

/** Each game sends its own view of the table. */
export type TableView = BlackjackView | HoldemView | RouletteView | CrapsView | ShoveltossView | BaccaratView | SlotsView;

export interface BlackjackView extends TableCommon {
  game: 'blackjack';
  phase: Phase;
  round: number;
  players: PlayerView[];
  dealer: {
    cards: PublicCard[];
    total: number | null;
    soft: boolean;
    blackjack: boolean;
  };
  turn: { playerId: string; hand: number; options: ActionOptions } | null;
  shoe: { remaining: number; total: number; shuffledRound: number };
  rules: Rules;
}

/** Going again between rounds: last round's bet, half it (to the $5 below), or double it. */
export type RebetSize = 'same' | 'half' | 'double';

/** The bet a rebet of `size` makes from last round's bet. */
export function rebetAmount(lastBet: number, size: RebetSize) {
  if (size === 'double') return lastBet * 2;
  if (size === 'half') return Math.floor(lastBet / 2 / 5) * 5;
  return lastBet;
}

/** A public table as the lobby lists it. */
export interface TableListing {
  game: GameKind;
  code: string;
  /** The people seated and connected (NPCs aren't listed). */
  people: { name: string; emoji: string | null }[];
  npcs: number;
  /** Seats a person could take now or after this hand: everything not held by a person. */
  open: number;
  /** A hand is being played right now. */
  playing: boolean;
  /** Not listed in production; development lists every table (see /api/tables). */
  private: boolean;
  /** A secret table's look (secret tables are listed in development only). */
  theme: string | null;
  /** Dressed in a look its opener chose: shown as "Themed table", never by name, so no secret is spoiled. */
  themed?: boolean;
  /** A Hold'em table's blinds, as shown ("$1/$2"). */
  stakes?: string;
}

export type Action = 'hit' | 'stand' | 'double' | 'split' | 'surrender';

/**
 * A player's record, as anyone can see it on their profile (/p/K7Q2-M9XD): who they are and how
 * they've done at each game. Your own profile adds your money and which backs you've found.
 */
export interface PlayerRecord {
  /** The public player ID, like K7Q2-M9XD (publicId in server/wallets.ts). */
  id: string;
  name: string | null;
  emoji: string | null;
  /** Rebuys, buybacks and the house's gifts count as money put in. */
  profit: number;
  stats: PlayerStats;
  /** Blackjack's share of the profit: everything the other games' nets don't account for. */
  blackjackNet: number;
  /** Hold'em record, once they've played a hand. */
  holdem: HoldemStats | null;
  /** Roulette record, once they've played a spin. */
  roulette: RouletteStats | null;
  /** Craps record, once they've had money on a throw. */
  craps: CrapsStats | null;
  /** Shoveltoss record, once they've played a toss. */
  shoveltoss: ShoveltossStats | null;
  /** Baccarat record, once they've played a round. */
  baccarat: BaccaratStats | null;
  slots: SlotStats | null;
  /** How many of the secret tables they've found (not which, so nothing is spoiled). */
  found: number;
  /** Daily objectives they've done, all time (shared/objectives.ts). */
  objectives: number;
}

/** Your own profile panel: who you are, how you're doing, and the card backs you've collected. */
export interface Profile extends PlayerRecord {
  /** Your username, theirs alone (docs/accounts-plan.md); null until you've picked one. */
  username: string | null;
  /** Whether your account has a password, so you can log in to it on other devices. */
  hasPassword: boolean;
  /** Money off the tables. */
  bankroll: number;
  /**
   * Everything you have: the bankroll, chips sitting on any table (still yours after leaving
   * mid-hand, until the hand ends) and bets still in play. What the lobby and profile show.
   */
  total: number;
  /**
   * The secret tables you've found: each one's look and its code, to sit down there again. The
   * codes of the ones you haven't found are never sent.
   */
  backs: { look: string; code: string }[];
}

/** One player on the all-time leaderboard. Profit counts rebuys as money put in. */
export interface LeaderRow {
  rank: number;
  /** The player's public ID, which tells apart two players with the same name. */
  id: string;
  name: string;
  emoji: string | null;
  profit: number;
  hands: number;
  you: boolean;
}

/** Which standings: everything, or one game's (docs/casino-plan.md: overall plus a view per game). */
export type LeaderGame = 'all' | GameKind;
export const isLeaderGame = (g: unknown): g is LeaderGame => g === 'all' || isGameKind(g);

export interface Leaderboard {
  game: LeaderGame;
  top: LeaderRow[];
  /** Your own row: ranked (maybe below the top), or null until you've played `minHands`. */
  you: LeaderRow | null;
  /** Hands you've played, for "play N more to be ranked". */
  yourHands: number;
  minHands: number;
}

export const CHAT_MAX_LENGTH = 240;
export const CHAT_HISTORY = 50;

/** The sender as they appeared when they spoke, even if they rename or leave. */
export interface ChatMessage {
  id: string;
  publicId: string;
  name: string;
  emoji: string | null;
  text: string;
  at: number;
}

export type ClientMessage =
  /** Connect from a page away from a table, without taking a seat. */
  | { t: 'chat-join'; token: string }
  | {
      t: 'join';
      /** The game to play when opening a new table (blackjack if left out); joining by code ignores it. */
      game?: GameKind;
      /** A new Hold'em table's stakes (shared/holdem.ts STAKES; the lowest if left out). */
      stakes?: string;
      /** A new table's look: a look id (shared/looks.ts) of a card back the opener has collected (docs/casino-plan.md, part 3). */
      look?: string;
      code?: string;
      name: string;
      token: string;
      /** IANA time zone, for NPC busyness. */
      tz?: string;
      /** The icon to show beside their name; null clears it, absent leaves it as it was. */
      emoji?: string | null;
    }
  | { t: 'emoji'; emoji: string | null }
  /** A move at a Hold'em table: fold, check, call, bet, raise or all in. */
  | { t: 'poker'; action: PokerAction }
  /** At a Hold'em table between hands: top your chips back up, or sit out of hands and come back. */
  | { t: 'holdem'; do: 'top-up' | 'sit-out' | 'sit-in' }
  /** A move at a roulette table: chips on the layout, Spin, Spin now, or Same bets. */
  | { t: 'roulette'; move: RouletteMove }
  /** A move at a craps table: bets on the felt, taking them down, throwing the dice, or letting them pass. */
  | { t: 'craps'; move: CrapsMove }
  /** A move at a Shoveltoss table: chips on the layout, Toss, or Toss now. */
  | { t: 'shoveltoss'; move: ShovelMove }
  /** A move at a baccarat table: chips on the layout, Deal, or Deal now. */
  | { t: 'baccarat'; move: BaccaratMove }
  | { t: 'slots'; serial: number; bet: number; free: boolean }
  /** Start (or resume) a buyback mini game, play a move in it, or collect its winnings. */
  /** `game` (development only) picks which game, and skips the "below the minimum" rule. */
  | { t: 'buyback'; game?: BuybackGame }
  | { t: 'buyback-move'; move: BuybackMove }
  | { t: 'buyback-collect' }
  | { t: 'visibility'; public: boolean }
  /** Bring only this much to the table (null: the whole bankroll). */
  | { t: 'stack'; limit: number | null }
  /** Refill a spent table stack from the bankroll. */
  | { t: 'reload' }
  | { t: 'react'; emoji: string }
  | { t: 'chat'; text: string }
  | { t: 'bet'; amount: number }
  /** A side bet's stake for the coming round (0 takes it off). */
  | { t: 'side'; bet: SideBet; amount: number }
  | { t: 'ready'; ready: boolean }
  | { t: 'action'; action: Action }
  | { t: 'insurance'; take: boolean }
  | { t: 'deal' }
  | { t: 'rebet'; on: boolean; size?: RebetSize }
  | { t: 'rebuy' }
  | { t: 'leave' };

export type ServerMessage =
  /** You're seated. `build` is the build the server is serving (null in development), see src/build.tsx. */
  | { t: 'welcome'; code: string; playerId: string; build?: string | null; publicId: string; chat: ChatMessage[] }
  | { t: 'chat-welcome'; publicId: string; chat: ChatMessage[]; build?: string | null }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'chat-result'; error?: string }
  | { t: 'state'; state: TableView }
  | { t: 'error'; message: string; fatal?: boolean }
  | { t: 'left' }
  /** Your buyback mini game, as it stands; null once it's collected. */
  | { t: 'buyback'; view: BuybackView | null }
  /**
   * How many buybacks you can still start on `day` (like 2026-12-10, in your time zone): sent as
   * you sit down and as each one starts. Another day of your own is a fresh BUYBACKS_PER_DAY.
   */
  | { t: 'buybacks'; left: number; day: string }
  /**
   * You found a secret themed table, or the house gave you one (`kicker` says why, "Merry
   * Christmas"): its card back (`look`) is now in your collection, and `reward` in your bankroll.
   */
  | { t: 'unlocked'; look: string; reward: number; kicker?: string }
  /** You finished one of today's objectives (shared/objectives.ts): `reward` is in your bankroll. */
  | { t: 'objective'; label: string; tier: 'easy' | 'medium' | 'hard'; reward: number }
  /** Someone at the table reacted; shown for a moment and not kept anywhere. */
  | { t: 'reaction'; id: number; playerId: string; emoji: string };
