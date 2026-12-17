# Accounts: the plan

Today your money, record, card backs and leaderboard spot belong to a random token kept in one browser. A new phone, cleared site data or a private window starts you over, with no way back. From 1.0, everyone picks a username on their first visit, with an optional password. With a password, you can log in on any device and get everything back. Without one, the account lives in that browser, as everyone's does today, and you can add a password any time.

## The decisions

| Question | Decision |
|---|---|
| Who has an account | **Everyone.** Your first visit asks for a username before anything else, then the welcome's $500 |
| The password | **Optional.** Without one, the account works only in this browser, and the screen says so. Add one later from your profile |
| What you log in with | **Your username and password.** Your username is also the name the table sees; there's no separate display name |
| Usernames | **Unique, for everyone,** password or not. Matched ignoring case and extra spaces, so "max", "MAX" and "Max " are all Max. First to pick it gets it |
| NPC names | **Can't be picked**, so a table never has a real Gus beside an NPC Gus |
| Email | **None, ever.** Nothing personal is stored |
| A forgotten password | **The account is gone.** There's no reset. Setting a password says so plainly |
| Unused accounts | **Deleted after 90 days** unused, as today. Playing counts as using it. The username is free again once it's gone |
| Logging in on a browser that has an account | The one you log in to **replaces** it on that browser. If the one being replaced has no password, a warning first says it'll be lost for good. The two are never merged, so money can't be farmed from throwaway accounts into a main one |
| Players from before 1.0 | **None to handle.** The 1.0 reset (`RESET_SAVE`) starts everyone over, so everyone arrives as a first visitor |

## How it works

**The first visit.** Any page a new browser opens shows the sign-up first: the lobby, a game's room, or an invite link (`/t/CODE`), which sits you down once you're signed up. It asks for a username, which must pass the name check, not be an NPC's and not be taken, and is checked as you type. A password is optional: if one is given it must be at least 8 characters, typed twice, with a line saying it can't be reset. Then the welcome's chips. "I have an account: log in" sits underneath. Nothing can be played before a username is picked. The name fields in the lobby and rooms go, replaced by "Playing as 🦊 Max ✎".

**Passwords.** The server stores a scrypt hash of the password with its own salt (Node's `crypto.scrypt`), never the password itself.

**Adding a password later.** On your profile, for an account without one: "Set a password, to play on other devices". Your wallet is unchanged: same money, record, public ID and leaderboard spot.

**Logging in.** On the sign-up screen and the profile page: username and password. The server answers with the account's token, the browser keeps it in place of its own, and the page reloads as that account. Your public ID never changes, because it's worked out from the token.

**Logging out.** On your profile, for an account with a password. The browser forgets the token and shows the sign-up screen again. The account is untouched and you can log back in. An account without a password can't log out, because it would be lost: the profile offers to set a password instead.

**Changing your username.** The same pencil as now. The new name must be free, and the old one is released.

**Changing your password.** On your profile, with the current password.

**The name index.** The server keeps a map of taken usernames, rebuilt from the wallets on start and kept up to date as names are picked, changed and deleted. Sitting down checks you have one, so an old browser or a script can't play without a username.

**Guessing passwords.** Logins are limited by address and by username: a handful of tries a minute, then a wait. A wrong username and a wrong password get the same answer, so the login doesn't confirm which names have a password (the leaderboard shows names anyway, but it shouldn't help a script).

**Holding names.** Sign-ups are limited by address, as opening tables is, so a script can't take every good name. Accounts without a password can still be dropped for room when the server is full (the one used longest ago, never one at a table); accounts with a password go only by the 90-day rule.

## Risks

- **The save file holds password hashes.** They're salted scrypt hashes, but people reuse passwords, so the file is more sensitive than today. It already lives only on the Railway volume.
- **A token is still a key.** Anyone who copies a browser's token is logged in as that account, as today. Changing the password doesn't sign out other devices, because the token is also what the public ID is worked out from. Fine for now; it can change later if needed.
- **One more step before playing.** A friend opening an invite link picks a username before sitting down, where today they type a name. It's the same one field; the password stays optional so it doesn't slow anyone down.
- **Lost browsers lose passwordless accounts,** as today. The sign-up and the profile both say so; a password is the fix.

## Phases

Phases A and B are built: the server, its tests (`test/accounts.test.ts`), and the screens, run end to end on a real server on a phone and a computer. Sitting down without a username is refused. The account section of `docs/lobby.md` is written; phase C is what's left of the docs.

| Phase | What | Done when |
|---|---|---|
| **A. The server** | Signing up, passwords (set, change, log in, log out), the username index and its checks at sign-up, sit-down and rename, scrypt, the login and sign-up limits, never evicting accounts with a password | Tests: sign up with and without a password, a taken or NPC name refused, sitting down without a username refused, log in, a wrong password, adding a password later, the 90-day delete freeing a name, the limits |
| **B. The screens** | The sign-up on first visit (every page, invite links included) before the welcome, logging in, the profile's password and log out, the warning before replacing a passwordless account, "Playing as" in place of the name fields | Done on a phone and a computer |
| **C. Docs** | `docs/lobby.md` and `docs/server.md` | Released with 1.0 |
