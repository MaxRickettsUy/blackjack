# Blackjack

Up to five players against the dealer.

## How it plays

- 6-deck shoe, reshuffled once the cut card comes out (about 75% penetration)
- Dealer stands on all 17s and checks for blackjack under an ace or ten
- Blackjack pays 3 to 2, insurance pays 2 to 1
- Double on any two cards, including after a split. Split two cards of the same rank (a king splits only with a king, not a jack or a 10), up to four hands. Split aces get one card each
- Late surrender on your first two cards
- Bets run from $10 to $5,000. Everyone starts with $500; once your bankroll drops below $10 you play a buyback mini game for more, three a day

A round deals once every connected player has pressed **Deal me in**, or 20 seconds after the first one does. Anyone who hasn't bet by then sits that round out. You get 30 seconds per decision before you automatically stand.

## Side bets

Three optional side bets sit beside the main bet, each $5 to $100, as small circles around your wager. Tap one and the chips in the dock go onto it, and its whole pay table shows over your seat (on a phone, where your cards will land); tap your main circle to go back to the main bet. **Clear**, **×2** and the number keys work on whichever circle is chosen. Each is paid by its own table, whatever happens to the hand, and only plays alongside a main bet. **Same bet** puts them back down too.

| Side bet | Wins when | Pays | House edge |
|---|---|---|---|
| **Perfect Pairs** | Your first two cards are a pair | Mixed pair 6:1, coloured pair 12:1, perfect pair 25:1 | 6.1% |
| **Lucky Ladies** | Your first two cards total 20 (an ace and a nine count) | Any 20 4:1, suited 10:1, matched 25:1, two queens of hearts 200:1, or 1000:1 with a dealer blackjack | 17.6% |
| **Bust It** | The dealer busts | 3 cards 1:1, 4 cards 2:1, 5 cards 9:1, 6 cards 50:1, 7 cards 100:1, 8 or more 250:1 | 5.9% |

Perfect Pairs and Lucky Ladies are settled as soon as the dealer has checked for blackjack; Bust It when the dealer finishes. With Bust It down, the dealer plays out the hand even if every player is done. The edges are worked out exactly for this game's shoe and rules (`shared/sidebets.ts`).

Keyboard shortcuts: `1`–`5` add chips, `Backspace` clears your bet, `Enter` deals, and `H` `S` `D` `P` `R` hit, stand, double, split and surrender. Turn on hints with the lightbulb beside quick chat to see the basic-strategy play for each hand.

A row of dots tracks your last ten rounds since you sat down (green a win, red a loss, an empty ring a push): on a phone on your seat's top border, on a computer along your name plate. A seat that came out ahead glows green until the next round. Hold'em has the same tracker, by hand.

## House players

Each plays to a personality: by the book, cautious, a gambler, one who plays like the dealer, and a streaky bettor. Every rule, with its numbers, is in [docs/npcs.md](../npcs.md#blackjack-npcs).

## The code

- `server/rules.ts`: the decks, bet limits, seats and starting bankroll
- `server/room.ts`: the table: seating, betting, dealing, turns and settling, built on `server/table.ts`
- `server/cards.ts`: the shoe (baccarat deals from it too) and hand totals
- `server/npc.ts`: blackjack's NPC personalities and play, and NPC names and how busy the casino is, for every game
- `shared/sidebets.ts`: the side bets' pay tables, with their edges worked out exactly
- `shared/strategy.ts`: basic strategy, for the hints
- `src/games/blackjack.tsx`: the game's dock and menu sections for the shell in `src/main.tsx`
- `src/components/Table.tsx` (wide screens: the full felt, scaled to fit), `CompactTable.tsx` (phones), `Dock.tsx` (your controls) and `Card.tsx` (every card, at every game)
- Tests: `test/blackjack.test.ts`, `test/cards.test.ts`, `test/sidebets.test.ts`
- Blackjack came first, so its files sit at the top of `server/` and `src/components/` rather than in folders of their own like the other games'.
