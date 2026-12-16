# Craps: the plan

Part 5 of the casino, following `docs/casino-plan.md` (Hold'em was part 2, roulette part 4); its sections are numbered to match. Baccarat (`docs/baccarat-plan.md`) moves to part 6 and comes after this.

The lobby's fourth door. One person at a time is the **shooter** and throws two dice; everyone at the table bets on that throw and the ones after it, together, against the house. It's the loudest game in a real casino because the whole table wins at once when the shooter makes a point, and loses at once on a seven. That shared fortune, and the shooter being one of us rather than the dealer, is what makes it fit buddies.casino. It also has the most to learn of any game here, so the layout has to teach it (5.7).

Like `docs/casino-plan.md`, each phase below ships on its own, and nothing about the other games changes. *Built and released as 0.13.0* (`docs/games/craps.md`): the engine and its NPCs (`shared/craps.ts`, `server/craps/`, `test/craps.test.ts`; the NPCs' numbers are in `docs/npcs.md`), and the table, its door and its room (`src/components/craps/`, `src/games/craps.tsx`, with a preview at `/craps-preview` in development). Where the build differs from the plan below, the plan has been updated to match.

## 5.1 Decisions

Each has a recommendation. Change it before building if you'd rather go another way.

| Question | Recommendation |
|---|---|
| Game | **Bank craps,** as dealt in Las Vegas: everyone bets with the house, on any side, and the shooter is one of the players |
| The shooter | **The dice go round the table** clockwise, people and NPCs alike, and pass on when the shooter sevens out. You need a Pass or Don't Pass bet to shoot, and can choose to let the dice go by |
| Bets | **Pass and Don't Pass, Come and Don't Come, odds on all four, Place bets, the Field, Hardways and the one-roll bets** (5.2). Buy and lay bets, Big 6 and 8, the Horn, hop bets and the Fire bet come later (5.11) |
| Odds | **3-4-5x:** odds up to 3 times the line bet on 4 and 10, 4 times on 5 and 9, 5 times on 6 and 8, so a winning odds bet pays at most six times the line bet. Laying odds on the don't side up to 6 times the line bet |
| Field | **Pays double on 2 and triple on 12** (a 2.78% edge), the friendlier of the usual two |
| Whole dollars | Every payout stays in whole dollars, as at the other games. **Odds and Place bets go in the steps that pay whole dollars** (Place 6 in $6s, odds on 5 in $2s); the dock rounds a bet to the nearest step and the server refuses anything else |
| Limits | Line, Come, Place and Field bets: **$5** to **$1,000**. Hardways and one-roll bets: **$1** to **$100**. Odds up to 3-4-5x the bet they sit behind |
| Seats | **Six**, as at roulette and baccarat, so six chip colours stay easy to tell apart on a phone |
| Pace | **The shooter sets it:** betting is open between throws, and the shooter throws when ready, after a short pause for people to bet (5.3) |
| Working bets | **As in Vegas:** Place bets, Hardways and the odds on Come bets don't work on a come-out roll. Turning them on comes later |
| Hints | **No lightbulb.** Pressing any bet shows its edge, and the house rules say plainly which bets are good (the line bets with full odds) and which aren't (the one-roll bets) |
| Stacks | None at launch: bets come straight from your bankroll, as at roulette |
| Secret tables | The secret codes stay blackjack tables. A collected look can dress a craps table you open, as at every game |

## 5.2 Rules and payouts

- **The dice:** two, each from `crypto.randomInt(1, 7)`, drawn when the shooter lets go of them.
- **The come-out roll** starts a shooter's hand and follows every decided point. On a come-out, **7 or 11** win for Pass and lose for Don't Pass; **2, 3 or 12** ("craps") lose for Pass, and **2 or 3** win for Don't Pass while **12 pushes** it ("bar 12"). Any other total, **4, 5, 6, 8, 9 or 10**, becomes **the point**, and the puck turns ON over it.
- **With a point,** the shooter keeps throwing. **The point again** wins for Pass and loses for Don't Pass, and the next throw is a new come-out. **A 7** ("seven out") loses for Pass, wins for Don't Pass, and the dice go to the next shooter. Nothing else decides the line bets.
- **Come and Don't Come** work like Pass and Don't Pass, but start on whichever throw they're placed on, once a point is set. A Come bet's first throw decides it on 7, 11 or craps; anything else moves it onto that number, where it waits for the number again (win) or a 7 (lose).
- **Odds** sit behind a Pass, Don't Pass, Come or Don't Come bet once it has a number, and pay the true odds, so they have no house edge. Taking odds (on Pass and Come) pays 2:1 on 4 and 10, 3:2 on 5 and 9, 6:5 on 6 and 8. Laying odds (on Don't Pass and Don't Come) pays 1:2, 2:3 and 5:6. Odds can be added, cut or taken down at any time.
- **Place bets** back one number to come before a 7, any time, and can be taken down between throws.
- **The Field** is decided by the next throw: 3, 4, 9, 10 and 11 pay even money, 2 pays double, 12 triple, and 5, 6, 7 and 8 lose.
- **Hardways** back a number thrown as a pair (3 and 3 for a hard 6) before it's thrown any other way ("easy") or a 7.
- **One-roll bets** are decided by the next throw alone.
- **What stays up:** line bets with a point are a contract and can't come off; everything else can. A winning Place, Hardway, Field or one-roll bet stays up for the next throw and only the winnings are paid, as a casino does it; a losing one is swept.
- **Payouts and house edges,** exact for fair dice:

  | Bet | Wins when | Pays | House edge |
  |---|---|---|---|
  | **Pass** / **Come** | 7 or 11 first, or the number again before a 7 | 1:1 | 1.41% |
  | **Don't Pass** / **Don't Come** | 2 or 3 first, or a 7 before the number; 12 pushes | 1:1 | 1.36% |
  | **Odds** behind any of them | As the bet it sits behind | True odds (above) | 0% |
  | **Place 6** / **Place 8** | The number before a 7 | 7:6 | 1.52% |
  | **Place 5** / **Place 9** | The number before a 7 | 7:5 | 4.00% |
  | **Place 4** / **Place 10** | The number before a 7 | 9:5 | 6.67% |
  | **Field** | 2, 3, 4, 9, 10, 11 or 12 | 1:1, 2 pays 2:1, 12 pays 3:1 | 2.78% |
  | **Hard 6** / **Hard 8** | The pair before a 7 or the easy way | 9:1 | 9.09% |
  | **Hard 4** / **Hard 10** | The pair before a 7 or the easy way | 7:1 | 11.11% |
  | **Any 7** | 7 | 4:1 | 16.67% |
  | **Any craps** | 2, 3 or 12 | 7:1 | 11.11% |
  | **Aces** (2) / **Twelve** (12) | That total | 30:1 | 13.89% |
  | **Ace-deuce** (3) / **Yo** (11) | That total | 15:1 | 11.11% |
  | **Horn** | 2, 3, 11 or 12, a quarter of the bet on each (the others lose) | 27:4 on 2 or 12, 3:1 on 3 or 11 | 12.50% |
  | **C and E** | Any craps or 11, half the bet on each | 3:1 on craps, 7:1 on 11 | 11.11% |

  With full 3-4-5x odds, Pass comes to 0.37% of everything bet. `shared/craps.ts` keeps the bets, their payouts and steps, and a judge for a throw, and a test works every edge out exactly from the 36 ways two dice fall, as `shared/sidebets.ts` does for blackjack's side bets.

- **Steps that pay whole dollars:**

  | Bet | Steps of |
  |---|---|
  | Odds on 4 or 10 | $1 (lay in $2s) |
  | Odds on 5 or 9 | $2 (lay in $3s) |
  | Odds on 6 or 8 | $5 (lay in $6s) |
  | Place 4, 5, 9 or 10 | $5 |
  | Place 6 or 8 | $6 |

  Full odds on any line bet always fall on these steps (3-4-5x and 6x laid are chosen so they do), so the **Max odds** button never needs rounding.

## 5.3 A throw

Craps has no rounds: a shooter's hand runs as long as they keep from sevening out, which might be one throw or forty. The table loops through these phases on every throw:

| Phase | What happens | How long |
|---|---|---|
| **Betting** | People and NPCs put chips down, take them off and add odds. The shooter has the dice; their **Roll** button wakes after 3 seconds, so nobody is rushed. On a come-out, the shooter can't throw without a line bet | Until the shooter throws, at most 20 s after Roll wakes |
| **Throwing** | "Dice are out, no more bets." Bets placed since the last throw leave bankrolls, the dice are drawn, and they tumble across the felt. The view says the dice are rolling, but not how they'll land | About 1.5 s |
| **Result** | The dice settle and the stickman calls the throw ("Six, the hard way!"). Losing chips are swept, winnings paid, Come bets travel to their numbers, and the puck moves | About 3 s |

Then betting opens again.

- **The shooter's clock:** 20 seconds from when the Roll button wakes. If it runs out, the stickman throws for them so the table isn't held up (on a come-out, only if they've bet the line; otherwise the dice pass); twice in a row and the dice pass on. A shooter who leaves, switches **Shoot** off or is away on a come-out passes the dice. With a point on, the next shooter carries on with it, as at a casino.
- **An NPC shooter** bets the line if they need to, then throws 4 to 8 seconds after betting opens, or at once if every connected person has pressed **Ready** (a move only people send, meaning "done betting"). NPCs throw only while a person is connected.
- **Passing the dice:** the dice go to the next seat round that's connected and has **Shoot** on, and that shooter has their clock to bet the line. If nobody else can take them (someone alone who let them pass, say), nobody holds them until a person bets the line on a come-out or presses **Roll**. Nobody watching, nobody throws: the clock stops while no person at the table is connected.
- **Joining:** someone who sits down mid-hand bets straight away, and joins the shooting order after the current shooter.

## 5.4 Money

- **Stakes** leave your bankroll the moment they go down, as chips do on a real felt, since most bets stay up across many throws. They're counted in your wallet's `onTables`, as Hold'em chips are, so your total, profit, the leaderboard and buybacks at every table see them.
- **Taking bets down** returns them to your bankroll at once, except a line or Come bet with a number, which has to be decided first.
- **Leaving the table** takes down everything that can come down. Pass and Come bets on a number ride until decided and are paid to your wallet, as a roulette bet rides a spin you've left.
- **Restarts:** every bet on the table is refunded, whatever its state (the save doesn't keep them, and `reconcileChips` hands back what `onTables` says was on the felt), and the next throw is a new come-out with the seat after the last shooter. A shooter's hand can last many minutes, so this happens more often mid-hand than at the other games, but it's always fair to the player. A table closed for good hands back its felt too.
- **Stats** go in a new `games.craps` on the wallet: hands played (a shooter's hand you had money on), hands won (came out ahead), points you made as shooter, your longest hand as shooter, biggest single payout and net result. The profile shows them, and the leaderboard gains a craps view counted in hands.
- **Buybacks** work as at roulette: under $10 in total, counting chips on the table, and not while any of your bets are on the felt.

## 5.5 NPCs

They bet as soon as betting opens, and shoot when the dice come to them. Personalities, each with its own unit:

| Kind | How they bet |
|---|---|
| **Right bettor** | Pass, with full odds, every hand |
| **Dark side** | Don't Pass, laying full odds. Quiet when they win, since the table loses with them |
| **Come builder** | Pass with odds, then a Come bet with odds on each throw until two or three numbers are covered |
| **Six and eight** | Place 6 and 8 once the point is set, pressing them (doubling) after a hit now and then |
| **Iron cross** | Place 5, 6 and 8, plus the Field every throw, so only a 7 loses |
| **Hardway dreamer** | Pass, small odds, the Hardways, and a one-roll bet when they're shooting ("Yo for the shooter") |

Coming and going is the shared table's (`docs/npcs.md`), counted in shooters rather than throws: craps NPCs stay for 2 to 6 shooters, and never leave while they're shooting.

## 5.6 What's hidden

The dice are drawn when the shooter lets go, but every view sent while they're tumbling leaves them out; the client throws them with no destination, then eases them onto the faces drawn. A test reads every view sent during thousands of throws and checks none carries a die before it has landed. (There's nothing else to hide at craps: every bet is public, as on a real table.)

## 5.7 The table UI

- **The layout:** one end of a real craps table, since the two ends mirror each other. Across the top, the **point boxes**, 4, 5, SIX, 8, NINE, 10, where Place and Come bets sit and the puck marks the point. Then the **Come** area, the **Field**, and the **Don't Come** bar; along the bottom, the **Pass Line**, with the **Don't Pass** bar above it. The **proposition box** (Hardways and one-roll bets) sits in the middle of the table on a wide screen; on a phone, it's a drawer that opens from a **Props** tab, so the main layout keeps room for thumbs.
- **The puck:** OFF in the Don't Come bar on a come-out, ON on the point's box after it. The plainest way to show which phase you're in.
- **The dice:** thrown from the shooter's end, bouncing off the far end and coming to rest, where they stay until the next throw: in a tray above the felt, or (with **Dice across the felt** on in the table menu) across the layout itself, from the right-hand edge to the left, cleared away as betting opens. There's no drawn back wall; the far edge does its job. Their sound is a recording (`public/sounds/dice.mp3`), started so the clatter lands as the dice reach the far end; a synthesised throw stands in until it has loaded.
- **Throwing:** the dock's one main button depends on who has the dice: **Roll** for the shooter (counting down while it wakes, and asking for a line bet on a come-out), **Ready** when an NPC is shooting, and a note when a friend is. The throw is drawn on the server when you press it. The shooter can also flick the dice up the tray on a phone, or press **Space** on a computer.
- **Shoot:** a switch in the table menu, as Hold'em's Sit out is, so the dock keeps its room on a phone.
- **Placing chips:** pick a chip in the dock ($1, $5, $25, $100, $500), then tap a bet; the amount goes to the bet's next step (a $5 chip on Place 6 makes $6). Pressing a bet names it and shows what it pays and its edge ("Place 6 · pays 7 to 6 · 1.52% edge · in $6s"). Each point box has a Don't Come strip above its number and a Come strip below: a Come bet travels into its strip, and tapping the strip takes odds behind it. Line bets take odds in the box beside them; **Max odds** fills all of them. The eraser takes a bet down, if it can come down. **Undo** and **Clear** (everything that can come down) sit beside the main button.
- **Everyone's chips** sit in their seat's colour, stacked where several people back the same bet, using roulette's chip colours and stacking. Come bets slide from the Come area to their number when it's thrown, and odds sit offset on top of the bet they back, as a dealer stacks them.
- **The table's mood:** the stickman's call goes up on the felt after each throw. A made point gets a cheer and a glow on the box; a seven-out sweeps the layout. The shooter's seat on the rail shows the dice and a count of throws this hand, so a long hand is visible to everyone, and the table remembers its longest hand ("Best hand here: 31 throws, Sam").
- **Recent throws:** a strip of the last 20, each as its two dice, with sevens in red and points made marked.
- **Players:** a rail of seats as at roulette, each with its colour, total on the felt and how they've done this hand; your own win/loss tracker, by hand; reactions and quick chat in the table's corners.
- **Learning it:** the house rules in the craps room walk through a hand in four lines, and a first visit shows a one-line nudge on the Pass Line ("New to craps? Start here, and add odds once a point is set").

## 5.8 Saves

A craps table saves its code, look, listing, throw count, the last 20 throws, its longest hand and who sits where. Bets aren't saved, since a restart refunds them (5.4), and the shooting order starts again from the seat after the last shooter.

## 5.9 The code

- `shared/craps.ts`: the bets with their payouts, steps and limits, what's working on a come-out, judging a throw against every bet, and the stickman's calls. Shared so the client can explain a throw without the server, and test every edge.
- `server/craps/room.ts`: a `Table` subclass (`server/table.ts`), as `server/roulette/room.ts` is: betting and taking down, the shooter and the dice passing, the throw on timers, paying, `stakedFor`, saves, the view.
- `server/craps/npc.ts`: the six personalities, and NPCs as shooters.
- `src/games/craps.tsx` and `src/components/craps/`: the table, the layout, the dice, the props drawer and the dock, with a preview of pretend throws at `/craps-preview` in development, as roulette has.
- **Registering the game:** `GameKind` and `GAME_KINDS` (`shared/types.ts`), `OPEN_GAMES` and `openTable`/restore (`server/games.ts`), the lobby's `GAMES` and door art (`src/components/Lobby.tsx`, a felt with two dice), the top bar's bankroll (`src/main.tsx`), the leaderboard's views (`src/components/LeaderboardPage.tsx`) and the profile.
- **Protocol:** one message type, `{ t: 'craps'; move: CrapsMove }`: `bets` (some of your bets set to new amounts, 0 taking one down, all checked together), `clear`, `roll` and `shoot`. and `ready`, which hurries an NPC shooter.

## 5.10 Phases

| Phase | What ships | Done when |
|---|---|---|
| **5a. Engine** | `shared/craps.ts` and `server/craps/room.ts`: bets, steps and limits, the shooter, the throw, paying, timers, saves; no UI | Every bet's edge in 5.2 comes out of the 36 ways the dice fall; scripted hands settle every bet correctly, case by case; no chip is created or lost over many thousands of random throws with bets coming and going; no die shows early; saves come back and refund the felt |
| **5b. NPCs** | The six personalities, NPC shooting and seating | NPC-only tables run thousands of throws within the limits and steps; each personality covers what 5.5 says |
| **5c. UI** | The table for phone and desktop, the layout, the dice, the props drawer, the lobby door and room | A full session with friends and NPCs on phones, including someone who's never played |
| **5d. Polish and release** | Sounds, profile stats, the leaderboard's craps view, README | Released as **0.13.0** |

## 5.11 Later

- **More bets:** buy and lay bets, Big 6 and 8, the World, hop bets. (The Horn and C and E came soon after 0.13.0.)
- **The Fire bet:** a side bet paid by how many different points the shooter makes before sevening out. It rewards the long hand everyone's already cheering for.
- **Working on the come-out:** a switch to keep Place bets and Come odds working when a new come-out starts.
- **Press and regress:** one tap to double a Place bet after it hits, or to take it back to its first size.
- **Secret craps tables** with their own looks.

## Risks

- **Too much to learn.** Craps has more bets than every other game here put together, and a new player can't see where to start. The layout leads with the Pass Line, the props hide in a drawer on a phone, every bet explains itself when pressed, and the house rules teach a hand in four lines. Watch the first session with someone who's never played (5c).
- **The phone layout.** Six point boxes, the line bets, the Field, a props box and six players' chips is a lot for an upright phone. Sketch it before building it, as roulette's layout was.
- **One slow shooter holds up everyone.** The shooter's clock and the stickman throwing for them (5.3) keep it moving; passing the dice after two missed throws stops it happening twice.
- **Bets that last.** Unlike the other games, bets live across many throws, come and go between them, and change state (a Come bet moving to its number). That's where chips get lost. Invariant tests over thousands of random throws, with bets placed and taken down at random, are the defence (5a).
- **Giving the dice away early.** They exist on the server before they land. Nothing sent before then may carry them, and a test checks every view (5.6).
