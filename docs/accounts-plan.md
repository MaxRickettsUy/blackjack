# Saved accounts: the plan

Today your money, record, card backs and leaderboard spot belong to a random token kept in one browser. A new phone, cleared site data or a private window starts you over, with no way back. Saved accounts fix that without making anyone sign up: you play as a guest as now, and can save your account with a password whenever you like, then log in with it on any device.

## The decisions

| Question | Decision |
|---|---|
| Who needs an account | **Nobody.** Guests play exactly as now. Saving is optional, from your profile |
| What you log in with | **Your name and a password.** The name the table sees is your login. There's no separate username |
| Email | **None, ever.** Nothing personal is stored |
| A forgotten password | **The account is gone.** There's no reset. Saving says so plainly |
| Your name | **Yours alone.** A saved account reserves its name, and nobody else can sit down or rename themselves with it |
| Guests already using that name | They keep playing until they **next sit down**, then pick another name. Their progress is untouched |
| NPC names | **Can't be reserved**, so a table never has a real Gus beside an NPC Gus. Guests can still use them, as now |
| Unused accounts | **Deleted after 90 days** unused, as guests are today. Playing while logged in counts as using it. The name is free again once it's gone |
| Logging in on a browser with guest progress | The saved account **replaces** the guest on that browser, after a warning if the guest has played. The two are never merged, so guest money can't be farmed into an account |

## How it works

**Saving.** On your profile, "Save your account": your name (it must be set, pass the name check, not be an NPC's, and not be reserved), a password of at least 8 characters, typed twice, and a line saying it can't be reset. The server stores a scrypt hash of the password with its own salt (Node's `crypto.scrypt`), never the password. Your wallet is unchanged: same money, record, public ID and leaderboard spot.

**Logging in.** "Log in" on the profile page and in the welcome for new visitors: name and password. The server answers with the account's token, the browser keeps it in place of its guest token, and the page reloads as that account. Your public ID never changes, because it's worked out from the token.

**Logging out.** Your profile gets "Log out", which gives this browser a fresh guest token. The account is untouched and you can log back in.

**Changing your name.** The same pencil as now. On a saved account the new name must be free, and the old one is released.

**Changing your password.** On your profile, with the current password.

**Names.** Reserved names are matched ignoring case and extra spaces, so "max", "MAX" and "Max " are all Max. The server keeps an index of reserved names, rebuilt as accounts are saved, renamed and deleted.

**Guessing passwords.** Logins are limited by address and by name: a handful of tries a minute, then a wait. A wrong name and a wrong password get the same answer, so the login doesn't confirm which names are saved (the leaderboard shows names anyway, but it shouldn't help a script).

**Never evicted for room.** When the server is full it drops the guest used longest ago; saved accounts go only by the 90-day rule.

## Risks

- **The save file holds password hashes.** They're salted scrypt hashes, but people reuse passwords, so the file is more sensitive than today. It already lives only on the Railway volume.
- **A token is still a key.** Anyone who copies a browser's token is logged in as that account, as today. Changing the password doesn't sign out other devices, because the token is also what the public ID is worked out from. Fine for now; it can change later if needed.
- **The name rule changes things for current players.** Someone who's been "Max" for months loses the name if another Max saves first. That's the rule as decided: first to save gets it.

## Phases

| Phase | What | Done when |
|---|---|---|
| **A. The server** | Saving, logging in and out, the name index and its checks at sit-down and rename, scrypt, the login limits, never evicting accounts | Tests: save, log in, a wrong password, a reserved name refused at a table and on rename, NPC names, the 90-day delete freeing a name, the limits |
| **B. The screens** | Save your account, log in (profile and welcome), log out, change password, the warning before replacing guest progress, the rename prompt for a guest whose name was taken | Done on a phone and a computer |
| **C. Docs** | `docs/lobby.md` and `docs/server.md` | Released with 1.0 |
