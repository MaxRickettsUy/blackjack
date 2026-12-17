# Secret tables and your collection

Eight themed private tables exist only for people who know their codes, each with its own look: card back, felt and printing (`shared/looks.ts`). Only the server knows which code opens which look (`server/secrets.ts`): the site's code, styles and images name looks (holiday, cat), never codes, and the server sends you a code only for a table you've found, so a code can't be read out of the page. Your profile's hints for the rest come from a sorted list that can't be matched to the looks, and a test checks nothing the browser loads names a code. The first time you sit down at one, its card back is added to your collection and $1,000 to your bankroll (`FIND_REWARD`), with a pop-up. Like the weekly game's winnings, the $1,000 counts as money given, not profit, so finding tables doesn't move you up the leaderboard. On Christmas Day 2026 the house gives everyone the Holiday table (XMAS): from that day on, in your own time zone, the next time you sit down anywhere you get its card back and the $1,000, as if you'd found it (`server/gifts.ts`). The Holiday table, and any table wearing its look, has snow falling over it. A three-step pop-up tells each new device about them once, after the welcome and before the weekly game's offer: what they are, the hints on your profile, and the reward (`src/components/Secrets.tsx`; `?secrets` shows it again). Your profile, in the menu's Profile tab or on its own page from the lobby, shows your bankroll, stats and the card backs you've collected; ones you haven't found stay hidden as "Secret table".

Every card back you've found is also a **table look**: when you open a table of any game, pick one from the **Table look** row in the lobby, and your table wears that secret table's felt, rail, card backs and printing under its own code. A look brings none of the secret table's stakes or secrecy: your table keeps the normal limits, can be listed in the lobby (as a "Themed table", never by name), and sitting at it unlocks nothing, so friends still have to find the secret tables themselves. The server checks that you've collected a look before opening a table in it; development offers every look, for testing.

## The code

- `shared/looks.ts`: every look, by name
- `server/secrets.ts`: which code opens which look, on the server only
- `server/gifts.ts`: the Christmas gift
- `src/components/Secrets.tsx`: the pop-up
- Tests: `test/looks.test.ts`
