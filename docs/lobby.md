# The lobby, profiles and the leaderboard

## Open tables

The entrance (`/`) has a door for each game, three across: Shoveltoss, Blackjack, Texas Hold'em, Baccarat, Roulette and Craps. Each door shows its stakes and, on a line of its own, how many people are playing it now; a wide door over them goes to the leaderboard, and below them you can join any table by its code. Each game has its own room, `/shoveltoss`, `/blackjack`, `/poker`, `/baccarat`, `/roulette` or `/craps`, with its house rules (at craps, Shoveltoss and baccarat, how a round goes, in a few lines), its public tables, and a panel to open your own (with stakes at poker, and a table look). The tables list shows who's there, how many seats a person could take (NPCs make way), and whether a hand is under way. A public table stays listed from the moment it's opened, empty or not, until it's forgotten after half an hour unused, so people find the tables already open rather than opening more; a full one drops off the list until a seat frees. Enter your name and tap Join. Leaving a table takes you back to that game's room. New tables are public; anyone seated can switch "Listed in the lobby" off in the table menu, and then only people with the code can join. Tables saved before this existed start private.

## Leaderboard and profiles

The all-time leaderboard is at `/leaderboard`, linked from the lobby and from the table menu's Games tab. It shows the top 50 by profit, with buyback winnings counted as money put in, plus your own position if you're further down. You need 20 hands to be ranked, so one lucky blackjack can't top it. NPCs aren't on it. It shows the name you last sat down with. It ranks everyone overall or for one game: blackjack's profit, or the net winnings at Hold'em, baccarat, roulette, craps or Shoveltoss, each needing 20 hands (or rounds, spins or tosses) of that game. Tap anyone on the leaderboard to see their profile at `/p/` and their player ID: their name, what they're up or down all time, how many secret tables they've found (not which), and their stats. Their bankroll stays private.

Your profile (and anyone's) shows a few numbers across everything (rounds played, best bankroll, buybacks), then a card for each game you've played, with what you're up or down at it: blackjack's hands, win rate and blackjacks; Hold'em's hands, pots won and biggest pot; baccarat's rounds, win rate and best round; roulette's spins, win rate and best spin; craps' hands, win rate, points made and longest roll; Shoveltoss's tosses, win rate and sticks hit.

## Icons and reactions

Pick an emoji to show beside your name, in the lobby or later from the table menu. It's remembered on your device and follows you to any table. The reaction button in the table's corner floats a quick 👍 👏 😂 😍 😮 😬 😭 😡 🔥 🎉 🤑 😤 or 💀 up from your seat for everyone, and the chat button beside it a few words ("wow", "let's go!", "cmon!", "&@#!", "omg", "insane", "okay", "rigged", "bang!"). Both come from fixed lists the server checks, and reactions are limited to a few a second.

## The code

- `src/components/Lobby.tsx`: the entrance, each game's door (`GAMES`) and room
- `src/components/LeaderboardPage.tsx`, `Profile.tsx` and `Stats.tsx`
- `server/wallets.ts`: the standings and everyone's stats
- `shared/emoji.ts`: the icons, reactions and quick chat lines
- `server/names.ts`: names that aren't allowed
- Tests: `test/leaderboard.test.ts`, `test/names.test.ts`
