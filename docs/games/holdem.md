# Texas Hold'em

No-limit Hold'em for up to six, at $1/$2 or $5/$10 blinds, chosen when you open the table.

- **Buying in:** sitting down brings up to 100 big blinds from your bankroll ($200 at $1/$2), or everything you have if that's less. Those chips stay on the table until you leave, when they go back to your bankroll; the top bar shows them against everything you have ("Chips $200 of $1,000"). Between hands you can top up to the most you can bring.
- **The rules:** the button moves each hand; heads-up, the button posts the small blind and acts first before the flop. A raise must be at least the size of the last bet or raise, and an all-in for less doesn't reopen the betting for anyone who has acted. Uncalled bets come back, side pots are made for every all-in, and split pots give the odd chip to the first winner left of the button. Every hand still in at showdown is shown.
- **The deal:** cards come off the deck one at a time, as a dealer pitches them: starting left of the button, round the table twice. Before the flop, the turn and the river the dealer burns a card under the deck, then deals the street face down and turns it over. Nobody's turn (or clock) starts until the last hole card has landed.
- **Clocks:** 25 seconds a turn (6 if you've disconnected), shown as a bar on your seat. Running out checks if you can and folds if you can't; two in a row and you're sitting out until you come back. You can sit out by choice from the menu.
- **What you see:** your own two cards and what you're holding ("Pair of jacks"); everyone else's stay face down until the showdown, and only your cards are ever sent to your browser.
- **Hints:** the same lightbulb as blackjack's, beside quick chat. On your turn it says what a sound, tight-aggressive player would do and why, and rings that button (and a bet size, when it suggests one): before the flop from where your starting hand ranks and your position ("A top 11% starting hand: raise."), after it from your chance of winning against the price of a call ("You win about 38% of the time against one player. Calling costs 20% of what you'd win: call."). It works from only your cards and the table, and never bluffs.
- **NPCs:** at busy times house players fill empty seats, each with a style: a rock who waits for big hands, a shark who picks spots and bets hard, a calling station, a maniac who raises everything, and regulars in between. They play from exactly what a person in their seat would see, bring their own chips, and give up their seat to people.
- **Restarts:** a hand in progress when the server restarts is void: everyone gets back the chips they had when it was dealt.

Every NPC rule, with its numbers, is in [docs/npcs.md](../npcs.md#holdem-npcs).

On a computer the table is an oval with your seat at the bottom; on a phone it's the same layout as blackjack's, with the board at the top. A preview of the table with sample hands, for working on its design, is at `/holdem` in development.

## The code

- `shared/poker.ts`: hand ranking, `shared/holdem.ts`: the view and moves both sides share, `shared/pokerOdds.ts`: starting-hand ranks and the chance of winning, for the NPCs and the hints
- `server/holdem/hand.ts`: one hand, from the blinds to the showdown, with side pots
- `server/holdem/room.ts`: the table: buying in, the button, clocks and sitting out
- `server/holdem/npc.ts`: the NPCs' personalities and poker brain ([docs/npcs.md](../npcs.md#holdem-npcs))
- `src/games/holdem.tsx` and `src/components/holdem/` (the table, the dock and a preview with sample hands at `/holdem` in development)
- Tests: `test/poker.test.ts`, `test/holdem-hand.test.ts`, `test/holdem-room.test.ts`, `test/holdem-npc.test.ts`, `test/poker-hints.test.ts`
