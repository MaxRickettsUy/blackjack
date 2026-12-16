# buddies.casino

Formerly BLKJK. Multiplayer casino games in the browser: blackjack, Texas Hold'em, baccarat, roulette, craps and Shoveltoss, a game of our own. One person opens a table and shares the four-letter code or invite link. Friends sit down, and each plays from their own running bankroll, shared across every game. How the casino was built, and what's next, is in `docs/casino-plan.md`, `docs/craps-plan.md`, `docs/shoveltoss-plan.md` and `docs/baccarat-plan.md`.

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:3100, with hot reload for the client
pnpm dev:inspect  # the same, but your turns never run out, for inspecting the UI
pnpm storybook    # http://localhost:6006: the client's components on their own (stories sit beside them as *.stories.tsx)
pnpm test         # the server's tests: every game's rules and money (craps' and baccarat's edges worked out exactly), NPCs, table codes, saves and the leaderboard
```

For production:

```bash
pnpm build
pnpm start        # serves dist/ and the game socket on $PORT (default 3100)
```

To play with friends on other networks, deploy it to any host that runs a long-lived Node process with WebSockets (Fly.io, Render, Railway, a VPS). Serverless hosts like Vercel won't work, because the table lives in the server's memory.

## How it plays

- 6-deck shoe, reshuffled once the cut card comes out (about 75% penetration)
- Dealer stands on all 17s and checks for blackjack under an ace or ten
- Blackjack pays 3 to 2, insurance pays 2 to 1
- Double on any two cards, including after a split. Split two cards of the same rank (a king splits only with a king, not a jack or a 10), up to four hands. Split aces get one card each
- Late surrender on your first two cards
- Bets run from $10 to $5,000. Everyone starts with $1,000; once your bankroll drops below $10 you play a buyback mini game for more

A round deals once every connected player has pressed **Deal me in**, or 20 seconds after the first one does. Anyone who hasn't bet by then sits that round out. You get 30 seconds per decision before you automatically stand.

### Side bets

Three optional side bets sit beside the main bet, each $5 to $100, as small circles around your wager. Tap one and the chips in the dock go onto it, and its whole pay table shows over your seat (on a phone, where your cards will land); tap your main circle to go back to the main bet. **Clear**, **×2** and the number keys work on whichever circle is chosen. Each is paid by its own table, whatever happens to the hand, and only plays alongside a main bet. **Same bet** puts them back down too.

| Side bet | Wins when | Pays | House edge |
|---|---|---|---|
| **Perfect Pairs** | Your first two cards are a pair | Mixed pair 6:1, coloured pair 12:1, perfect pair 25:1 | 6.1% |
| **Lucky Ladies** | Your first two cards total 20 (an ace and a nine count) | Any 20 4:1, suited 10:1, matched 25:1, two queens of hearts 200:1, or 1000:1 with a dealer blackjack | 17.6% |
| **Bust It** | The dealer busts | 3 cards 1:1, 4 cards 2:1, 5 cards 9:1, 6 cards 50:1, 7 cards 100:1, 8 or more 250:1 | 5.9% |

Perfect Pairs and Lucky Ladies are settled as soon as the dealer has checked for blackjack; Bust It when the dealer finishes. With Bust It down, the dealer plays out the hand even if every player is done. The edges are worked out exactly for this game's shoe and rules (`shared/sidebets.ts`).

Keyboard shortcuts: `1`–`5` add chips, `Backspace` clears your bet, `Enter` deals, and `H` `S` `D` `P` `R` hit, stand, double, split and surrender. Turn on hints with the lightbulb beside quick chat to see the basic-strategy play for each hand.

A row of dots tracks your last ten rounds since you sat down (green a win, red a loss, an empty ring a push): on a phone on your seat's top border, on a computer along your name plate. A seat that came out ahead glows green until the next round. Hold'em has the same tracker, by hand.

## Open tables

The entrance (`/`) has a door for each game, three across: Shoveltoss, Blackjack, Texas Hold'em, Baccarat, Roulette and Craps. Each door shows its stakes and, on a line of its own, how many people are playing it now; a wide door over them goes to the leaderboard, and below them you can join any table by its code. Each game has its own room, `/shoveltoss`, `/blackjack`, `/poker`, `/baccarat`, `/roulette` or `/craps`, with its house rules (at craps, Shoveltoss and baccarat, how a round goes, in a few lines), its public tables, and a panel to open your own (with stakes at poker, and a table look). The tables list shows who's there, how many seats a person could take (NPCs make way), and whether a hand is under way. A public table stays listed from the moment it's opened, empty or not, until it's forgotten after half an hour unused, so people find the tables already open rather than opening more; a full one drops off the list until a seat frees. Enter your name and tap Join. Leaving a table takes you back to that game's room. New tables are public; anyone seated can switch "Listed in the lobby" off in the table menu, and then only people with the code can join. Tables saved before this existed start private.

## Texas Hold'em

No-limit Hold'em for up to six, at $1/$2 or $5/$10 blinds, chosen when you open the table.

- **Buying in:** sitting down brings up to 100 big blinds from your bankroll ($200 at $1/$2), or everything you have if that's less. Those chips stay on the table until you leave, when they go back to your bankroll; the top bar shows them against everything you have ("Chips $200 of $1,000"). Between hands you can top up to the most you can bring.
- **The rules:** the button moves each hand; heads-up, the button posts the small blind and acts first before the flop. A raise must be at least the size of the last bet or raise, and an all-in for less doesn't reopen the betting for anyone who has acted. Uncalled bets come back, side pots are made for every all-in, and split pots give the odd chip to the first winner left of the button. Every hand still in at showdown is shown.
- **The deal:** cards come off the deck one at a time, as a dealer pitches them: starting left of the button, round the table twice. Before the flop, the turn and the river the dealer burns a card under the deck, then deals the street face down and turns it over. Nobody's turn (or clock) starts until the last hole card has landed.
- **Clocks:** 25 seconds a turn (6 if you've disconnected), shown as a bar on your seat. Running out checks if you can and folds if you can't; two in a row and you're sitting out until you come back. You can sit out by choice from the menu.
- **What you see:** your own two cards and what you're holding ("Pair of jacks"); everyone else's stay face down until the showdown, and only your cards are ever sent to your browser.
- **Hints:** the same lightbulb as blackjack's, beside quick chat. On your turn it says what a sound, tight-aggressive player would do and why, and rings that button (and a bet size, when it suggests one): before the flop from where your starting hand ranks and your position ("A top 11% starting hand: raise."), after it from your chance of winning against the price of a call ("You win about 38% of the time against one player. Calling costs 20% of what you'd win: call."). It works from only your cards and the table, and never bluffs.
- **NPCs:** at busy times house players fill empty seats, each with a style: a rock who waits for big hands, a shark who picks spots and bets hard, a calling station, a maniac who raises everything, and regulars in between. They play from exactly what a person in their seat would see, bring their own chips, and give up their seat to people.
- **Restarts:** a hand in progress when the server restarts is void: everyone gets back the chips they had when it was dealt.

On a computer the table is an oval with your seat at the bottom; on a phone it's the same layout as blackjack's, with the board at the top. A preview of the table with sample hands, for working on its design, is at `/holdem` in development.

## Roulette

A single-zero wheel for up to six, all betting on one layout. Everyone's chips are in their seat's colour, yours ringed in brass, so you can see who backed what.

- **Bets:** every bet on the layout. Inside: straight up (pays 35 to 1), splits (17), streets and the two trios with zero (11), corners and the first four (8), and six lines (5). Outside: dozens and columns (2), and red, black, odd, even, 1–18 and 19–36 (1 to 1). Even-money bets lose on zero. At least $1 a spot, at most $5,000 a spin.
- **Placing chips:** pick a chip ($1 to $500) and tap a spot. Splits, streets, corners and six lines sit on the lines between numbers, in targets wider than the lines. Pressing lights up the numbers a bet covers and names it above your finger ("Split 14–17 · pays 17 to 1"); slide to another spot before lifting to change your mind, or off the layout to cancel. The eraser takes your chips off a spot. **Undo**, **Clear**, **Repeat** (last spin's bets) and **×2** sit beside **Spin**.
- **The spin:** like blackjack's deal: once everyone connected has pressed Spin, or 20 seconds after the first, and **Spin now** skips the wait. Your chips stay in your bankroll until the wheel starts. The ball rolls for about five seconds; where it'll land is drawn as the wheel starts but sent to nobody until it lands. Then losing chips fade, winning spots glow, the number is marked, and winnings are paid. The number called beside the wheel has a ring: green if your bets came out ahead, red if behind, brass if you sat it out or broke even. After each spin the layout starts empty, and **Repeat** puts last spin's bets back in one tap.
- **Leaving and restarts:** leave mid-spin and your bets still ride and are paid. A spin cut off by a restart is refunded.
- **Layout:** it stands upright on a phone, and lies across the table, zero on the left, on a wide screen. The last 20 numbers run along the top. A preview with pretend players, for working on the design, is at `/roulette-preview` in development.

## Craps

Bank craps for up to six, everyone betting with the house. The dice go round the table: each person (and NPC) takes a turn as the shooter, and the whole table wins together when a point is made. The plan, with every decision and its reasons, is `docs/craps-plan.md`.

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
- **Throwing:** the shooter's Roll button wakes 3 seconds after betting opens, so everyone can bet, and needs a line bet on a come-out. Flick the dice up the tray on a phone, or press Space on a computer. Leave it for 20 seconds and the stickman throws for you; twice in a row and the dice pass. An NPC shooter throws 4 to 8 seconds after betting opens, or at once when every person has pressed **Ready**. Nobody throws while no person at the table is connected. **Shoot** in the table menu lets the dice pass you by.
- **Money:** a bet leaves your bankroll as it goes down, and sits on the felt until it's taken down, lost or paid; the top bar shows both ("$840 + $160 down"). Leave the table and what can come down comes back, while a Pass or Come bet on a number rides and pays your wallet. A restart, or a table closing, hands back everything on the felt.
- **The table:** the last 20 throws and the players along the top (the shooter ringed, with dice), the dice tray with the stickman's call, then the felt: the six point boxes (each with a Don't Come strip above its number and a Come strip below, where Come bets travel and take odds), Come and Don't Come, the Field, Don't Pass and the Pass Line, each line bet with its odds beside it. The props (Hardways and one-roll bets) are a drawer on a phone and stand beside the felt on a wide screen. Pressing a bet names it with what it pays and its edge. After each throw, a line under the stickman's call says what it did to your bets ("Place 6 won $7. The Field lost $10. Come moved to 6."). Winnings fly from each bet to its owner, and the dice rattle and clatter as they're thrown (a recording, `public/sounds/dice.mp3`, timed to the throw). With **Dice across the felt** on in the table menu, the dice are thrown across the layout itself and come to rest on it until betting opens again.
- **Stats:** hands (a shooter's turn you had money on), hands won, points you made as shooter, your longest hand and your net, on your profile and the leaderboard's craps view. The table remembers its longest hand.

A preview with pretend players, for working on the design, is at `/craps-preview` in development.

## Shoveltoss

A game of our own, for up to six. The house throws a shovel over a pit of dirt, and everyone bets on how it lands, against the house, as at roulette. The plan, with every decision and its reasons, is `docs/shoveltoss-plan.md`.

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

## Baccarat

Punto banco for up to six: the house deals a Player hand and a Banker hand by fixed rules, and everyone bets on which comes closer to 9, against the house. The plan, with every decision and its reasons, is `docs/baccarat-plan.md`.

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

## Buybacks

When your whole bankroll drops below $10, the lowest minimum of any table, you play a mini game for between $10 and $1,000: a prize wheel, a chip drop, a scratch card (click three of nine panels, keep the best) or high–low (each right guess climbs a prize ladder; cash out any time). The game is picked at random. The server decides or holds every result, a started game can't be rerolled by leaving it, and one left for 15 minutes pays what it had secured. Being short of a pricier table's minimum (say $300 at a $420 table) doesn't open a buyback: the controls send you to find a cheaper table instead. Older saves' rebuys still count as $1,000 put in.

## Table stacks

Under your money in the top bar, every game shows how you're doing at this table: Up, Down or Even since you sat down. It counts your profit, so money the house gives (buybacks, the daily game, rewards) doesn't show as a win, and a bet still in play counts as yours until it settles. Sitting down again starts it over.

To practise with less than your whole bankroll, pick a table stack in the menu's Settings tab: All (the default), $100, $250, $500 or $1,000. Your bets, doubles, splits and insurance are capped by the stack; wins and losses still come out of your bankroll, and the stack moves with them. When the stack can't cover the minimum, reload it from your bankroll. The top bar shows the stack and your whole bankroll; the leaderboard and profile always use whole bankrolls.

## Secret tables and your collection

Eight themed private tables exist only for people who know their codes, each with its own look: card back, felt and printing (`shared/looks.ts`). Only the server knows which code opens which look (`server/secrets.ts`): the site's code, styles and images name looks (holiday, cat), never codes, and the server sends you a code only for a table you've found, so a code can't be read out of the page. Your profile's hints for the rest come from a sorted list that can't be matched to the looks, and a test checks nothing the browser loads names a code. The first time you sit down at one, its card back is added to your collection and $1,000 to your bankroll (`FIND_REWARD`), with a pop-up. Like the daily game's winnings, the $1,000 counts as money given, not profit, so finding tables doesn't move you up the leaderboard. On Christmas Day 2026 the house gives everyone the Holiday table (XMAS): from that day on, in your own time zone, the next time you sit down anywhere you get its card back and the $1,000, as if you'd found it (`server/gifts.ts`). The Holiday table, and any table wearing its look, has snow falling over it. A three-step pop-up tells each new device about them once, after the welcome and before the daily game's offer: what they are, the hints on your profile, and the reward (`src/components/Secrets.tsx`; `?secrets` shows it again). Your profile, in the menu's Profile tab or on its own page from the lobby, shows your bankroll, stats and the card backs you've collected; ones you haven't found stay hidden as "Secret table".

Every card back you've found is also a **table look**: when you open a table of any game, pick one from the **Table look** row in the lobby, and your table wears that secret table's felt, rail, card backs and printing under its own code. A look brings none of the secret table's stakes or secrecy: your table keeps the normal limits, can be listed in the lobby (as a "Themed table", never by name), and sitting at it unlocks nothing, so friends still have to find the secret tables themselves. The server checks that you've collected a look before opening a table in it; development offers every look, for testing.

## Leaderboard

The all-time leaderboard is at `/leaderboard`, linked from the lobby and from the table menu's Games tab. It shows the top 50 by profit, with buyback winnings counted as money put in, plus your own position if you're further down. You need 20 hands to be ranked, so one lucky blackjack can't top it. NPCs aren't on it. It shows the name you last sat down with. It ranks everyone overall or for one game: blackjack's profit, or Hold'em's, roulette's or craps' net winnings, each needing 20 hands (or spins) of that game. Tap anyone on the leaderboard to see their profile at `/p/` and their player ID: their name, what they're up or down all time, how many secret tables they've found (not which), and their stats. Their bankroll stays private.

Your profile (and anyone's) shows a few numbers across everything (rounds played, best bankroll, buybacks), then a card for each game you've played, with what you're up or down at it: blackjack's hands, win rate and blackjacks; Hold'em's hands, pots won and biggest pot; roulette's spins, win rate and best spin; craps' hands, win rate, points made and longest roll.

## Icons and reactions

Pick an emoji to show beside your name, in the lobby or later from the table menu. It's remembered on your device and follows you to any table. The reaction button in the table's corner floats a quick 👍 👏 😂 😍 😮 😬 😭 😡 🔥 🎉 🤑 😤 or 💀 up from your seat for everyone, and the chat button beside it a few words ("wow", "let's go!", "cmon!", "&@#!", "omg", "insane", "okay", "rigged", "bang!"). Both come from fixed lists the server checks, and reactions are limited to a few a second.

## NPCs

House regulars fill empty seats at every game, in numbers that follow the players' local clock: few in the morning, more through the evening, busiest late at night and on weekends. At peak times they can fill every seat; otherwise one stays open. They give a seat up the moment a person needs it (between hands straight away, or at the end of a hand, with the newcomer waiting on screen), never start a hand on their own, and leave when the last person does. They're marked with a robot at the table, play with their own money rather than anyone's wallet, buy more chips when they run low, and aren't saved: new ones wander in when people come back.

- **At blackjack** each plays to a personality: by the book, cautious, a gambler, one who plays like the dealer, and a streaky bettor.
- **At Hold'em** there are always at least two whenever a person is seated (fewer only when people need the seats), and each has a style: a rock who waits for big hands, a shark who picks spots and bets hard, a calling station, a maniac who raises everything, and regulars in between. They play from exactly what a person in their seat would see: their starting hand's rank and their position before the flop, and their chance of winning against the price of a call after it.
- **At roulette** each bets in a style: one even-money bet on a colour, a martingale who doubles after every loss, lucky numbers straight up, a spreader across the inside bets, and two dozens or columns at a time. Their chips are down as soon as betting opens, but the wheel only spins for a person.
- **At craps** each bets in a style: a right bettor (Pass with full odds), the dark side (Don't Pass, laying odds), a come builder, six-and-eight Place bets pressed after hits, the iron cross, and a hardway dreamer. They take the dice in turn, come and go between shooters' hands, and never leave while shooting.

Every rule, with its numbers, and how to adjust and measure the personalities, is in [docs/npcs.md](docs/npcs.md).

## Bankrolls

Your browser keeps a random token in localStorage, and the server uses it to recognise you. Your bankroll, bet history and stats belong to that token, not to a table, so the same money follows you to any table you sit at. Close the tab or lose your connection and you'll come back to the same seat and bankroll; open the app again and it takes you back to the last table you were at.

The server saves every wallet and who sits at which table to `rooms.json` in `$DATA_DIR`, the Railway volume when one is attached, or `data/` otherwise, so a restart doesn't wipe anyone out. If the server restarts mid-hand, the money on the table goes back to each player. Someone who has been disconnected for five minutes loses their seat (not mid-hand) so it can go to someone else or an NPC; their bankroll is kept and coming back seats them again. Tables with nobody connected are forgotten after half an hour (permanent tables never are), and wallets nobody has used in 90 days are forgotten too.

To start everyone over (before a big release, say), set `RESET_SAVE` to a label such as `pre-1.0` and redeploy. On its next start the server moves the save aside as `rooms.before-pre-1.0-<date>.json` on the same volume and starts with no wallets and only the permanent tables: everyone gets a fresh $1,000, empty stats and an empty collection the next time they sit down. The label is kept in the new save, so later restarts don't reset again even if the variable stays set; a different label resets again. To undo it, stop the server and rename the backup to `rooms.json`.

The server caps itself so a script can't run it out of memory: at most 500 tables (an empty table quiet for 15 minutes makes way for a new one), 10,000 wallets (the longest-unused wallet not at a table makes way), 30 remembered players per table, and only the game's own pages may connect. Each address can open 5 tables a minute and 20 an hour, make 30 join attempts a minute and hold 20 connections, and each connection gets 10 joins a minute and 20 messages a second. None of this is felt in normal play.

Every answer carries the usual protective headers: no other site may show the casino in a frame (so a hidden click can't place a bet), addresses, which carry table codes, aren't sent to other sites, and production tells browsers to use HTTPS only. The production page has a content security policy that runs only the site's own scripts and lets the game socket reach only its own host, so a player's text that was somehow mishandled still couldn't run as code. A malformed address gets a 400, files are only served from the build, and a request that goes wrong answers with a 500 rather than stopping the server.

To serve the game from your own domain, see [docs/custom-domain.md](docs/custom-domain.md): with `CANONICAL_HOST` set (for example `CANONICAL_HOST=buddies.casino`), every other address hands players off to it with their bankroll and settings.

Railway deploys the `production` branch, and only a release moves it: publishing a GitHub release runs `.github/workflows/deploy-on-release.yml`, which points `production` at the release's commit. Pushes to `main` don't deploy, and pre-releases don't either. To roll back, run that workflow by hand (Actions → Deploy on release → Run workflow) with an older release's tag.

To keep a standing table with a code of your choosing, set `PERMANENT_TABLES` to one or more four-letter codes, comma-separated (for example `PERMANENT_TABLES=HOME`). Those tables are opened on startup and are never cleaned up, so `/t/HOME` always works. A code can name its game after a colon (`HOME:blackjack`, `POKR:holdem`, `SPIN:roulette` or `DICE:craps`); left out, it's blackjack. Malformed entries are skipped with a warning in the log.

## The code, by game

The server's shared table (`server/table.ts`) handles what every game needs: seats, people coming and going, NPCs, the lobby listing and buybacks. Each game builds on it: blackjack is `server/room.ts`, Hold'em `server/holdem/`, roulette `server/roulette/` and craps `server/craps/`. `server/games.ts` is where tables of each game are made and restored, and says which games are open. On the client, `src/main.tsx` is the shell around every table (top bar, menu, pop-ups), and each game supplies its table, dock and menu sections from `src/games/`. Development-only previews of the Hold'em table, with sample hands, and of the roulette and craps tables, with pretend players, are at `/holdem`, `/roulette-preview` and `/craps-preview`.

## Layout

```
server/
  index.ts   HTTP (Vite middleware in dev, static dist/ in prod), WebSocket, persistence
  room.ts    the table state machine: seating, betting, dealing, turns, settlement
  cards.ts   shoe and hand values
shared/
  types.ts   wire protocol; the server sends the full table state after every change
src/
  net.ts     socket connection with automatic reconnect
  strategy.ts basic strategy for the hints
  components/ Table (wide screens: the full felt, scaled to fit), CompactTable (phones),
             Card, Chip, Dock (your controls), Sidebar (a pull-up sheet below 961px), Lobby
```

The server holds the only copy of the game. Clients send intents (`bet`, `ready`, `action`, `insurance`) and render what comes back.
