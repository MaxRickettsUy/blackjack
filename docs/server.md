# Running the server

## Saves

The server saves every wallet and who sits at which table to `rooms.json` in `$DATA_DIR`, the Railway volume when one is attached, or `data/` otherwise, so a restart doesn't wipe anyone out. If the server restarts mid-hand, the money on the table goes back to each player. Someone who has been disconnected for five minutes loses their seat (not mid-hand) so it can go to someone else or an NPC; their bankroll is kept and coming back seats them again. Tables with nobody connected are forgotten after half an hour (permanent tables never are), and wallets nobody has used in 90 days are forgotten too.

The save can't be lost to a crash (`server/savefile.ts`):

- **Never half-written.** Each save goes to `rooms.json.tmp`, is flushed to disk, then replaces `rooms.json` in one step. A crash mid-save leaves the last good save.
- **Backups.** The first save of each hour and of each day is copied into `backups/` beside it, as `rooms-hourly-<date>T<hour>.json` and `rooms-daily-<date>.json`. The last 24 hourly and 7 daily copies are kept.
- **Never started over by accident.** If `rooms.json` can't be read, or is missing while backups exist, the server starts from the newest backup that reads, and keeps the broken save as `rooms.unreadable-<time>.json`. Anything since that backup is lost, and the log says so. If nothing reads at all, the server refuses to start and leaves every file as it was, so each restart refuses again until someone looks. To start over on purpose, use `RESET_SAVE` (below), or delete `rooms.json` and the `backups/` folder.
- A table that can't be restored is left out on its own, and its players' chips go back to their bankrolls. It no longer takes everyone else's saves with it.

To start everyone over (before a big release, say), set `RESET_SAVE` to a label such as `pre-1.0` and redeploy. On its next start the server moves the save aside as `rooms.before-pre-1.0-<date>.json` on the same volume and starts with no wallets and only the permanent tables: everyone gets a fresh $500, empty stats and an empty collection the next time they sit down. The label is kept in the new save, so later restarts don't reset again even if the variable stays set; a different label resets again. To undo it, stop the server and rename the backup to `rooms.json`.

## Permanent tables

To keep a standing table with a code of your choosing, set `PERMANENT_TABLES` to one or more four-letter codes, comma-separated (for example `PERMANENT_TABLES=HOME`). Those tables are opened on startup and are never cleaned up, so `/t/HOME` always works. A code can name its game after a colon (`HOME:blackjack`, `POKR:holdem`, `SPIN:roulette`, `DICE:craps`, `DIRT:shoveltoss` or `PUNT:baccarat`); left out, it's blackjack. Malformed entries are skipped with a warning in the log.

## Deploys

Railway deploys the `production` branch, and only a release moves it: publishing a GitHub release runs `.github/workflows/deploy-on-release.yml`, which points `production` at the release's commit. Pushes to `main` don't deploy, and pre-releases don't either. To roll back, run that workflow by hand (Actions → Deploy on release → Run workflow) with an older release's tag.

Pages left open across a deploy move onto the new build by themselves (`src/build.tsx`). HTML responses are sent with `Cache-Control: no-store` so browsers and proxies never keep a stale `index.html`, and missing `/assets/*` bundles answer 404 rather than falling back to `index.html`. The server says which build it's serving (its main script's name, at `/api/build` and with each sit-down), and the page compares it with the script it's running. A page checks on load (or first view if opened in the background), when you come back after a minute away, or if restored by Back, and reloads straight away (at most once per build to avoid loops). One you're using at the time shows a bar with a Reload button, and reloads on your next move to another page, when leaving a table, or on Back/Forward.

To serve the game from your own domain, see [docs/custom-domain.md](custom-domain.md): with `CANONICAL_HOST` set (for example `CANONICAL_HOST=buddies.casino`), every other address hands players off to it with their bankroll and settings.

## Limits and security

The server caps itself so a script can't run it out of memory: at most 500 tables (an empty table quiet for 15 minutes makes way for a new one), 10,000 wallets (the longest-unused wallet not at a table and without a password makes way), 30 remembered players per table, and only the game's own pages may connect. Each address can open 5 tables a minute and 20 an hour, make 60 join attempts a minute, hold 60 connections and make 300 reads a minute (the lobby's table list, the leaderboard, profiles), and each connection gets 10 joins a minute and 20 messages a second. Each address can check 120 usernames a minute as they're typed and take 30 new ones an hour, and logins are limited to 30 tries a minute by address and 10 by username or account. The limits by address leave room for a group sharing one (friends on one Wi-Fi, an office, a phone carrier's shared address). None of this is felt in normal play.

Passwords are kept only as salted scrypt hashes (`server/accounts.ts`), but people reuse passwords, so treat `rooms.json` and its backups as sensitive.

Every answer carries the usual protective headers: no other site may show the casino in a frame (so a hidden click can't place a bet), addresses, which carry table codes, aren't sent to other sites, and production tells browsers to use HTTPS only. The production page has a content security policy that runs only the site's own scripts and lets the game socket reach only its own host, so a player's text that was somehow mishandled still couldn't run as code. A malformed address gets a 400, files are only served from the build, and a request that goes wrong answers with a 500 rather than stopping the server.
