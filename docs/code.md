# How the code is organized

The server holds the only copy of every game. Browsers send what a player wants to do (a bet, a move, Deal) and draw the whole table the server sends back after every change. Nothing a player shouldn't see, such as a face-down card or where the ball will land, is sent until it's shown.

Each game's rules, table and screens sit in files of their own, under the game's name:

| Game | Rules both sides share | The server's table | The browser | Tests |
|---|---|---|---|---|
| [Blackjack](games/blackjack.md) | `shared/sidebets.ts`, `shared/strategy.ts` | `server/room.ts`, `server/cards.ts`, `server/rules.ts` | `src/games/blackjack.tsx`, `src/components/Table.tsx`, `CompactTable.tsx`, `Dock.tsx` | `blackjack`, `cards`, `sidebets` |
| [Texas Hold'em](games/holdem.md) | `shared/holdem.ts`, `shared/poker.ts`, `shared/pokerOdds.ts` | `server/holdem/` | `src/games/holdem.tsx`, `src/components/holdem/` | `holdem-*`, `poker`, `poker-hints` |
| [Baccarat](games/baccarat.md) | `shared/baccarat.ts` | `server/baccarat/` | `src/games/baccarat.tsx`, `src/components/baccarat/` | `baccarat` |
| [Roulette](games/roulette.md) | `shared/roulette.ts` | `server/roulette/` | `src/games/roulette.tsx`, `src/components/roulette/` | `roulette` |
| [Craps](games/craps.md) | `shared/craps.ts` | `server/craps/` | `src/games/craps.tsx`, `src/components/craps/` | `craps` |
| [Le Shoppe De Sloppe](games/slots.md) | `shared/slots.ts` | `server/slots/` | `src/games/slots.tsx`, `src/components/slots/` | `slots` |
| [Shoveltoss](games/shoveltoss.md) | `shared/shoveltoss.ts` | `server/shoveltoss/` | `src/games/shoveltoss.tsx`, `src/components/shoveltoss/` | `shoveltoss` |

Blackjack came first, so its files sit at the top of `server/` and `src/components/` rather than in a folder of its own. Slots has a room and a spin resolver, with independent human players. Each other server folder has a `room.ts` (the table) and an `npc.ts` (its house players); Hold'em adds `hand.ts`, one hand from the blinds to the showdown. Tests are `test/<name>.test.ts`.

## The server

- `server/index.ts`: the web server (Vite in development, the built `dist/` in production), the game socket, which hands each message to the table it's for, and saving to `rooms.json`.
- `server/table.ts`: what every game shares: seats, people coming and going, NPCs arriving and making way, the lobby listing, buybacks, clocks and sending the table out. Each game's table extends `Table` and fills in a few hooks: whether it's between hands, a new player or NPC, freeing a seat, someone leaving mid-hand.
- `server/games.ts`: which games exist and are open, opening and restoring a table of each, and the permanent tables.
- `server/wallets.ts`: everyone's bankroll, stats and collection, the usernames taken, and the leaderboard.
- `server/accounts.ts`: accounts (see [accounts-plan.md](accounts-plan.md)): username rules, password hashing, and the sign-up, login and password endpoints.
- `server/npc.ts`: how busy the casino is by the players' clocks, NPC names, and blackjack's personalities. Every game's NPCs are described in [npcs.md](npcs.md).
- `server/buyback.ts` and `server/weekly.ts`: the buyback mini games (and three a day) and the weekly game; `server/days.ts`: calendar days in a time zone, for both. `server/objectives.ts`: daily objectives' progress and pay (the list is `shared/objectives.ts`). `server/secrets.ts` and `server/gifts.ts`: the secret tables' codes and the Christmas gift. `server/names.ts`: names that aren't allowed.

## The browser

- `src/main.tsx`: the shell around every table (the top bar, the menu, the pop-ups) and the page routes, including the previews.
- `src/games/<game>.tsx`: each game's dock and menu sections, handed to the shell.
- `src/components/`: the lobby (`Lobby.tsx`, with every game's door in `GAMES`), the first visit's sign-up and welcome (`SignUp.tsx`, `Welcome.tsx`), the profile and leaderboard, and each game's table in its own folder.
- `src/net.ts`: the socket, reconnecting on its own. `src/sound.ts`: every game's sounds. `src/settings.ts`: the menu's Settings, per device. `src/dialogs.ts`: pop-ups take turns. `src/styles.css`: all the styles, with a section for each game.
- `shared/types.ts`: everything the server and browser send each other. `shared/looks.ts`: the table looks.

## Previews and stories

In development, each table has a preview with pretend players, for working on its design: `/holdem`, `/roulette-preview`, `/craps-preview`, `/shoveltoss-preview`, `/baccarat-preview` and `/slots-preview`. `/cards` shows every card face and back. `pnpm storybook` shows the components on their own, from the `*.stories.tsx` files beside them.

## Adding a game

Shoveltoss and baccarat were each added this way, so their commits are worked examples. A new game needs:

1. **Its rules** in `shared/<game>.ts`: the bets, payouts and limits, and the view and moves the server and browser share. Its tests work out each bet's edge.
2. **Its table** in `server/<game>/room.ts`, extending `Table`, and **its NPCs** in `server/<game>/npc.ts`, with a section in [npcs.md](npcs.md).
3. **Registering it:** `GameKind`, `GAME_KINDS`, its view in `TableView`, its stats and its message in `shared/types.ts`; opening and restoring it, and `OPEN_GAMES`, in `server/games.ts`; its message in `server/index.ts`; its stats in `server/wallets.ts`.
4. **Its screens:** `src/games/<game>.tsx` and `src/components/<game>/` (the table, the dock and a preview), the shell's branch and the preview's route in `src/main.tsx`, its sounds in `src/sound.ts` and its styles in `src/styles.css`.
5. **Around the casino:** its door and room in `src/components/Lobby.tsx` (the `GAMES` list and its door art), its stats in `Stats.tsx`, its view in `LeaderboardPage.tsx`, and sample stats in `src/components/samples.ts`.
6. **Its page** in `docs/games/`, linked from the README.
