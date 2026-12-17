# Bankrolls, buybacks and table stacks

## Your bankroll

Everyone starts with $500 (`STARTING_BANKROLL` in `shared/types.ts`), greeted by a pop-up the first time they come. Wallets from before 1.0 started with $1,000, and each one records what it started with, so profit stays right for both. NPCs sit down with $1,000 of their own (`NPC_BANKROLL`).

Your browser keeps a random token in localStorage, and the server uses it to recognise you. Your bankroll, bet history and stats belong to that token, not to a table, so the same money follows you to any table you sit at. Close the tab or lose your connection and you'll come back to the same seat and bankroll; open the app again and it takes you back to the last table you were at.

How the server saves it is in [docs/server.md](server.md).

## Buybacks

When your whole bankroll drops below $10, the lowest minimum of any table, you play a mini game for between $10 and $1,000: a prize wheel, a chip drop, a scratch card (click three of nine panels, keep the best) or high–low (each right guess climbs a prize ladder; cash out any time). The game is picked at random. The server decides or holds every result, a started game can't be rerolled by leaving it, and one left for 15 minutes pays what it had secured.

You get three buybacks a calendar day, in your own time zone (`BUYBACKS_PER_DAY`). One counts as it starts, so walking away from it doesn't give it back. Once you've had one, the button says how many are left today; after the third it says there are none until tomorrow, and the server refuses another. Until then, the weekly game or a secret table you haven't found is the way back. Being short of a pricier table's minimum (say $300 at a $420 table) doesn't open a buyback: the controls send you to find a cheaper table instead. Older saves' rebuys still count as $1,000 put in.

## The weekly game

Once a week, whatever your bankroll, one of the same mini games is on the house, for up to $1,000. It's offered when you come to the casino, on the lobby or straight back at your table. It comes back on the seventh calendar day after your last one, in your own time zone: played on a Tuesday evening, it's ready again from the next Tuesday. A new player's first comes a week after their welcome, which counts as that week's. Starting it uses up the week. Its winnings count as money given, not profit.

## Daily objectives

Three a day, the same for everyone: an easy one for $25, a medium one for $100 and a hard one for $250, each at a different game ("Play 10 hands of Hold'em", "Win a Stick bet at Shoveltoss", "Hit a single number at roulette"). The day is your own, from midnight in your time zone, as for buybacks, and what's unfinished at midnight is gone. Each pays the moment it's done, straight into your bankroll, with a note at the table, and counts as money given, so it isn't profit. Only your own rounds with money on them count. The full list and how a day's three are chosen are in `shared/objectives.ts`; the reasons are in [objectives-plan.md](objectives-plan.md).

## Table stacks

Under your money in the top bar, every game shows how you're doing at this table: Up, Down or Even since you sat down. It counts your profit, so money the house gives (buybacks, the weekly game, rewards) doesn't show as a win, and a bet still in play counts as yours until it settles. Sitting down again starts it over.

To practise with less than your whole bankroll, pick a table stack in the menu's Settings tab: All (the default), $100, $250, $500 or $1,000. Your bets, doubles, splits and insurance are capped by the stack; wins and losses still come out of your bankroll, and the stack moves with them. When the stack can't cover the minimum, reload it from your bankroll. The top bar shows the stack and your whole bankroll; the leaderboard and profile always use whole bankrolls.

## The code

- `server/wallets.ts`: wallets, bankrolls and stats
- `server/buyback.ts` and `shared/buyback.ts`: the buyback mini games, decided on the server; `src/components/Buyback.tsx` draws them
- `server/weekly.ts` and `src/components/Weekly.tsx`: the weekly game, the same mini games once a week
- `shared/objectives.ts` (the objectives and each day's three), `server/objectives.ts` (counting and paying) and `src/components/Objectives.tsx`: daily objectives; each game reports what happened as a round settles. Tests: `test/objectives.test.ts`
- Tests: `test/weekly.test.ts` (the weekly game, buybacks a day and the starting bankroll), `test/saves.test.ts`
