# Shoveltoss: the plan

Built: the game is live as the lobby's fifth door. What it does now is in the README's Shoveltoss section; this page keeps the decisions and their reasons.

Changed after launch: sticks felt too common and the game too kind to players, so sticks became half as likely (1 in 25, from 200 results) with Stick paying 23 to 1 and Perfect stick 191 to 1, keeping their 4% edge. (A $25 minimum on every bet was tried and taken out again.) The pace changed too: a 20 second clock from when betting opens, as at craps, and 2 seconds in the air. The tables below are as first planned.

Part 6 of the casino, following `docs/casino-plan.md` (Hold'em was part 2, roulette part 4) and `docs/craps-plan.md` (part 5); its sections are numbered to match. Baccarat (`docs/baccarat-plan.md`) moves to part 7.

The lobby's fifth door, and a game of our own. A shovel is tossed into the air over a pit of dirt, and it lands one of three ways: **out** of the pit, **in** the pit, or **stuck**, its blade in the dirt and the handle in the air. Everyone at the table bets on the same toss, against the house, as at roulette. It's quick to learn (three outcomes, four bets), each toss takes a few seconds, and the stick, rare enough to cheer for, is the moment the table waits for.

Like the other plans, each phase below ships on its own, and nothing about the other games changes.

## 6.1 Decisions

| Question | Decision |
|---|---|
| Outcomes | **Out, in, stick, and perfect stick** (a stick that lands dead upright). A stick, perfect or not, is in the pit, so it counts as **in** |
| The odds | **In is a slight favourite** (55%) over out (45%); a stick comes up 8% of the time, a perfect stick 1% (6.2) |
| Bets | **In, Out, Stick and Perfect stick** (6.2). Several can ride on one toss, and a perfect stick pays In, Stick and Perfect stick at once |
| House edge | **1% on In and Out**, about baccarat's Banker bet, and **4% on Stick and Perfect stick**, like most side bets |
| Whole dollars | Every payout stays in whole dollars, as at the other games. **In and Out go in $5s** (they pay 4 to 5 and 6 to 5); Stick and Perfect stick take any whole dollar |
| Limits | In and Out: **$5** to **$1,000**. Stick and Perfect stick: **$1** to **$100**. At most **$5,000** on one toss, as at roulette |
| Who tosses | **The house,** as roulette's dealer spins: no tosser to wait on. A tosser who goes round the table, as craps' shooter does, comes later (6.9) |
| Pace | **As at roulette:** the shovel goes up once everyone connected has pressed Toss, or 20 seconds after the first did, and **Toss now** skips the wait |
| Seats | **Six,** as at roulette and craps |
| Stacks | None: bets come straight from your bankroll, as at roulette |
| Looks | A collected look can dress a Shoveltoss table you open, as at every game. The secret tables stay blackjack |

## 6.2 The toss and the bets

The server draws each toss from 100 equally likely results (`randomInt(100)`), as roulette draws a pocket:

| Result | Out of 100 | Chance |
|---|---|---|
| Out of the pit | 45 | 45% |
| In the pit, lying flat | 47 | 47% |
| Stick, leaning | 7 | 7% |
| Perfect stick, upright | 1 | 1% |

| Bet | Wins on | Chance | Pays | Back for each $1 | House edge |
|---|---|---|---|---|---|
| **In** | In, stick or perfect stick | 55% | 4 to 5 | 0.55 × 1.8 = 0.99 | 1.0% |
| **Out** | Out | 45% | 6 to 5 | 0.45 × 2.2 = 0.99 | 1.0% |
| **Stick** | Stick or perfect stick | 8% | 11 to 1 | 0.08 × 12 = 0.96 | 4.0% |
| **Perfect stick** | Perfect stick | 1% | 95 to 1 | 0.01 × 96 = 0.96 | 4.0% |

- The favourite pays a little less and the underdog a little more: $5 on In wins $4, $5 on Out wins $6.
- In and Out can't pay even money with stick counting as in: In at even money would favour players (55% × 2 = 1.10), and Out at even money would carry a 10% edge.
- A perfect stick on $5 In, $5 Stick and $5 Perfect stick returns $9 + $60 + $480.
- A test works every edge out from the 100 results and the payouts, as craps' does from the 36 ways the dice fall.

## 6.3 A toss

1. **Betting:** chips go down on the four spots; Toss marks you ready.
2. **Tossing:** the shovel arcs up and comes down, about four seconds. The result is drawn as it goes up and sent to nobody until it lands, as at roulette.
3. **Landed:** the result is called (Out, In, Stick, Perfect stick!), winning bets are paid, losing chips are swept, and the result joins the strip of recent tosses along the top.
4. Back to betting, with the layout empty and **Repeat** to put last toss's bets back.

## 6.4 Money

Bets leave your bankroll when the shovel goes up and come back with winnings when it lands, as at roulette. A toss cut off by a restart is refunded (`stakedFor`). Leaving mid-toss, your bets still ride and are paid.

## 6.5 NPCs

House players sit down and bet as at roulette, each in their own way: one always backs In, one likes the underdog, one chases sticks, and one puts a dollar on Perfect stick every toss. Their numbers go in `docs/npcs.md`.

## 6.6 Stats and the leaderboard

Your profile gets a Shoveltoss card: tosses, how many you came out ahead on, sticks you had money on, and your net. The leaderboard gets a Shoveltoss view, ranked by net, needing 20 tosses.

## 6.7 The table UI

- **The pit:** a dirt pit on the felt, seen from the side, with the shovel resting by it between tosses.
- **The toss:** the shovel spins up out of view and comes down: tumbling past the pit for out, thudding flat into the dirt for in, or knifing in blade first for a stick, with a puff of dirt. A perfect stick lands dead upright and wobbles, with a bigger moment for the table.
- **The layout:** four big spots under the pit: In and Out side by side, Stick and Perfect stick under them, each showing what it pays. Chips and the dock work as at roulette.
- **Recent tosses** along the top, with how many sticks in the last 50.
- Reduced motion shows the result without the tumble.

## 6.8 The code

- `shared/shoveltoss.ts`: results, bets, payouts, limits, the view.
- `server/shoveltoss/room.ts`: the table, built on `Table` like roulette's.
- `src/components/shoveltoss/` and `src/games/shoveltoss.tsx`: the table, dock, door and room, with a preview at `/shoveltoss-preview` in development.
- `test/shoveltoss.test.ts`: the edges, a toss start to finish, money, restarts.

## 6.9 Later

- **A tosser** who goes round the table, as craps' shooter does, tossing when ready.
- **Streak bets:** a stick within the next five tosses, or two in a row.

## Risks

- **The animation carries the game.** Three outcomes are only exciting if the toss is fun to watch; it needs the most design time.
- **Sticks are streaky by chance.** At 8%, a table will sometimes go 40 tosses without one (about a 4% chance). That's real randomness, but the recent strip will make it look like a cold pit.
