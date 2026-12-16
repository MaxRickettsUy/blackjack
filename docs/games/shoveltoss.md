# Shoveltoss

A game of our own, for up to six. The house throws a shovel over a pit of dirt, and everyone bets on how it lands, against the house, as at roulette. The plan, with every decision and its reasons, is [docs/shoveltoss-plan.md](../shoveltoss-plan.md).

- **The toss:** it lands out of the pit, in the pit, or stuck blade first in the dirt; a stick counts as in. Out of 200 results, 90 are out, 102 in, 7 a stick and 1 a perfect stick (dead upright), so a stick comes up 1 time in 25. The server draws one of the 200 as the shovel goes up and shows nobody until it's down.
- **Bets:**

  | Bet | Wins when | Pays | House edge |
  |---|---|---|---|
  | **In** | In the pit, stuck or not | 4 to 5 | 1% |
  | **Out** | Out of the pit | 6 to 5 | 1% |
  | **Stick** | A stick or a perfect stick | 23 to 1 | 4% |
  | **Perfect stick** | A perfect stick | 191 to 1 | 4% |

  In and Out go in $5 steps, $5 to $1,000; Stick and Perfect stick are $1 to $100. At most $5,000 a toss. A perfect stick pays Perfect stick, Stick and In at once. `shared/shoveltoss.ts` holds the rules, and its tests work every edge out from the 200 results.
- **A toss:** chips go down while betting is open, against a 20 second clock that starts as it opens, as the shooter's does at craps. The shovel goes up once everyone has pressed **Toss** (**Toss now** skips the wait for the others), or when the clock runs out, and every chip on the layout rides, Toss pressed or not. A clock that runs out with nothing down stops until someone bets. It's in the air for 2 seconds and on the ground for 6, then betting opens again. Undo, Repeat, ×2 and Clear work as at roulette.
- **Money:** bets stay in your bankroll while you place them, leave it as the shovel goes up, and come back with winnings when it lands. Leave mid-toss and your bets ride and are paid. A restart refunds a toss still in the air.
- **The table:** the last 20 landings and the players along the top, with how many sticks in the last 50; the pit, in 3D, under an evening sky, where the shovel tumbles high over the pit and comes down onto the grass beside it, flat on its floor, or blade first into it with dirt thrown up, a jolt and a wobble; then the four bets. The motion is scripted, not simulated, so it always lands as the server decided. three.js (about 150 kB compressed) is fetched only at a Shoveltoss table, and a device without WebGL gets a flat drawing of the pit instead (`src/components/shoveltoss/pitScene.ts`, `Pit3D.tsx`). Reduced motion shows the shovel where it lands, without the tumble. The lobby's door is a still of the same scene, made at `/shoveltoss-art` in development.
- **Stats:** tosses, tosses you came out ahead on, sticks you won a Stick bet on, and your net, on your profile and the leaderboard's Shoveltoss view.

A preview with pretend players, for working on the design, is at `/shoveltoss-preview` in development (`?land=stick` makes every toss land that way, and `?pit=flat` shows the flat pit).

## House players

Five kinds bet in a style: steady In bettors, an underdog who backs Out, a stick chaser, a dreamer with a dollar on Perfect stick, and one who plays a hunch off the last landing. Their chips go down as soon as betting opens, but the shovel never goes up for NPCs alone. Every rule, with its numbers, is in [docs/npcs.md](../npcs.md#shoveltoss-npcs).

## The code

- `shared/shoveltoss.ts`: the 200 results, the bets and their edges
- `server/shoveltoss/room.ts`: the table, `server/shoveltoss/npc.ts`: its NPCs
- `src/games/shoveltoss.tsx` and `src/components/shoveltoss/` (the table, the 3D pit in `pitScene.ts` and `Pit3D.tsx`, the dock, the preview, and the door's still at `/shoveltoss-art`)
- Tests: `test/shoveltoss.test.ts`
