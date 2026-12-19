# Craps

Bank craps for up to six, everyone betting with the house. The dice go round the table: each person (and NPC) takes a turn as the shooter, and the whole table wins together when a point is made. The plan, with every decision and its reasons, is [docs/craps-plan.md](../craps-plan.md).

- **A hand:** the shooter's first throw is the come-out. 7 or 11 wins for the Pass Line, 2, 3 or 12 loses; anything else becomes the point, and the puck goes ON over it. The shooter throws on until the point comes again (the Pass Line wins, and it's a new come-out) or a 7 does ("seven out": the line loses and the dice move to the next seat). With a point on, a shooter who leaves or passes the dice hands the point to the next shooter.
- **Bets:**

  | Bet | Wins when | Pays | House edge |
  |---|---|---|---|
  | **Pass** / **Come** | 7 or 11 first, or the number again before a 7 | 1:1 | 1.41% |
  | **Don't Pass** / **Don't Come** | 2 or 3 first, or a 7 before the number; 12 pushes | 1:1 | 1.36% |
  | **Odds** behind any of them | As the bet they back | True odds | 0% |
  | **Place 6 or 8** / **5 or 9** / **4 or 10** | The number before a 7 | 7:6 / 7:5 / 9:5 | 1.52% / 4% / 6.67% |
  | **Field** | 2, 3, 4, 9, 10, 11 or 12 | 1:1, 2 pays 2:1, 12 pays 3:1 | 2.78% |
  | **Hard 6 or 8** / **Hard 4 or 10** | The pair before a 7 or the easy way | 9:1 / 7:1 | 9.09% / 11.11% |
  | **Any 7**, **Any craps** | That throw | 4:1, 7:1 | 16.67%, 11.11% |
  | **Aces**, **Twelve** / **Ace-deuce**, **Yo** | That total | 30:1 / 15:1 | 13.89% / 11.11% |
  | **Horn** | 2, 3, 11 or 12 (a quarter on each) | 27:4 on 2 or 12, 3:1 on 3 or 11 | 12.5% |
  | **C and E** | Any craps or 11 (half on each) | 3:1 on craps, 7:1 on 11 | 11.11% |

  Odds are 3-4-5x (3 times the line bet on 4 and 10, 4 on 5 and 9, 5 on 6 and 8), and laid odds up to 6 times; with full odds, Pass comes to 0.37% of everything bet. Place bets, Hardways and odds on Come bets are off on a come-out. A winning bet stays up for the next throw except odds and Come bets, which come back with their winnings. Line, Come, Place and Field bets are $5 to $1,000; Hardways and one-roll bets $1 to $100 (the Horn in $4s and C and E in $2s, so they pay whole dollars). Every payout is whole dollars: odds and Place bets go in the steps that make it so (Place 6 in $6s, odds on 5 in $2s), and a chip tapped onto a bet goes to its next step. `shared/craps.ts` holds the rules, and its tests work every edge out exactly from the 36 ways two dice fall.
- **What can come off:** anything but a Pass Line bet with a point, or a Come bet on its number; Don't bets can only come down, not go up, once they have a number.
- **Throwing:** the shooter's Roll button wakes 3 seconds after betting opens, so everyone can bet, and needs a line bet on a come-out. Flick the dice up the tray on a phone, or press Space on a computer. Leave it for 20 seconds and the stickman throws for you; twice in a row and the dice pass. An NPC shooter throws 15 to 20 seconds after betting opens, or at once when every person has pressed **Ready**. Nobody throws while no person at the table is connected. **Shoot** in the table menu lets the dice pass you by.
- **Money:** a bet leaves your bankroll as it goes down, and sits on the felt until it's taken down, lost or paid; the top bar shows both ("$840 + $160 down"). Leave the table and what can come down comes back, while a Pass or Come bet on a number rides and pays your wallet. A restart, or a table closing, hands back everything on the felt.
- **The table:** the last 20 throws and the players along the top (the shooter ringed, with dice), the dice tray with the stickman's call, then the felt: the six point boxes (each with a Don't Come strip above its number and a Come strip below, where Come bets travel and take odds), Come and Don't Come, the Field, Don't Pass and the Pass Line, each line bet with its odds beside it. The props (Hardways and one-roll bets) are a drawer on a phone and stand beside the felt on a wide screen. Pressing a bet names it with what it pays and its edge. After each throw, a line under the stickman's call says what it did to your bets ("Place 6 won $7. The Field lost $10. Come moved to 6."). Winnings fly from each bet to its owner, and the dice rattle and clatter as they're thrown (a recording, `public/sounds/dice.mp3`, timed to the throw). With **Dice across the felt** on in the table menu, the dice are thrown across the layout itself and come to rest on it until betting opens again.
- **Stats:** hands (a shooter's turn you had money on), hands won, points you made as shooter, your longest hand and your net, on your profile and the leaderboard's craps view. The table remembers its longest hand.

A preview with pretend players, for working on the design, is at `/craps-preview` in development.

## House players

Each bets in a style: a right bettor (Pass with full odds), the dark side (Don't Pass, laying odds), a come builder, six-and-eight Place bets pressed after hits, the iron cross, and a hardway dreamer. They take the dice in turn, come and go between shooters' hands, and never leave while shooting. Every rule, with its numbers, is in [docs/npcs.md](../npcs.md#craps-npcs).

## The code

- `shared/craps.ts`: the rules, every bet and its edge
- `server/craps/room.ts`: the table, the dice going round and the stickman; `server/craps/npc.ts`: its NPCs
- `src/games/craps.tsx` and `src/components/craps/` (the table, the felt, the dice, the dock, the room's rules and the preview)
- `public/sounds/dice.mp3`: the dice
- Tests: `test/craps.test.ts`
