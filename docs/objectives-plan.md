# Daily objectives: the plan

Three things to do each day, one easy, one medium and one hard, each paying out when it's done: $25, $100 and $250. They give people a reason to come back daily and to try the games they don't usually play.

Built: `shared/objectives.ts`, `server/objectives.ts`, `src/components/Objectives.tsx`, with each game reporting what happened as a round settles. Tested in `test/objectives.test.ts`, and on a real server (ten hands of Hold'em, and a dollar on every roulette number for a single-number hit).

## The decisions

| Question | Decision |
|---|---|
| How many | **Three a day:** easy ($25), medium ($100), hard ($250), so $375 for all three |
| Whose | **The same three for everyone,** so friends can compare and race. They're chosen from the date, so everyone's 20 December has the same three |
| When a day starts | **Midnight in your own time zone,** as buybacks do (`wallet.tz`). A round counts toward the day it ends in |
| Which games | **Three different games each day,** one for each objective, so every day sends you to three tables |
| The money | **Paid the moment an objective is done,** into your bankroll, with a note at the table. No claim button, so nothing is missed. Counted as money given, like buybacks and the weekly game, so it doesn't count as profit on the leaderboard |
| Unfinished objectives | **Gone at midnight.** Progress doesn't carry over |
| What counts | **Only your own rounds, with money of your own on them.** A round you sat out doesn't count, and nor do NPCs' |
| What's left out | **Totals of money bet** ("bet $1,000 today"): odds bets at craps have no house edge, so one could be cleared for nothing, and they'd push big bets on a $500 bankroll. **Anything that needs other real people,** and **anything rarer than about one try in 40** (the perfect stick, at 1 in 200) |

## The first set

One objective per game in each tier, so any day can pick three different games.

| Game | Easy ($25) | Medium ($100) | Hard ($250) |
|---|---|---|---|
| Blackjack | Play 20 hands | Get 2 blackjacks | Win 5 hands in a row (a push doesn't break the run, or add to it) |
| Hold'em | Play 10 hands | Win 3 pots | Win a pot at showdown with a flush or better |
| Roulette | Play 15 spins | Come out ahead on 5 spins | Hit a single number (a straight-up bet wins) |
| Baccarat | Play 15 hands | Win 3 Banker bets | Win a Tie bet |
| Craps | Bet through 2 shooters' hands | Win a Pass Line bet after a point is set | Win a hardway bet |
| Shoveltoss | Play 10 tosses | Win a Stick bet | Win 2 Stick bets |
| Slots | Play 20 spins | Come out ahead on 5 spins | Trigger a free-spin bonus |

Rough odds, to check the tiers against each other: a blackjack comes about 1 hand in 21, a Stick 1 toss in 25, a single number 1 spin in 37, a Tie about 1 hand in 10 (but it pays 8 to 1, so it's dear to chase), a hardway about 1 bet in 10. Each hard one should take most players about 45 minutes, with luck either way.

## How it works

**Choosing the day's three.** From the date alone (`2026-12-20`), with a fixed shuffle: one hard objective, then a medium one from another game, then an easy one from a third. Never the same hard objective two days running. The server works it out; nothing is stored for it.

**Counting.** Each game reports what happened in a round as it's settled: hands played, a blackjack, a pot won and with what, a straight-up win, a Tie win, a Pass Line win on a point, a hardway win, a Stick win. `server/objectives.ts` checks those against the day's three and adds to your progress. Most of what's needed is new: today's stats count hands and wins, but not doubles, side bets, which bet won or with what hand.

**Saved on the wallet.** `objectives: { day, progress: [n, n, n], done: [bool, bool, bool] }`. A new day (in your time zone) starts it over.

**Where you see them.**
- **The lobby:** a "Today" card with the three, a bar for each, and what each pays.
- **At the table:** in the menu, and a note the moment one is done ("Objective done: Win a Tie bet. +$250").
- **The profile:** how many you've done, all time.

The first-visit pop-ups (welcome, secret tables, the weekly game) don't change; objectives never pop up on their own.

## What it touches

- **Each of the six games:** report its events as each round settles. Small in each game, but in all six.
- **`server/objectives.ts`:** the objectives, choosing the day's three, counting, paying. Tests for the choice (three games, never the same hard one twice running), the day changing in different time zones, and each objective's counting.
- **Screens:** the lobby card, the table menu's section and the note, the profile's count.
- **Docs:** `docs/money.md` (where the money comes from), each game's page for what counts there.

## Open questions

- **Trips** (on the `trips` branch, not merged): if it's merged, do objectives count at a trip's tables too, and where does the money go? Probably to your bank, as other house money does in Free play, but that's for when Trips is decided.
- **Streaks across days** (finish all three for a week, a bonus): not now. It'd be easy to add once the daily three work.
