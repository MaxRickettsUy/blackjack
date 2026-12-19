# The lobby, profiles and the leaderboard

## Open tables

The entrance (`/`) has a door for each game, three across: Shoveltoss, Blackjack, Texas Hold'em, Baccarat, Roulette and Craps. Each door shows its stakes and, on a line of its own, how many people are playing it now; two square doors over them go to the leaderboard and, beside it, the Vault (marked "Coming soon", not yet open), and below them you can join any table by its code. Each game has its own room, `/shoveltoss`, `/blackjack`, `/poker`, `/baccarat`, `/roulette` or `/craps`, with its house rules (at craps, Shoveltoss and baccarat, how a round goes, in a few lines), its public tables, and a panel to open your own (with stakes at poker, and a table look). The tables list shows who's there, how many seats a person could take (NPCs make way), and whether a hand is under way. A public table stays listed from the moment it's opened, empty or not, until it's forgotten after half an hour unused, so people find the tables already open rather than opening more; a full one drops off the list until a seat frees. Tap Join to sit down under your username. Leaving a table takes you back to that game's room. New tables are public; anyone seated can switch "Listed in the lobby" off in the table menu, and then only people with the code can join. Tables saved before this existed start private.

## Leaderboard and profiles

The all-time leaderboard is at `/leaderboard`, linked from the lobby and from the table menu's Games tab. It shows the top 50 by profit, with buyback winnings counted as money put in, plus your own position if you're further down. You need 20 hands to be ranked, so one lucky blackjack can't top it. NPCs aren't on it. It shows each player's username. It ranks everyone overall or for one game: blackjack's profit, or the net winnings at Hold'em, baccarat, roulette, craps or Shoveltoss, each needing 20 hands (or rounds, spins or tosses) of that game. Tap anyone on the leaderboard to see their profile at `/p/` and their player ID: their name, what they're up or down all time, how many secret tables they've found (not which), and their stats. Their bankroll stays private.

Your profile (and anyone's) shows a few numbers across everything (rounds played, best bankroll, buybacks), then a card for each game you've played, with what you're up or down at it: blackjack's hands, win rate and blackjacks; Hold'em's hands, pots won and biggest pot; baccarat's rounds, win rate and best round; roulette's spins, win rate and best spin; craps' hands, win rate, points made and longest roll; Shoveltoss's tosses, win rate and sticks hit.

## Today's objectives

Under the leaderboard and the Vault, the lobby shows today's three daily objectives with a bar for each and what it pays; so does the top of the table menu's Games tab. They never pop up. How they work is in [money.md](money.md#daily-objectives). Profiles count the objectives done, all time.

## Accounts

On your first visit the site asks you to pick a username, an optional emoji and an optional password, before the $500 welcome (after logging out, it opens on logging back in instead). The username is yours alone (house players' names are taken), it's checked as you type, and it's how the tables, the leaderboard and profiles know you; you can change it on your profile or in a room's "Playing as" line. Without a password the account lives in that browser only. With one, logging in on the first-visit card (or "Log in to another account" on your profile) brings the same bankroll, record and card backs to any device. There's no email, so a forgotten password can't be reset.

Your profile's "Your account" section sets or changes the password, logs in to another account, and logs out (only with a password, so an account can't be lost that way). Logging in from an account with no password warns first, because that account will be gone for good. An invite link opens the sign-up first and then sits you at the table.

## Global chat

Open **Chat** in the table menu, or tap the speech bubble on the table and choose **Global chat**. Everyone playing any game shares one conversation, including people at private and secret tables. Messages show your username and icon. Your table code stays private unless you type it into a message.

Press Enter or tap Send. A gold dot marks unread messages. When you join or reconnect, you get up to 50 messages from the last 30 minutes. The server keeps chat in memory and starts fresh after a restart.

Messages are limited to 240 characters and the server accepts up to five attempts per player every ten seconds. The same language filter used for usernames checks messages. If the server refuses a message, you can edit the draft and try again.

## Icons and reactions

Pick an emoji to show beside your name, in the lobby or later from the table menu. It's remembered on your device and follows you to any table. The reaction button in the table's corner floats a quick 👍 👏 😂 😍 😮 😬 😭 😡 🔥 🎉 🤑 😤 💀 🫣 or 👋 up from your seat for everyone, and the chat button beside it a few words ("wow", "let's go!", "cmon!", "&@#!", "omg", "insane", "okay", "rigged", "bang!"). Both come from fixed lists the server checks, and reactions are limited to a few a second.

## The code

- `src/components/Lobby.tsx`: the entrance, each game's door (`GAMES`) and room
- `src/components/LeaderboardPage.tsx`, `Profile.tsx` and `Stats.tsx`
- `src/components/SignUp.tsx`: the first visit's username, logging in; `server/accounts.ts`: the account endpoints
- `server/wallets.ts`: the standings and everyone's stats
- `shared/emoji.ts`: the icons, reactions and quick chat lines
- `src/components/GlobalChat.tsx`, `src/net.ts`, `server/chat.ts` and `server/index.ts` handle global chat. Preset phrases and reactions stay at the sender's table.
- `server/names.ts`: names that aren't allowed
- Tests: `test/leaderboard.test.ts`, `test/names.test.ts`, `test/accounts.test.ts`, `test/chat.test.ts`
