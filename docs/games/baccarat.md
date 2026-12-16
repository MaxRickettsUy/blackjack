# Baccarat

Punto banco for up to six: the house deals a Player hand and a Banker hand by fixed rules, and everyone bets on which comes closer to 9, against the house. The plan, with every decision and its reasons, is [docs/baccarat-plan.md](../baccarat-plan.md).

- **The cards:** an eight-deck shoe, reshuffled between rounds once the cut card (at about 85%) has come out. Aces count 1, two to nine their face value, tens and faces 0, and a hand keeps only the last digit of its total (7 and 8 make 5).
- **The deal:** Player, Banker, Player, Banker. An 8 or 9 on two cards is a natural, and both hands stand. Otherwise Player draws on 0 to 5, and Banker draws by the usual table, on its own total and Player's third card (`bankerDraws` in `shared/baccarat.ts`). Nobody chooses anything.
- **Bets,** with no commission: a Banker win with three cards totalling 7 pushes instead.

  | Bet | Wins when | Pays | House edge |
  |---|---|---|---|
  | **Player** | Player's total is higher | 1 to 1, push on a tie | 1.24% |
  | **Banker** | Banker's total is higher | 1 to 1, push on a tie or a three-card Banker 7 | 1.02% |
  | **Tie** | The totals are equal | 8 to 1 | 14.36% |
  | **Player Pair** | Player's first two cards are the same rank | 11 to 1 | 10.36% |
  | **Banker Pair** | Banker's first two cards are the same rank | 11 to 1 | 10.36% |

  Player and Banker are $5 to $5,000; Tie and each Pair $5 to $500; at most $5,000 a round, whole dollars. The tests work every edge out exactly, by walking every deal of an eight-deck shoe.
- **A round:** chips go down while betting is open, against a 20 second clock that starts as it opens, as at Shoveltoss. The cards come out once everyone has pressed **Deal** (**Deal now** skips the wait for the others), or when the clock runs out, and every chip on the layout plays. The server draws the whole round at the deal but shows each card only as it turns: Player's two, then Banker's, then any third card, which comes out face down and turns after a pause. The result shows for 5 seconds, then betting opens again. Undo, Repeat, ×2 and Clear work as at roulette.
- **Money:** bets stay in your bankroll while you place them, leave it at the deal, and come back with winnings at the result. Leave mid-round and your bets ride and are paid. A restart refunds a round not yet decided.
- **The table:** the scoreboard and the players along the top: this shoe's last results, newest first (blue P, red B, green T, with a dot for a pair), with the count of each; press it for the whole bead road, six to a column. It clears at each shuffle. Then the felt with the shoe and both hands, each with its total, a third card lying sideways; then the layout, Player and Banker over the two Pairs either side of Tie.
- **Stats:** rounds, rounds you came out ahead on, your best round and your net, on your profile and the leaderboard's Baccarat view.

A preview with pretend players, for working on the design, is at `/baccarat-preview` in development (`?deal=natural`, `third` or `tie` deals that kind of round every time).

## House players

Six kinds bet in a style: Banker and Player loyalists, a streak chaser who presses while their side keeps winning, a chopper who bets against the last winner, a tie hunter and a pair dabbler. Their chips go down as soon as betting opens, but the cards never come out for NPCs alone. Every rule, with its numbers, is in [docs/npcs.md](../npcs.md#baccarat-npcs).

## The code

- `shared/baccarat.ts`: the drawing rules, judging a round, the bets and the bead road
- `server/baccarat/room.ts`: the table, the shoe and turning the cards; `server/baccarat/npc.ts`: its NPCs
- `src/games/baccarat.tsx` and `src/components/baccarat/` (the table, the dock and the preview)
- Tests: `test/baccarat.test.ts`
