# Baccarat: the plan

Part 7 of the casino, following `docs/casino-plan.md` (Hold'em was part 2, roulette part 4), `docs/craps-plan.md` (part 5) and `docs/shoveltoss-plan.md` (part 6). It was planned as part 6, and its sections keep those numbers.

The lobby's fifth door. Everyone at the table backs the **Player** hand, the **Banker** hand or a **Tie** on one shared layout, the dealer deals both hands once, and the whole table sweats the same reveal. It sits between the games we have: cards and a shoe like blackjack, one shared result like roulette, and no decisions once the cards are out. That makes it cheap to build, but it also means the fun has to come from the reveal and the scoreboard (6.7), not from choices.

Like `docs/casino-plan.md`, each phase below ships on its own, and nothing about the other games changes. Built and released as 0.15.0. What it does now is in `docs/games/baccarat.md`; this page keeps the decisions and their reasons.

**As built, where it differs from the plan:**

- **Pace:** the 20 second clock starts as betting opens, as at Shoveltoss and craps, rather than with the first person ready. A clock that runs out with nothing down stops until someone bets.
- **Saves:** the scoreboard isn't saved. The shoe is reshuffled after a restart, and the scoreboard clears with it (6.8 said both).
- **The layout:** a grid rather than a curve: Player and Banker across, under the hands they match, and the two Pairs either side of Tie under them, the same on a phone and a wide screen.
- **The scoreboard:** a strip of the last results, newest first, with the shoe's count of each, across the top on every screen; pressing it opens the whole bead road.

## 6.1 Decisions

Each has a recommendation. Change it before building if you'd rather go another way.

| Question | Recommendation |
|---|---|
| Game | **Punto banco:** the house deals both hands by fixed rules; nobody chooses whether to draw |
| Commission | **No commission:** Banker pays even money, except a Banker win with a **three-card 7 pushes**. Every payout stays in whole dollars, and the edge (1.02%) is a hair lower than the classic 5% commission (1.06%), which would pay $9.50 on $10 |
| Shoe | **Eight decks**, reshuffled between rounds once the cut card (at about 85%) has come out |
| Bets | **Player** 1:1, **Banker** 1:1 (as above), **Tie** 8:1, **Player Pair** and **Banker Pair** 11:1. More side bets come later (6.11) |
| Ties | Player and Banker bets **push** on a tie |
| Limits | Player and Banker: **$5** to **$5,000**. Tie and each Pair: **$5** to **$500**. Whole dollars, as blackjack's side bets |
| Seats | **Six**, as at roulette, so six chip colours stay easy to tell apart on a phone |
| Pace | **Like roulette:** betting stays open until every connected person has pressed **Deal**, or 20 seconds after the first one does |
| The reveal | **The dealer turns the cards**, with a pause before each hand's total and a longer one before a third card. Letting the biggest bettor on each side squeeze their hand's cards comes later (6.11) |
| Stacks | None at launch: bets come straight from your bankroll, as at roulette |
| Secret tables | The secret codes stay blackjack tables. A collected look can dress a baccarat table you open, as at every game |

## 6.2 Rules and payouts

- **Card values:** ace 1, two to nine at face value, tens and faces 0. A hand's total is the last digit of its sum (7 + 8 = 15 counts 5).
- **The deal:** Player, Banker, Player, Banker, two cards each.
- **Naturals:** if either hand totals 8 or 9 on two cards, both stand and the round is decided.
- **Player's third card:** Player draws on 0 to 5 and stands on 6 or 7.
- **Banker's third card:** if Player stood, Banker draws on 0 to 5 and stands on 6 or 7. If Player drew, Banker acts on its total and Player's third card:

  | Banker's total | Banker draws when Player's third card is |
  |---|---|
  | 0, 1, 2 | Always |
  | 3 | Anything but 8 |
  | 4 | 2 to 7 |
  | 5 | 4 to 7 |
  | 6 | 6 or 7 |
  | 7 | Never (stands) |

- **The result:** the higher total wins; equal totals are a tie.
- **Pairs:** Player Pair wins when Player's first two cards are the same rank (a pair of kings, not a king and a queen); Banker Pair the same for Banker's. Settled with the round, whatever the result.
- **Payouts and house edges,** worked out exactly for an eight-deck shoe:

  | Bet | Wins when | Pays | House edge |
  |---|---|---|---|
  | **Player** | Player's total is higher | 1:1, push on a tie | 1.24% |
  | **Banker** | Banker's total is higher | 1:1, push on a tie or a three-card Banker 7 | 1.02% |
  | **Tie** | The totals are equal | 8:1 | 14.36% |
  | **Player Pair** | Player's first two cards pair | 11:1 | 10.36% |
  | **Banker Pair** | Banker's first two cards pair | 11:1 | 10.36% |

  (For the record: Player wins 44.62% of rounds, Banker 45.86%, and 9.52% tie.) `shared/baccarat.ts` keeps the drawing rules, a judge for a round, and the payouts, and a test recomputes these edges by walking every deal, as `shared/sidebets.ts` does for blackjack's side bets.

## 6.3 A round

| Phase | What happens | How long |
|---|---|---|
| **Betting** | People and NPCs put chips on the layout. Pressing **Deal** marks you ready; the countdown starts with the first person ready, and the cards come early once every connected person is ready | Up to 20 s |
| **Dealing** | "No more bets." Stakes leave bankrolls, and four cards go out face down | About 2 s |
| **Revealing** | Player's two cards turn and its total shows, then Banker's. A natural ends it there. Otherwise Player's third card, if any, comes after a pause, then Banker's, each turned on its own | 3 to 7 s |
| **Result** | The winning side is marked, losing chips are swept, winners paid, and the scoreboard gains a bead | About 5 s |

Then betting opens again. As at roulette, bets come off the layout after every round, and **Repeat** and **×2** put last round's back. A person who leaves mid-round keeps their bets riding and is paid at the result; someone who joins mid-round bets on the next one.

## 6.4 Money

- **Stakes** stay in your bankroll while you place them and leave it when the cards are dealt (`stakedFor` covers a round in progress, so a restart mid-round refunds every bet). A bet you can't cover at the deal is dropped.
- **Backing both sides** is allowed (Player and Banker at once), as at a casino; it only makes sense with the pair bets, and the edges take care of the rest.
- **Stats** go in a new `games.baccarat` on the wallet: rounds played, rounds won (came out ahead), naturals seen, biggest win and net result, as Hold'em's and roulette's do. The profile shows them, and the leaderboard gains a baccarat view counted in rounds; blackjack's per-game profit becomes everything less the other games' nets.
- **Buybacks** work as at roulette: under $10 in total, and not while your chips are on a round in progress.

## 6.5 NPCs

They bet the moment betting opens. Personalities, each with its own unit:

| Kind | How they bet |
|---|---|
| **Banker loyalist** | Banker every round, flat |
| **Player loyalist** | Player every round, flat |
| **Streak chaser** | Whichever side won last, doubling while the streak runs and dropping back when it breaks |
| **Chopper** | The opposite of whichever side won last |
| **Tie hunter** | A main bet, plus a small Tie whenever there hasn't been one for ten rounds or so |
| **Pair dabbler** | A main bet, plus a Pair now and then |

The streak chaser and the chopper read the scoreboard the way real players do, which shows it off; neither does better than the loyalists, since every round is independent. Coming and going is the shared table's (`docs/npcs.md`): baccarat NPCs stay 10 to 40 rounds.

## 6.6 What's hidden

Every card of the round is drawn at the deal, but a view only carries a card once it has turned. Cards still face down go out as `{ id, hidden: true }`, as hole cards do at Hold'em, so the client can deal and animate them without knowing them. A test reads every view sent during a round and checks no card, total or result shows before its turn.

## 6.7 The table UI

- **The felt:** the dealer's shoe at the top, then the two hands side by side, **Player** on the left (blue) and **Banker** on the right (red), each with its total in a pill as blackjack's are. A third card lies sideways across its hand, as a dealer places it.
- **The layout:** below the hands, the betting zones in a curve as on a baccarat table: **Banker** widest across the front, **Player** above it, **Tie** in the middle, and the two **Pairs** at either end. Everyone's chips sit in their seat's colour, stacked where several people back the same zone, using roulette's chip colours and stacking. On a phone the zones stack upright under the hands; on a wide screen they curve across the table.
- **Placing chips:** pick a chip in the dock ($5, $25, $100, $500, $1k), then tap a zone. **Repeat**, **×2**, **Undo** and **Clear** sit beside **Deal**, as at roulette. A zone shows what it pays when you press it.
- **The scoreboard:** a **bead road** of the shoe's results so far, six beads to a column, blue P, red B, green T, with a dot for a pair, beside a count of Player, Banker and Tie wins this shoe. It clears with the shuffle. This is what people watch between rounds, so it gets a proper place: across the top of the table on a wide screen, and a strip under the hands on a phone that opens to the whole board.
- **Players:** a rail of seats as at roulette, each with its colour, total bet and last result; your own win/loss tracker on your seat; reactions and quick chat in the table's corners.
- **The reveal:** cards deal face down with the usual swish, then turn with the flip sound one hand at a time; the winning hand's total pulses, and a natural gets a word on the felt ("Natural 9").
- **No hints.** Every bet's odds are fixed, so the lightbulb stays off this table. Each zone's edge shows in the room's house rules instead, with a line that Banker is the best bet and Tie the worst.

## 6.8 Saves

A baccarat table saves its code, look, listing, round count, this shoe's results (for the scoreboard) and who sits where. As at roulette, bets aren't saved: between rounds they haven't left anyone's bankroll, and during a round they're refunded. The shoe itself is reshuffled after a restart, and the scoreboard clears with it.

## 6.9 The code

- `shared/baccarat.ts`: card values, the drawing rules, judging a round, the bets with their payouts and limits, and the bead road's shape. Shared so the client can explain a result without the server.
- `server/baccarat/room.ts`: a `Table` subclass (`server/table.ts`), as `server/roulette/room.ts` is: betting, the deal and reveal on timers, paying, `stakedFor`, saves, the view. It uses blackjack's `Shoe` (`server/cards.ts`) with eight decks.
- `server/baccarat/npc.ts`: the six personalities.
- `src/games/baccarat.tsx` and `src/components/baccarat/`: the table, the layout, the scoreboard and the dock, with a preview of pretend rounds at `/baccarat-preview` in development, as roulette has.
- **Registering the game:** `GameKind` and `GAME_KINDS` (`shared/types.ts`), `OPEN_GAMES` and `openTable`/restore (`server/games.ts`), the lobby's `GAMES` and door art (`src/components/Lobby.tsx`, a felt with two small hands), the top bar's bankroll (`src/main.tsx`), the leaderboard's views (`src/components/LeaderboardPage.tsx`) and the profile.

## 6.10 Phases

| Phase | What ships | Done when |
|---|---|---|
| **6a. Engine** | `shared/baccarat.ts` and `server/baccarat/room.ts`: rules, betting, the deal and reveal, paying, timers, saves; no UI | Every drawing rule matches the table in 6.2, tested case by case; the edges in 6.2 come out of a full walk of the shoe; no chip is created or lost over thousands of random rounds; no card shows early; saves come back |
| **6b. NPCs** | The six personalities and NPC seating | NPC-only rounds run thousands of times within the limits; the streak chaser and chopper follow the scoreboard |
| **6c. UI** | The table for phone and desktop, the layout, the scoreboard, the lobby door and room | A full session with friends and NPCs on phones |
| **6d. Polish and release** | Sounds, profile stats, the leaderboard's baccarat view, README | Released as **0.15.0** |

## 6.11 Later

- **The squeeze:** the biggest Player bettor and the biggest Banker bettor each peel their hand's cards back slowly with a finger, the rest of the table watching. The most social moment the game has; worth its own phase once the basics are in.
- **More roads:** the big road and its derived roads, for people who like reading the shoe.
- **More side bets:** a bonus paid by how far the backed hand wins, or a bet on Banker winning with a three-card 7.
- **A commission table:** classic 5% commission on Banker, as a table option, for people who want the game as most casinos deal it.
- **Secret baccarat tables** with their own looks.

## Risks

- **Too little to do.** With no decisions, a quiet table could feel like watching a slot machine. The reveal's pacing, the scoreboard and the NPCs' visible strategies carry it; the squeeze (6.11) is the fix if it still feels thin.
- **Reading patterns into the scoreboard.** Roads invite gambler's-fallacy betting. That's the culture of the game and part of its fun, but the house rules should say plainly that every round is independent and Banker is always the best bet.
- **Giving cards away early.** Every card exists on the server before it turns. Nothing sent before its turn may carry it, and a test checks every view (6.6).
- **Phone layout.** Two hands, five betting zones, six players' chips and a scoreboard is a lot for an upright phone. Sketch it before building it, as roulette's layout was.
