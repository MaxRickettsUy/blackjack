# NPCs

House players, or NPCs, keep tables lively when friends aren't around. They sit down at busy times, play to a personality, and give their seat to a person the moment one needs it. This page describes how they work at both games, with the actual numbers, so they can be adjusted with care.

| Where | What it holds |
|---|---|
| `server/table.ts` | When NPCs come and go, for every game (`manageNpcs`, `addNpc`) |
| `server/npc.ts` | How busy the casino is, NPC names, and blackjack's personalities and play |
| `server/holdem/npc.ts` | Hold'em's personalities and poker brain |
| `shared/pokerOdds.ts` | The odds both use: starting-hand ranks and the chance of winning, plus the Hints toggle's advice |
| `server/holdem/room.ts` | How Hold'em NPCs buy chips, take their turn and leave |
| `test/holdem-npc.test.ts` | The poker brain's tests, including a measure of each personality |
| `server/roulette/npc.ts` | Roulette's personalities and how each bets |
| `test/roulette.test.ts` | Roulette's NPC tests, including how much of the wheel each personality covers |
| `server/craps/npc.ts` | Craps' personalities and what each bets |
| `server/craps/room.ts` | How craps NPCs bet before each throw, shoot when the dice come round, and buy more chips |
| `test/craps.test.ts` | Craps' NPC tests: each personality alone over thousands of throws, and a table of them with people |
| `server/shoveltoss/npc.ts` | Shoveltoss' personalities and what each bets |
| `test/shoveltoss.test.ts` | Shoveltoss' NPC tests: every kind's bets are within the rules, whatever its bankroll |
| `server/baccarat/npc.ts` | Baccarat's personalities and what each bets |
| `test/baccarat.test.ts` | Baccarat's NPC tests: every kind within the rules over thousands of rounds, and the streak chaser, chopper and tie hunter reading the scoreboard |

## Coming and going (every game)

### How busy the casino is

Busyness runs from 0 to 1 and follows the players' local time, taken from the browser of the person who joined most recently (UTC if it's unknown).

| Local time | Busyness |
|---|---|
| Midnight to 3am | 0.75 |
| 3am to 6am | 0.35 |
| 6am to 11am | 0.12 |
| 11am to 5pm | 0.35 |
| 5pm to 8pm | 0.55 |
| 8pm to midnight | 0.80 |

Weekends add 0.2, up to a maximum of 0.95. A weekend runs from Friday 5pm to Monday 3am.

### How many sit down

- **Open seats:** at **peak** busyness (0.8 or more) NPCs may take every seat. Below that, one seat always stays open for a person. Seats held by people, or promised to someone waiting, never count as open.
- **How many to aim for:** each open seat is filled with a chance equal to the busyness, so at 0.35 about a third of the open seats fill.
- **The first person at a quiet table** finds the whole target number already seated.
- **After that, at most one change per hand:**
  - Two short of the target or more: two arrive.
  - One short: one arrives half the time.
  - Over the target: one leaves 35% of the time.
- **Leaving on their own:** each NPC stays a set number of rounds (blackjack 6 to 30, Hold'em 10 to 39, roulette 8 to 30, craps 2 to 6 shooters' hands, Shoveltoss 8 to 30, baccarat 10 to 40) and then "cashes out" or "leaves the table".
- **Craps counts in hands, not throws:** NPCs arrive and leave only when a shooter's hand ends, never while they hold the dice, and the last person leaving takes them all, whatever they have on the felt.
- **Hold'em's floor:** a poker table always has at least **two** NPCs while a person is seated, whatever the hour, in whatever seats people (and anyone waiting for one) leave free. Five people leave room for one, six for none. One who leaves is replaced straight away, rather than drifting back in with the next hand. The floor is `npcFloor` in `server/table.ts`, set by `server/holdem/room.ts`; the other games have none.
- **Making room:** when people take seats, NPCs over the new limit "leave to make room", from the highest-numbered seat down.
- **The last person leaving** takes every NPC with them.

### Giving up a seat

When a person wants to sit at a full table:

- **Between hands:** an NPC who isn't in a hand gives up their seat at once. Failing that, a person who has been away gives theirs up, keeping their money.
- **Mid-hand, with every seat in play:** an NPC agrees to leave when the hand ends. The person waits on screen ("is waiting for a seat") and sits down as soon as it does.

### What they never do

- **Start a hand on their own.** A hand needs a connected person.
- **Count toward the lobby or the leaderboard.** The lobby lists them as a separate number, and they're never ranked.
- **Get saved.** New ones wander in when people come back after a restart.
- **Use anyone's wallet.** Each NPC has its own money, which is discarded when they leave.

Winning chips from NPCs adds money to the game. That's fine for play money, and it's why their skill is tuned to be beatable.

## Blackjack NPCs

Each one has a personality, chosen at random by weight, and a usual bet (their "unit"):

| Personality | Weight | Usual bet | How they bet | How they play | Insurance |
|---|---|---|---|---|---|
| **By the book** | 3 | $25 to $50 | Steady; doubles their bet 30% of the time after a win | Perfect basic strategy | Never |
| **Cautious** | 2 | $10 to $25 | Steady | Never risks a bust: stands on hard 12 or more, hits soft 17 or less, splits aces, doubles 11 against a dealer 9 or lower | Never |
| **Gambler** | 2 | $50 to $150 | Varies wildly (half to three times their unit), and bets 1.5 times as much after a loss | Splits almost every pair (tens 30% of the time, never fives), doubles 9 to 11, doubles soft 18 or less 60% of the time, hits to 16 and sometimes 17 | 60% of the time |
| **Plays like the dealer** | 1 | $25 | Steady | Hits below 17, stands on 17 or more, nothing fancy | 20% of the time |
| **Streaky** | 2 | $25 | Doubles their bet with each win in a row, up to eight times their unit | Basic strategy, with a slip 10% of the time | Never |

All of them:
- **Sit out rounds:** about 8% of rounds.
- **Keep to the table's limits:** bets are rounded to $5, at least the minimum, and never more than they can cover.
- **Buy $1,000 more** when they can't cover their usual bet or the table minimum.
- **Take their time:** they think for about a second (gamblers faster, cautious players slower) before each move.

**Side bets:** before each round an NPC may put $5, $10 or $25 on each side bet (Perfect Pairs, Lucky Ladies, Bust It), each with its own chance: gamblers 50%, streaky players 20%, dealer mimics 10%, book players 5% and cautious players 2% (`npcSides` in `server/npc.ts`). Bets they can't cover beside their main bet are dropped.

## Hold'em NPCs

### What they see

An NPC decides from exactly what a person in their seat would see, and nothing else:
- their own two cards and the board
- what calling costs, and the smallest and largest bet or raise allowed
- the highest bet this round, and the pot including this round's bets
- the big blind and their own stack
- how many players are still in the hand
- their position: 0 for the small blind, acting first after the flop, up to 1 for the button

They never see other players' cards, the deck, or what anyone else is about to do. `seenBy` in `server/holdem/room.ts` builds this view from the hand.

### Personalities

| Personality | Weight | Hands played | Raises | Aggression | Bluffing | Stubbornness | Slow-playing |
|---|---|---|---|---|---|---|---|
| **Rock**: waits for big hands | 2 | 14% | 7% | 0.25 | 0.02 | 0 | 0.10 |
| **Shark**: picks spots and bets hard | 2 | 22% | 17% | 0.75 | 0.12 | 0.03 | 0.20 |
| **Regular**: middle of the road | 3 | 28% | 13% | 0.45 | 0.07 | 0.08 | 0.10 |
| **Station**: calls far too often | 2 | 50% | 5% | 0.15 | 0.03 | 0.25 | 0 |
| **Maniac**: raises everything | 1 | 62% | 40% | 0.95 | 0.30 | 0.15 | 0 |

- **Hands played and raises** are the share of starting hands each is willing to play and to raise, before position adjusts them.
- **Aggression** (0 to 1) sets how readily they bet and raise instead of checking and calling, and how big they bet.
- **Bluffing** is how often they bet or raise without a strong hand.
- **Stubbornness** is how far below the right price they'll still call.
- **Slow-playing** is how often they check or just call with a monster, to trap.

Measured over 1,200 hands of six-handed play (the personalities test prints this on every run), the shares they actually play and raise before the flop are:

| Personality | Plays | Raises |
|---|---|---|
| Rock | about 12% | about 7% |
| Shark | about 23% | about 16% |
| Regular | about 30% | about 11% |
| Station | about 51% | about 5% |
| Maniac | about 60% | about 37% |

### Before the flop

**Ranking the hand:** an NPC first ranks their two cards with the **Chen formula**, a standard quick score.
- **Base score:** the higher card scores 10 for an ace, 8 for a king, 7 for a queen, 6 for a jack, and half its value otherwise.
- **Adjustments:** pairs double the score (at least 5), suited cards add 2, and gaps subtract (1 for one gap, 2 for two, 4 for three, 5 for more). Connected or one-gapped cards below a queen add 1.

That score becomes a **rank**: the share of all 1,326 starting hands that score better. Aces rank 0, and seven-deuce about 0.96.

**Position** widens or narrows everything below by a factor of 0.75 (first to act) up to 1.25 (the button).

**Facing no raise** (the price is at most the big blind):
- **Raise** when rank < raises × position. The raise is to 3 big blinds, plus up to half a big blind per opponent. **All in** instead if they're short: 12 big blinds or less, counting what it costs to call.
- **Call**, or check in the big blind, when rank < hands played × position.
- Otherwise **fold**, or check if it's free.

**Facing a raise:**
- **Re-raise** when rank < raises × 0.3: to three times the bet, or all in if short.
- **Call** when rank < hands played × 0.45 + stubbornness × 0.3, as long as the call costs no more than (0.25 + stubbornness) of their stack.
- **Call at any price** when rank < hands played × 0.2.
- Otherwise **fold**.

### After the flop

**Estimating the chance of winning:** an NPC deals out the rest of the board and random hands for each opponent (at least one) 220 times, scoring a tie as half a win. That gives their **chance of winning**.

Two more numbers feed the rules below:
- **Pot:** the pot counts as at least one big blind.
- **Bluffs:** they count fully against one opponent, half against more.

**No bet to face:**
- **Bet for value** when the chance of winning is above 0.62 − 0.12 × aggression. The bet is the pot × (0.5 + 0.35 × aggression): half the pot for a passive player, up to about 85% for a maniac. With a monster (above 0.85) they check instead with a chance equal to their slow-playing.
- **Bluff** half the pot with a chance of bluffing × the bluff factor.
- Otherwise **check**.

**Facing a bet:** the **price** of calling is the call ÷ (pot + call).
- **Raise** when the chance of winning is above 0.78 − 0.12 × aggression and raising is allowed. The raise goes to the current bet plus the pot × (0.6 + 0.4 × aggression). With a monster (above 0.85) they just call instead with a chance equal to their slow-playing.
- **Call** when chance of winning + stubbornness × 0.3 ≥ the price.
- **Bluff-raise** to the current bet plus the pot, with a chance of bluffing × 0.15 × the bluff factor.
- Otherwise **fold**.

### Sizes and calls

**Bet sizes:**
- Every bet or raise is rounded to the big blind and is never less than the smallest allowed.
- Anything at 90% of their stack or more goes **all in**.
- When raising isn't allowed, a planned raise becomes a call (or a check).

**Calls:** a call that costs everything they have is made as an all-in.

### At the table

**Chips:**
- An NPC sits down with a **full stack**, 100 big blinds, from their own money.
- When their own money runs short, it's topped up by $1,000.
- After any hand that leaves them under **20 big blinds**, they buy back up to a full stack ("bought more chips").

**Taking their turn:**
- They think for 0.9 to 2.2 seconds, plus up to 1.5 seconds more the bigger the call is against the pot. They have the same 20-second clock as anyone.
- **If the table ever refused an NPC's move,** they'd check (or fold) instead and the server would log an error, so the table never stalls. The tests check this never happens.

**Seating:** NPCs come and go by the shared rules above, including leaving when the last person does.

## Roulette NPCs

They put their chips down the moment betting opens, so they're on the layout before anyone presses Spin, and the wheel never goes for NPCs alone. Each one sits a spin out 8% of the time.

| Kind | Weight | Chip | How they bet |
|---|---|---|---|
| Colours | 3 | $10, $25, $50 or $100 | One even-money bet, flat: red or black 85% of the time, otherwise odd, even, 1–18 or 19–36 |
| Martingale | 2 | $5, $10 or $25 | Red, doubling after every loss and back to one chip after a win. A run their bankroll or the $5,000 limit can't follow starts over at one chip |
| Lucky numbers | 2 | $1, $5 or $10 | One chip straight up on each of three to five favourite numbers, the same every spin, and a second chip on one of them 30% of the time |
| Spreader | 2 | $1, $5 or $10 | Six to twelve chips spread over splits, streets, corners and six lines |
| Dozens | 2 | $10, $25 or $50 | Two of the three dozens (60% of the time) or two of the columns, sometimes two chips on one |

- **Bankroll:** they sit down with 30 to 80 times their chip, at least $50, and buy that much again once they can't cover one chip.
- **Within limits:** bets they can't cover are cut from the end until they can, so they never go over their bankroll or $5,000.

## Craps NPCs

Before every throw, each NPC says what it would like to change on the felt, and the table puts each change through exactly the checks a person's bets go through, one at a time. One it can't cover is left off; one the rules refuse is counted (`npcRefused`), and the tests require none. They buy more chips (40 to 100 times their unit, at least $200) once they're below four units with nothing on the felt.

| Kind | Weight | Unit | How they bet |
|---|---|---|---|
| Right bettor | 3 | $5, $10, $25 or $50 | Pass every come-out, then full 3-4-5x odds |
| Dark side | 1 | $5, $10 or $25 | Don't Pass every come-out, then lays full 6x odds |
| Come builder | 2 | $5, $10 or $15 | Pass with full odds, then a Come bet each throw until two or three numbers are covered (the Pass Line counts as one), with full odds on each |
| Six and eight | 2 | $6, $12, $18 or $30 | Place 6 and 8 once there's a point. After a hit, 35% of the time they press it (double it), up to four times their unit. The line only when shooting, at $5 |
| Iron cross | 1 | $5, $10 or $20 | Place 5 at their unit, Place 6 and 8 at the nearest $6 step to 1.2 units, and the Field every throw, so only a 7 loses. The line only when shooting, at $5 |
| Hardway dreamer | 2 | $5 or $10 | Pass with about one times odds, every Hardway at a fifth of their unit, and a Yo 40% of the time when shooting |

- **Sitting out:** a line bettor skips a come-out 8% of the time, unless they're shooting.
- **Shooting:** an NPC handed the dice on a come-out bets the line first (the table minimum, for the Place bettors). They throw 12 to 17 seconds after the Roll button wakes, so 15 to 20 seconds after betting opens, or at once when every person at the table has pressed **Ready**. They never throw with no person connected.

## Shoveltoss NPCs

As at roulette, they put their chips down the moment betting opens, and the shovel never goes up for NPCs alone. Each one sits a toss out 8% of the time.

| Kind | Weight | Unit | How they bet |
|---|---|---|---|
| Steady | 3 | $10, $25, $50 or $100 | In, every toss |
| Underdog | 2 | $10, $25 or $50 | Out 85% of the time, otherwise In |
| Stick chaser | 2 | $5 or $10 | $2 to $5 on Stick every toss, and their unit on In half the time |
| Dreamer | 2 | $5, $10 or $25 | $1 on Perfect stick every toss, with their unit on In (60%) or Out |
| Hunch | 2 | $10 or $25 | With the last landing 60% of the time (a stick counts as in), against it otherwise, and $1 on Stick after a stick |

- **Bankroll:** they sit down with 30 to 80 times their unit, to the nearest $5 and at least $50, and buy that much again once they can't cover their unit.
- **Within limits:** bets they can't cover are dropped, keeping In or Out first, so they never go over their bankroll or $5,000.

## Baccarat NPCs

As at Shoveltoss, they put their chips down the moment betting opens, and the cards never come out for NPCs alone. Each one sits a round out 8% of the time. The streak chaser and the chopper read this shoe's scoreboard, as real players do; neither does any better for it, since every round is independent.

| Kind | Weight | Unit | How they bet |
|---|---|---|---|
| Banker loyalist | 3 | $10, $25, $50 or $100 | Banker, every round |
| Player loyalist | 2 | $10, $25 or $50 | Player, every round |
| Streak chaser | 2 | $5, $10 or $25 | Whichever side won last (a tie doesn't count), doubling while that side keeps winning, up to eight times their unit, and back to their unit when it loses |
| Chopper | 2 | $10 or $25 | Against whichever side won last |
| Tie hunter | 1 | $10 or $25 | Banker, and $5 on Tie once there hasn't been one for 8 to 12 rounds |
| Pair dabbler | 1 | $10 or $25 | Banker (60%) or Player, and $5 on a Pair 30% of the time |

- **Bankroll:** they sit down with 30 to 80 times their unit, to the nearest $5 and at least $50, and buy that much again once they can't cover their unit.
- **Within limits:** bets they can't cover are dropped, keeping Banker or Player first, so they never go over their bankroll or $5,000.

## Adjusting them

- **To change a personality:** edit `KINDS` in `server/holdem/npc.ts` (Hold'em) or `server/npc.ts` (blackjack).
- **To change how they decide:** edit the rules in `preflop()` and `postflop()`, which are commented with the same rules as above.

**Then measure the result:**

```bash
npx tsx --test --test-name-pattern="personalities" test/holdem-npc.test.ts
```

That plays 1,200 hands between all five personalities and prints how often each plays and raises. It fails if the order changes: the rock must play fewest hands and the maniac most, and the maniac must raise most and the station least. `pnpm test` also checks that every NPC move is legal over 300 hands, and that a busy table plays 30 hands around one person without a refused move.

Update the tables on this page when the numbers change.

## Hints

The **Hints** toggle at a Hold'em table uses the same odds as the house players (`advise` in `shared/pokerOdds.ts`), played as a steady, tight-aggressive player with no bluffs or traps, so the advice can always be explained:

**Before the flop**, using the shark's ranges and position:
- **Facing no raise:** raise below rank 0.17 × position, call below 0.22 × position, otherwise fold (or check if it's free).
- **Facing a raise:** raise again below 0.02 (jacks or better, and ace-king suited), call below 0.1, otherwise fold.

**After the flop**, with the chance of winning from 400 deals:
- **Checked to you:** bet above 55%, about ¾ of the pot above 75% and half the pot otherwise. Otherwise check.
- **Facing a bet:** raise above 72%, call when the chance covers the price, otherwise fold.

`test/poker-hints.test.ts` checks the advice in set spots and that it's always a move you can make.
