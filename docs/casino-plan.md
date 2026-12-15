# From blackjack to a casino: the plan

This plan turns BLKJK into **buddies.casino**: one site and one bankroll, with several games. Blackjack stays as it is, Texas Hold'em is the second game and roulette the third. It comes in four parts:

1. **The casino refactor:** make rooms, the protocol, saves and the client able to host more than one game, without changing how blackjack plays.
2. **Texas Hold'em:** a six-seat no-limit cash game, played with friends and NPCs.
3. **Collected table looks:** every card back you've found becomes a look for tables you open, at any game. It doesn't depend on the other two, so it can ship first, for blackjack.
4. **Roulette:** a single-zero wheel the whole table bets on together, with friends and NPCs.

Each phase below ends in something that can ship on its own, and blackjack keeps working throughout.

## Decisions to make first

Each of these has a recommendation. Change it before building if you'd rather go another way.

| Question | Recommendation |
|---|---|
| Stakes | Two blind levels at launch: **$1/$2** (buy in $80–$200) and **$5/$10** (buy in $400–$1,000). Both fit the $1,000 starting bankroll |
| Seats | **Six**, so the table fits a phone held upright |
| Buybacks and poker | Buybacks look at your bankroll **plus chips on poker tables**, so you can't sit $5,000 on a poker table and claim a buyback. Allow **one buyback per hour** to stop friends farming them by passing chips to each other (see "Chip dumping") |
| Leaderboard | Keep one **overall** leaderboard by profit, and add a **per-game** view with blackjack and poker results |
| Secret tables | Keep the six secret codes as blackjack tables. A back you've collected becomes a look for tables you open, at any game, poker included (Part 3). Poker-only secret codes, with new backs, can come later |
| Branding | The wordmark becomes **buddies.casino**. "BLKJK" becomes the blackjack room's name |
| Rake | **None.** Play money; the house takes nothing |

## Part 1: The casino refactor

The goal is the same blackjack, behind a structure that can host other games. No player should notice anything except the new lobby.

### 1.1 A shared base for every table (server)

`server/room.ts` (about 1,300 lines) mixes two kinds of code:

- **Things every table needs:** seats, connecting and disconnecting, away seats and freeing them, NPC seating, reactions and icons, listing in the lobby, visibility, theme and rules, and the broadcast loop.
- **Blackjack itself:** the shoe, bets, insurance, actions, the dealer and settling.

The refactor:

- **`server/table.ts`:** an abstract `Table` class with the shared parts. It works with a minimal `Seat` (token, name, wallet, seat number, sockets, `awaySince`, `npc`).
- **`server/blackjack/room.ts`:** `BlackjackRoom extends Table`, holding today's game logic.
- **`server/holdem/room.ts`:** the poker room, later.
- **What a game must provide:** `game` (its kind), `handle(token, msg)` for its own messages, `view(token)`, `snapshot()` and `static restore()`, and hooks such as `canLeave(token)` and `onSeatFreed(token)`.

Refactor in small steps, running a scripted blackjack round test after each one. The test can be built from the scratchpad simulations used so far, kept as `scripts/` or a test file. Moving code without changing behaviour is the whole job here.

### 1.2 Protocol

- **Shared messages stay as they are:** `join`, `leave`, `emoji`, `react`, `leaderboard`, `visibility`, and the buyback messages.
- **Blackjack's messages are unchanged** (`bet`, `ready`, `action`, `insurance`, `deal`, `rebet`, `stack`, `reload`), so old tabs keep working through a deploy.
- **Poker gets one message type:** `{ t: 'poker'; action: PokerAction }`, so its messages can't collide with blackjack's.
- **`join` gains `game?: GameKind`**, used only when creating a table. Joining by code goes to whatever game that table plays.
- **`TableView` becomes a union on `game`:** `BlackjackView | HoldemView`. The fields every table shares (code, players' names and icons, seats, log, theme, public, waiting) go in a `TableCommon` both extend.
- **The server routes messages** in `server/index.ts`: shared messages to the `Table`, game messages to the room, and a game message sent to the wrong kind of room is an error.

### 1.3 Table codes and addresses

- **One 4-letter code space for every game:** a code names exactly one table, and the table knows its game. `/t/CODE` keeps working for every table.
- **Permanent tables** (`PERMANENT_TABLES`) gain an optional game: `HOLD:holdem` or similar, defaulting to blackjack.

### 1.4 Saves

- `rooms.json` moves to **version 3**: each room snapshot carries `game`. A version-2 room without one is blackjack, so old saves load unchanged.
- **Wallets stay one per player across games.** `stats` stays blackjack's, and new fields are added beside it:
  - `games?: { holdem?: HoldemStats }`, holding hands played, hands won, showdowns won, biggest pot, and net result.
  - `onTables?: number`, the chips sitting on poker tables right now, so profit and the buyback check can count them.
- **Profit** becomes `bankroll + chips on tables − money put in`.

### 1.5 The client

- **App shell:** the top bar, menu (Table, Settings, Profile), reactions, unlock pop-up, buyback modal, connection handling and leave all become one shell.
- **Game components:** inside the shell, `table.game` picks the view: `BlackjackGame` (today's `Table`, `CompactTable` and `Dock`) or `HoldemGame`.
- **The menu** has three tabs. Games leads to the other games and the leaderboard. Settings keeps the shared parts, invite and listing, above this device's preferences. Each game adds its own section, such as table stacks for blackjack or rebuying chips for poker.

### 1.6 The casino floor (lobby)

- The landing page becomes a game picker: **Blackjack** and **Texas Hold'em** cards, each with its stakes and how many open tables and players it has.
- Choosing a game shows its open tables and a **New table** button. A poker table also asks for stakes.
- `GET /api/tables` gains `game` on each listing, so the lobby can group them.
- **Kept:** joining by code, the leaderboard and profile links, and the version footer.

### 1.7 Ship it

Phase 1 ships as **0.5.0**: blackjack plays exactly as before, inside the casino shell and lobby. Before releasing, play a full session on a phone and on desktop. Check a saved table from 0.4.0, a secret table with its unlock, stacks, buybacks, away seats and the domain hand-off.

## Part 2: Texas Hold'em

### 2.1 Rules

- **Format:** no-limit Hold'em, **six seats**, fixed blinds per table, no ante. The odd chip of a split pot goes to the first winner left of the button.
- **A hand:**
  1. The button moves.
  2. The blinds are posted.
  3. Two hole cards are dealt to each player.
  4. Preflop betting begins left of the big blind.
  5. The flop is dealt, followed by a betting round.
  6. The turn is dealt, followed by a betting round.
  7. The river is dealt, followed by a betting round.
  8. Showdown.

  Burn cards follow the real game; they're harmless and make the deal look right.
- **Betting:** the minimum bet is the big blind. A raise must be at least the size of the last bet or raise. An all-in short of a full raise doesn't reopen betting for players who've already acted. An uncalled bet is returned.
- **Heads-up:** the button posts the small blind, acts first preflop and last after.
- **Side pots** whenever someone is all-in for less. Each pot goes to the best hand among the players eligible for it.
- **Showdown:**
  - **Who shows first:** the last player to bet or raise on the river, or, if nobody did, the first player left of the button.
  - **Mucking:** at launch, every hand still in at showdown is shown. Letting losing hands muck comes later.
- **Joining:**
  - **Mid-hand:** a new player waits for the next hand, then either posts the big blind or waits until the big blind reaches them, whichever they choose.
  - **Sitting out:** your hands are dealt around you. Missed blinds are owed when you come back.

### 2.2 Money at the table

- **Buy-in:**
  - **Sitting down:** you take chips from your bankroll, between 40 and 100 big blinds.
  - **During a hand:** those chips are only on the table.
  - **Leaving:** whatever is left goes back to your bankroll.
- **Rebuying:** between hands, you can top back up to the maximum buy-in if you're below it.
- **Leaving mid-hand:** you fold, and your chips go back to your bankroll once the hand ends.
- **Restarts:** a hand in progress during a restart or deploy is voided. Each player gets back what they put in, so the save only needs everyone's chips and their bets in the current hand.
- **NPCs:** they buy in from their own bankroll each time they sit down. Beating NPCs creates money, which is fine for play money, and why NPC skill needs tuning.

### 2.3 Chip dumping

Poker lets two friends pass chips by one losing to the other on purpose. With free buybacks, that becomes a money machine: go broke, take a buyback, lose it to your friend, repeat. Mitigations, in order of value:

1. Buybacks count chips on tables (see 1.4), and allow **one per hour**.
2. Track and show **money received from buybacks** on profiles, which already happens through `granted`.
3. Later, if needed: flag accounts whose losses go mostly to one other player.

### 2.4 Timers and turns

- **Action timer:** 20 seconds a turn, shown as the existing progress bar around the seat. When time runs out, the player checks if they can, otherwise folds.
- **Timeouts:** two in a row sit you out.
- **Away players:** the existing away-seat rule frees the seat after five minutes away, returning your chips.
- **NPC pacing:** NPCs "think" for 1–4 seconds, longer for bigger decisions.

### 2.5 Hand evaluation

- **Our own 7-card evaluator** in `shared/poker.ts`, about 150 lines with no dependency. It's typed and shared, so the client can show "Two pair, kings and sevens".
- **Each hand gets a comparable rank:** its category plus kickers.
- **Testing it:**
  - **Every 5-card hand:** all 2,598,960 are enumerated, and the count in each category must match the known totals (1,302,540 high card … 40 straight flushes).
  - **Hand-written cases** for the tricky spots: wheel straights (A-2-3-4-5), flushes against straights on the same board, kickers, split pots, and the board playing.
- **Side pots get their own scripted tests:** three-way all-ins at different sizes, a folded player's chips in the pot, and odd chips.

### 2.6 NPCs

Each NPC gets a poker brain built from the existing personalities.

- **Preflop:** a hand chart by position, from tight to loose. Personality sets how wide they play (VPIP) and how often they raise.
- **After the flop:** estimate equity by simulating a few hundred random run-outs against random hands, then compare it to the pot odds. Raise with strength, call with odds, fold otherwise.
- **Personality knobs:** bluff rate, aggression, stubbornness (calling down), and sometimes slow-playing big hands.
- **Fair by construction:** an NPC decides from the same view a human gets, its own cards and the public ones, never anything hidden.
- **Seating:** NPCs come and go by time-zone busyness, as at blackjack, and give their seats to waiting humans.

### 2.7 Hidden information

- **Your view:** each player's view includes only their own hole cards, plus any cards turned face up at showdown.
- **What stays on the server:** the deck, burn cards and everyone else's hole cards.
- **Saves don't keep cards in play,** since hands in progress are voided (2.2).
- **A test** reads every view sent during scripted hands and checks for any card the receiver shouldn't see.

### 2.8 The table UI

- **Layout (decided; built in the `/holdem` development preview):**
  - **Desktop:** an oval table in the theme's felt, rail and trim. Six seats around it, with yours always at the bottom and the rest clockwise from you. Each seat has its name plate on the rail, hole cards inside it, chip stacks beside them, and its bet toward the pot. The deck, the five community cards and the pot sit in the middle.
  - **Phone:** blackjack's phone layout. The board and pot at the top, everyone else two to a row in order clockwise from you, and your seat at the bottom.
  - **The board:** cards land face down and turn over: the flop's three together, then the turn, then the river after a longer pause.
- **Your hand:** your two hole cards shown large, with what you're holding spelled out ("Pair of jacks"). Other players' cards show as card backs, in your chosen or the table's themed back.
- **Action bar:** **Fold**, **Check** or **Call $X**, and **Raise**. Raise has a slider and presets (½ pot, ¾ pot, pot, all-in) and confirms the amount.
- **Pre-actions** (check/fold, call any) come in a later polish pass.
- **Showdown:** the winning hand's five cards are highlighted. Chips slide to the winner, with the existing chip sounds.
- **Log:** a short hand history ("Sam raises to $30", "Flop: K♠ 7♦ 2♣").
- **Desktop and phone layouts,** like blackjack's `Table` and `CompactTable`.

### 2.9 Phases

| Phase | What ships | Done when |
|---|---|---|
| **2a. Engine** | `shared/poker.ts` (cards, evaluator) and `server/holdem/room.ts` (hand flow, betting, side pots, timers), but no UI | The evaluator matches known hand counts, side-pot tests pass, and scripted hands between bots run thousands of rounds without a chip appearing or vanishing |
| **2b. NPCs** | The poker brain and NPC seating | Bots-only tables play to sensible results; tight, loose and reckless NPCs differ measurably in hands played and raise rate |
| **2c. UI** | `HoldemGame` for phone and desktop, the lobby card, and the menu's poker section | A full session with friends and NPCs on phones |
| **2d. Polish and release** | Sounds, stats on the profile, per-game leaderboard view, README | Released as **0.6.0** |

### 2.10 Later

- Sit-and-go tournaments: six players, rising blinds, winner takes most.
- Letting losing hands muck at showdown, pre-action buttons, and time banks.
- Secret poker tables with themes, plus new card backs to collect.
- Dealer voicelines for both games (`docs/dealer-voice-script.md`).
- A third game; roulette is the cheapest.

## Part 3: Collected table looks

*Built as described below (README: "Secret tables and your collection").*

Finding a secret table adds its card back to your collection; this makes the collection something you use. **Every back you've found becomes a look you can put on tables you open**, at blackjack and, once it exists, at poker. It needs neither the refactor nor Hold'em, so it can ship first for blackjack, and the same picker appears when opening a poker table later.

### 3.1 How it plays

1. You find MEOW, and the cat card back joins your collection, as it does today.
2. When you **open a new table**, a **Table look** row appears: Classic, plus the backs you've collected, as small card-back tiles.
3. You pick the cat. Your new table gets the cat table's felt, rail, trim, card backs and felt slogan, under its own random code.
4. Friends you invite play on your cat table without having found MEOW themselves.

Backs you haven't found aren't named; a line like "4 more looks to find at secret tables" hints at them without spoiling anything.

### 3.2 What a look brings, and what it doesn't

| Brings | Doesn't bring |
|---|---|
| Felt, rail and trim colours | **Stakes:** a secret table's minimum (WEED's $420, XMAS's $25) stays with that table. Your table uses normal limits, or the blinds you pick at poker |
| Card backs for everyone at the table | **Secrecy:** your table can be listed in the lobby or kept private, like any other |
| The felt slogan ("Purrfect hands only"), with the stakes line at poker | **Unlocking:** sitting at a cat-themed table doesn't add the cat back to anyone's collection. Only finding the secret code does, so a friend's table can't hand out free unlocks |

### 3.3 Decisions

| Question | Decision |
|---|---|
| Who picks the look? | Whoever opens the table, when they open it. It's fixed for that table's life; there's no host who can change it later, since tables don't have owners |
| Spoilers | Accepted: people at a themed table see its card back before finding the secret themselves. It shows the secret tables exist and makes people want to find them. (If this ever bothers us, looks could be limited to private tables.) |
| The lobby | A public table with a look shows a generic **Themed table** tag in the open tables list, not the look's name, so the lobby doesn't name secrets for people who haven't found them |

### 3.4 Building it

- **Already in place:** wallets record collected backs (`backs`); tables carry a `theme` that drives every colour and card back on both games' tables; the Hold'em preview's Theme picker shows looks work on the oval.
- **Server:** opening a table accepts an optional `theme`, allowed only if the opener's wallet has collected it (every theme in development, for testing). A chosen theme is saved with the table so it survives a restart; today a table's theme comes only from its code. A table's minimum still comes from its code alone, so a look never changes the stakes.
- **Lobby:** the Table look row of tiles when opening a table, and the generic "Themed table" tag in the open tables list.
- **Profile:** a line under the collection: "Use any card back you've found as the look of a table you open."
- **Tests:** opening a table with an uncollected theme is refused; a chosen theme survives a restart; a looked table keeps normal limits; sitting at one unlocks nothing.

## Part 4: Roulette

The lobby's third door. Everyone at the table puts chips on one shared layout, the wheel spins once for all of them, and each person's chips are their own colour so you can see who backed what. It needs no cards, no turns and no hidden hands, which is why it's the cheapest game to add.

### 4.1 Decisions

| Question | Decision |
|---|---|
| Wheel | **European, single zero:** 37 pockets, a 2.7% house edge |
| Bets | **The full layout:** every inside bet and every outside bet (4.2). French call bets (voisins, tiers, orphelins) come later |
| Pace | **Like blackjack:** betting stays open until every connected person has pressed **Spin**, or 20 seconds after the first one does |
| Seats | **Six**, as at poker, so six chip colours stay easy to tell apart on a phone |
| Limits | **$1** a spot at least, **$5,000** a spin at most, the same top limit as blackjack. A spot's chips are its own bet; there's no per-spot maximum below the spin's |
| Zero | Even-money bets **lose** on zero. No *la partage* or *en prison* at launch |
| Secret tables | The six secret codes stay blackjack tables. A collected look can dress a roulette table you open (Part 3) |
| Stacks | None at launch: bets come straight from your bankroll, as at blackjack without a table stack |

### 4.2 Rules and payouts

- **The wheel:** 0 to 36 in the European order (0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26). Red: 1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36.
- **The result** comes from `crypto.randomInt(37)`, drawn when the wheel starts spinning.
- **Bets,** with what each pays to one:

  | Bet | Covers | Pays | How many spots |
  |---|---|---|---|
  | Straight | One number, zero included | 35 | 37 |
  | Split | Two touching numbers, including 0-1, 0-2 and 0-3 | 17 | 60 |
  | Street | A row of three | 11 | 12 |
  | Trio | 0-1-2 or 0-2-3 | 11 | 2 |
  | Corner | Four numbers meeting at a point | 8 | 22 |
  | First four | 0, 1, 2 and 3 | 8 | 1 |
  | Six line | Two rows | 5 | 11 |
  | Dozen | 1–12, 13–24 or 25–36 | 2 | 3 |
  | Column | A column of twelve | 2 | 3 |
  | Even money | Red, black, odd, even, 1–18 or 19–36 | 1 | 6 |

- **Spots are named** so the protocol and saves can carry them: `n17`, `s14-17`, `st13`, `t0-1-2`, `c13-17` (by its lowest and highest numbers), `f`, `l13`, `d2`, `col3`, `red`, `black`, `odd`, `even`, `low`, `high`. `shared/roulette.ts` lists all 157 with the numbers each covers, and anything else is refused.

### 4.3 A spin

| Phase | What happens | How long |
|---|---|---|
| **Betting** | People and NPCs put chips on the layout. Pressing **Spin** marks you ready. The countdown starts with the first person ready, as at blackjack; the wheel goes early once every connected person is ready, or when someone ready presses **Spin now** | Up to 20 s |
| **Spinning** | "No more bets." Stakes leave bankrolls, the result is drawn, and the wheel and ball spin. The view says the wheel is spinning and when the ball lands, but not where | About 5 s |
| **Landed** | The number is revealed and the ball settles into its pocket. Losing chips are swept, winning spots are marked, and winnings are paid | About 6 s |

Then betting opens again. Bets come off the layout after every spin, and two buttons put them back:

- **Repeat** places last spin's bets again; **Double** places them twice over.
- **No Same bets button.** Blackjack's rebet has no button here: someone alone at a table would have the wheel go again and again by itself, and Repeat already puts last spin's bets back in one tap. (The server still accepts the `same` move, unused by the table.)

A person who leaves mid-spin keeps their bets riding and is paid when the ball lands. Someone who joins mid-spin bets on the next one.

### 4.4 Money

- **Stakes** stay in your bankroll while you place them and leave it when the wheel starts (`stakedFor` covers a spin in progress, so a restart mid-spin refunds every bet). A bet you can't cover when the wheel starts is dropped.
- **Payouts** return the stake plus the winnings to the bankroll.
- **Stats** go in `games.roulette`: spins played, spins won (came out ahead), biggest win, and net result, as Hold'em's do. The profile shows them, and the leaderboard gains a roulette view; blackjack's per-game profit becomes everything less Hold'em's and roulette's nets.
- **Buybacks** work as at blackjack: under $10 in total, and not while your chips are on a spinning wheel.

### 4.5 NPCs

They bet the moment betting opens, so their chips are down before anyone presses Spin. Personalities:

| Kind | How they bet |
|---|---|
| **Colours** | One even-money bet, flat, usually red or black |
| **Martingale** | Even money, doubling after every loss and back to one unit after a win, until the bet would pass their bankroll or the table limit |
| **Lucky numbers** | Straight up on the same three to five favourite numbers every spin, sometimes with their splits |
| **Spreader** | A dozen inside bets spread across the layout: corners, splits, streets |
| **Dozens** | Two dozens or two columns at once |

Coming and going is the shared table's (`docs/npcs.md`): roulette NPCs stay 8 to 30 spins.

### 4.6 What's hidden

The result is drawn when the wheel starts, but every view sent before the ball lands leaves it out; the client spins the wheel with no destination until the reveal, then eases the ball into its pocket. A test reads every view sent during spins and checks none carries the number early.

### 4.7 The table UI

- **The layout:** the 3-by-12 number grid, zero at one end, columns at the other, dozens and even-money bets alongside. It stands upright on a phone, twelve rows of three, and lies across a wide screen, zero on the left, once its space is at least 720 pixels wide and wider than it is tall. The recent numbers and the players sit above it. On a phone a small wheel sits by the numbers and a big one covers the layout while the ball rolls; on a wide screen the wheel stands at the end of the table beside zero, as at a casino, and spins there.
- **Placing chips:** choose a chip ($1, $5, $25, $100, $500) in the dock, then tap a spot. A number's middle is a straight bet, its edges are splits, its corners are corners and its outer edge a street or six line. The targets on edges and corners are drawn larger than the lines they sit on, so a thumb can hit them. Tapping a spot you've bet on with the eraser takes your chips off; **Undo** and **Clear** sit beside **Spin**.
- **Hovering or pressing** a spot highlights the numbers it covers, and shows what it pays.
- **Everyone's chips** sit on the layout in their seat's colour, stacked where several people back the same spot. The players' rail shows each person's colour, total bet and last result, wrapping onto a second line when six are seated on a phone.
- **Reactions and quick chat** sit in the layout's two blank corners, so they never cover a bet, and rise over the middle of the layout labelled with who sent them.
- **The wheel** spins on the felt while bets are closed, the ball drops into the pocket, and the winning number gets a marker on the layout until the next spin.
- **Recent numbers:** a strip of the last 20 results, red, black and green, as on a casino's board.
- **Sounds:** a recorded spin (`public/sounds/wheel.mp3`), the ball running, slowing and bouncing into its pocket, started with the wheel so its bounces fall on the ball's drop and faded once the ball settles, with a synthesised rumble and clatter until it has loaded; plus the existing chip sounds: a chip for each one placed or picked in the rack, the clear sound for Clear and the eraser, the riffle for Repeat and ×2, and the payout for a win.

### 4.8 Saves

A roulette table saves its code, look, listing, spin count, last 20 results and who sits where. Bets on the layout aren't saved: between spins they haven't left anyone's bankroll, and during a spin they're refunded.

### 4.9 Phases

| Phase | What ships | Done when |
|---|---|---|
| **4a. Engine** | `shared/roulette.ts` (the wheel, the 157 spots and payouts) and `server/roulette/room.ts` (betting, the spin, paying, timers, saves), but no UI | Every spot covers the right numbers and pays the right amount; a random spin's payouts match its expected value over many thousands of spins; no chip is created or lost; the result never shows early; saves come back |
| **4b. NPCs** | The five personalities and NPC seating | NPC-only spins run thousands of rounds within the limits; the personalities differ measurably in what they cover |
| **4c. UI** | `RouletteGame` for phone and desktop, the lobby door and room, and the menu's roulette section | A full session with friends and NPCs on phones |
| **4d. Polish and release** | Sounds, profile stats, the leaderboard's roulette view, README | Released as **0.11.0** |

### 4.10 Later

- French call bets on a racetrack: voisins du zéro, tiers, orphelins, and a number with its neighbours.
- *La partage* on zero.
- Secret roulette tables with their own looks.

## Risks

- **The refactor breaking blackjack.** Keep phase 1 behaviour-only, with the scripted blackjack tests run after every step.
- **Side pots and betting edge cases.** These are where poker engines go wrong. The plan is invariant tests (no chips created or lost, every pot paid to an eligible player) over thousands of random bot hands.
- **Slow tables.** One player taking their time holds up everyone else. Mitigated by the 20-second timer, sitting out after two timeouts, and NPCs filling seats.
- **Phone layout.** Six seats, five community cards and a raise slider make for a crowded small screen. Sketch it before building it.
- **Roulette's betting grid on a phone.** Splits and corners are thin targets under a thumb. Sketch the upright layout, with its larger edge and corner targets, before building the table (4.7).
- **Giving the number away early.** The result exists on the server before the ball lands. Nothing sent before the reveal may carry it, and a test checks every view (4.6).
