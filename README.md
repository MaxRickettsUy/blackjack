# buddies.casino

Multiplayer casino games in the browser: blackjack, Texas Hold'em, baccarat, roulette, craps, slots and Shoveltoss, a game of our own. One person opens a table and shares the four-letter code or invite link. Friends sit down, and each plays from their own running bankroll, shared across every game.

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

## The games

| Game | | Rules, bets and how a round goes |
|---|---|---|
| Le Shoppe De Sloppe | Six-reel slots with cascading ingredients, free spins and a shared lounge | [docs/games/slots.md](docs/games/slots.md) |
| Shoveltoss | A game of our own: bet on how a shovel lands in a pit of dirt | [docs/games/shoveltoss.md](docs/games/shoveltoss.md) |
| Blackjack | Up to five against the dealer, with three side bets | [docs/games/blackjack.md](docs/games/blackjack.md) |
| Texas Hold'em | No-limit poker for up to six | [docs/games/holdem.md](docs/games/holdem.md) |
| Baccarat | Punto banco: back the Player or the Banker | [docs/games/baccarat.md](docs/games/baccarat.md) |
| Roulette | A single-zero wheel, the whole table on one layout | [docs/games/roulette.md](docs/games/roulette.md) |
| Craps | Bank craps, the dice going round the table | [docs/games/craps.md](docs/games/craps.md) |

## Around the tables

- [docs/lobby.md](docs/lobby.md): the entrance and each game's room, opening and listing tables, the leaderboard, profiles, global chat, icons and reactions
- [docs/money.md](docs/money.md): your bankroll, buybacks and table stacks
- [docs/secret-tables.md](docs/secret-tables.md): the secret tables, your collection of card backs, and table looks
- [docs/npcs.md](docs/npcs.md): the house players at the tables with NPCs, with every number. In short, they fill empty seats at busy times by the players' local clock, give a seat up the moment a person needs it, never start a hand on their own, play with their own money, are marked with a robot at the table, and aren't saved.

## For developers

- [docs/code.md](docs/code.md): how the code is organized, and what adding a game takes
- [docs/server.md](docs/server.md): saves, resetting everyone, permanent tables, deploys, and the server's limits and security
- [docs/custom-domain.md](docs/custom-domain.md): serving the game from your own domain
- How the casino was built, and the reasons behind each decision: [docs/casino-plan.md](docs/casino-plan.md), [docs/craps-plan.md](docs/craps-plan.md), [docs/shoveltoss-plan.md](docs/shoveltoss-plan.md) and [docs/baccarat-plan.md](docs/baccarat-plan.md)
