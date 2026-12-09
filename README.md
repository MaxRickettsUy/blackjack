# BLKJK

Multiplayer card games in the browser, starting with blackjack. One person opens a table and shares the four-letter code or invite link. Up to five friends sit down, and each plays from their own running bankroll. Texas Hold'em is on the way: the plan is in `docs/casino-plan.md`.

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:3100, with hot reload for the client
pnpm dev:inspect  # the same, but your turns never run out, for inspecting the UI
pnpm test         # the server's tests: blackjack's rules and money, table codes, and saves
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
- Double on any two cards, including after a split. Split up to four hands. Split aces get one card each
- Late surrender on your first two cards
- Bets run from $10 to $5,000. Everyone starts with $1,000; once your bankroll drops below $10 you play a buyback mini game for more

A round deals once every connected player has pressed **Deal me in**, or 20 seconds after the first one does. Anyone who hasn't bet by then sits that round out. You get 30 seconds per decision before you automatically stand.

Keyboard shortcuts: `1`–`5` add chips, `Backspace` clears your bet, `Enter` deals, and `H` `S` `D` `P` `R` hit, stand, double, split and surrender. Turn on **Strategy hints** to see the basic-strategy play for each hand.

## Open tables

The landing page starts with the games: Blackjack, and Texas Hold'em marked "Coming soon" until it opens. Pick one, and the page lists that game's public tables with people at them: who's there, how many seats a person could take (NPCs make way), and whether a hand is under way. Enter your name and tap Join. New tables are public; anyone seated can switch "Listed in the lobby" off in the table menu, and then only people with the code can join. Tables saved before this existed start private.

## Buybacks

When your whole bankroll drops below $10, the lowest minimum of any table, you play a mini game for between $10 and $1,000: a prize wheel, a chip drop, a scratch card (click three of nine panels, keep the best) or high–low (each right guess climbs a prize ladder; cash out any time). The game is picked at random. The server decides or holds every result, a started game can't be rerolled by leaving it, and one left for 15 minutes pays what it had secured. Being short of a pricier table's minimum (say $300 at a $420 table) doesn't open a buyback: the controls send you to find a cheaper table instead. Older saves' rebuys still count as $1,000 put in.

## Table stacks

To practise with less than your whole bankroll, pick a table stack in the menu's Table tab: All (the default), $100, $250, $500 or $1,000. Your bets, doubles, splits and insurance are capped by the stack; wins and losses still come out of your bankroll, and the stack moves with them. When the stack can't cover the minimum, reload it from your bankroll. The top bar shows the stack and your whole bankroll; the Bankrolls panel, leaderboard and profile always use whole bankrolls.

## Secret tables and your collection

Six themed private tables exist only for people who know their codes, each with its own card back, felt and printing (see `shared/themes.ts`). The first time you sit down at one, its card back is added to your collection with a reward pop-up. Your profile, in the menu's Profile tab or on its own page from the lobby, shows your bankroll, stats and the card backs you've collected; ones you haven't found stay hidden as "Secret table".

## Leaderboard

The table menu has an all-time leaderboard across every table: the top 10 by profit, with buyback winnings counted as money put in, plus your own position if you're further down. You need 20 hands to be ranked, so one lucky blackjack can't top it. NPCs aren't on it. It shows the name you last sat down with. The full top 50 is at `/leaderboard`, linked from the lobby and the menu.

## Icons and reactions

Pick an emoji to show beside your name, in the lobby or later from the table menu. It's remembered on your device and follows you to any table. The reaction button in the table's corner floats a quick 👍 👏 😂 😮 😬 😭 🔥 or 🎉 up from your seat for everyone. Both come from fixed lists the server checks, and reactions are limited to a few a second.

## NPCs

House regulars drift in and out of tables between rounds, in random numbers that follow the players' local clock: few in the morning, more through the evening, busiest late at night and on weekends. At peak times (8pm to 3am, and weekend evenings) they can fill every seat; otherwise they leave one open. They give a seat up the moment a person needs it: between hands straight away, or mid-hand at the end of that hand, with the newcomer waiting on screen. A table with no NPCs fills up as soon as betting opens, and they leave when the last person does. Each plays to a personality: by the book, cautious, a gambler, one who plays like the dealer, and a streaky bettor. They have their own bankrolls, buy more chips when they run low, never start a round on their own, and are marked **NPC** at the table. They aren't saved: new ones wander in when people come back.

## Bankrolls

Your browser keeps a random token in localStorage, and the server uses it to recognise you. Your bankroll, bet history and stats belong to that token, not to a table, so the same money follows you to any table you sit at. Close the tab or lose your connection and you'll come back to the same seat and bankroll; open the app again and it takes you back to the last table you were at.

The server saves every wallet and who sits at which table to `rooms.json` in `$DATA_DIR`, the Railway volume when one is attached, or `data/` otherwise, so a restart doesn't wipe anyone out. If the server restarts mid-hand, the money on the table goes back to each player. Someone who has been disconnected for five minutes loses their seat (not mid-hand) so it can go to someone else or an NPC; their bankroll is kept and coming back seats them again. Tables with nobody connected are forgotten after six hours, and wallets nobody has used in 90 days are forgotten too.

The server caps itself so a script can't run it out of memory: at most 500 tables (an empty table quiet for 15 minutes makes way for a new one), 10,000 wallets (the longest-unused wallet not at a table makes way), 30 remembered players per table, and only the game's own pages may connect. Each address can open 5 tables a minute and 20 an hour, make 30 join attempts a minute and hold 20 connections, and each connection gets 10 joins a minute and 20 messages a second. None of this is felt in normal play.

To serve the game from your own domain, see [docs/custom-domain.md](docs/custom-domain.md): with `CANONICAL_HOST` set (for example `CANONICAL_HOST=buddies.casino`), every other address hands players off to it with their bankroll and settings.

To keep a standing table with a code of your choosing, set `PERMANENT_TABLES` to one or more four-letter codes, comma-separated (for example `PERMANENT_TABLES=HOME`). Those tables are opened on startup and are never cleaned up, so `/t/HOME` always works. A code can name its game after a colon (`HOME:blackjack`); left out, it's blackjack. Texas Hold'em tables (`POKR:holdem`) will work once Hold'em opens; until then they're skipped with a warning in the log, as are malformed entries.

## The code, by game

The server's shared table (`server/table.ts`) handles what every game needs: seats, people coming and going, NPCs, the lobby listing, the log and buybacks. Each game builds on it: blackjack is `server/room.ts`. `server/games.ts` is where tables of each game are made and restored, and says which games are open. On the client, `src/main.tsx` is the shell around every table (top bar, menu, pop-ups), and each game supplies its table, dock and menu sections from `src/games/`. A development-only preview of the Hold'em table, with sample hands, is at `/holdem`.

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
