# buddies.casino: domain setup

How the game is served at **https://buddies.casino**: the domain stays registered at **Namecheap**, its DNS runs on **Cloudflare** (free plan), and Railway hosts the game. Then one variable sends every other address to buddies.casino, carrying players' bankrolls with them.

Roughly 30 minutes of work, plus waiting for DNS (usually minutes, up to a few hours).

## 1. Add the domain to Cloudflare

1. Sign up or log in at [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Add a domain** → enter `buddies.casino` → choose the **Free** plan.
3. Cloudflare scans the existing DNS records. **Delete** anything Namecheap added by default for `@` and `www` (the parking page CNAME, URL redirect records, A records). Keep any email records (MX, TXT) if you use email on the domain.
4. Cloudflare shows **two nameservers**, like `ada.ns.cloudflare.com` and `bob.ns.cloudflare.com`. Keep this page open.

## 2. Point Namecheap at Cloudflare

1. At Namecheap: **Domain List** → `buddies.casino` → **Manage**.
2. Under **Nameservers**, choose **Custom DNS** and enter the two Cloudflare nameservers. Save.
3. Back in Cloudflare, press **Check nameservers**. Cloudflare emails you when the domain is active. This is usually under an hour; it can take up to a day.

The domain stays registered (and renewed) at Namecheap. Only its DNS moves.

## 3. Add the domains in Railway

1. In the blackjack service: **Settings → Networking → Custom Domain**.
2. Add **`buddies.casino`**, then **`www.buddies.casino`**.
3. For each, Railway shows a **CNAME target** ending in `.up.railway.app`, and possibly a **TXT** verification record. Keep this screen open.
4. Don't remove the existing `…up.railway.app` domain: it keeps working and hands people off to buddies.casino (step 6).

## 4. Create the records in Cloudflare

In Cloudflare: `buddies.casino` → **DNS → Records → Add record**.

| Type | Name | Target | Proxy status |
| --- | --- | --- | --- |
| CNAME | `@` | Railway's target for `buddies.casino` | **DNS only** (grey cloud) for now |
| CNAME | `www` | Railway's target for `www.buddies.casino` | **DNS only** (grey cloud) for now |
| TXT (only if Railway showed one) | as Railway shows | as Railway shows | (not proxied) |

Cloudflare allows a CNAME on `@` (it flattens it), which Namecheap's own DNS couldn't do cleanly.

Wait for Railway to show both domains as **active**, with certificates issued. Records start as DNS only because Railway issues its HTTPS certificates more reliably while Cloudflare isn't in the way.

## 5. Turn on Cloudflare's protection

Once Railway shows both domains active:

1. **DNS → Records:** switch both CNAMEs to **Proxied** (orange cloud).
2. **SSL/TLS → Overview:** set the mode to **Full**. Not Flexible: that breaks the game's secure connection. Full (strict) can also work, but use Full if anything misbehaves.
3. **SSL/TLS → Edge Certificates:** turn on **Always Use HTTPS**.
4. **Network:** check **WebSockets** is **on** (the default). The game's live connection depends on it.
5. **Leave these off:** **Bot Fight Mode** (Security → Bots) and **I'm Under Attack** mode. Their browser challenges can block the game's connection and annoy players on phones.

What this gets you: attack traffic is absorbed before it reaches Railway, and the game's files (code, styles, sounds, card backs) are cached close to players. Cloudflare's 100-second idle limit is fine: the server pings every 25 seconds.

## 6. Send every other address to buddies.casino

In Railway: the blackjack service → **Variables** → **New Variable**:

| Name | Value |
| --- | --- |
| `CANONICAL_HOST` | `buddies.casino` |

Railway redeploys. The deploy logs then show `Other addresses hand off to https://buddies.casino`.

From then on, opening the game on any other address (the old `…up.railway.app` one, or `www.buddies.casino`) shows "Taking you to buddies.casino…" for a moment and forwards to the same page on buddies.casino. It carries the player's saved data along: their player token, name, icon, last table and settings. They arrive with their bankroll, stats and card back collection intact.

- The data travels after a `#` in the address, which browsers never send to any server, and it's cleared from the address bar on arrival.
- It's only adopted by a browser with no player on buddies.casino yet, so a link can never replace someone's existing player.
- Each browser needs to visit the old address once for its player to carry over. Anyone who only ever opens buddies.casino directly starts fresh there.
- Only page loads are handed off. Files, the API and the live connection keep answering on every address, so a tab open from before still plays, and Railway's health check keeps passing.

To turn it off, delete the variable.

## 7. Check it worked

1. `https://buddies.casino` loads the lobby with a padlock, and you can sit down and play a hand.
2. `https://www.buddies.casino` forwards to `https://buddies.casino`.
3. Your old Railway address forwards to buddies.casino, and you arrive with your bankroll (check the profile).
4. A secret table (for example `https://buddies.casino/t/MEOW`) opens, and an invite link copied from the menu starts with `https://buddies.casino`.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| Railway stuck on "issuing certificate" | Make sure the records are **DNS only** (grey cloud) and nothing else is on `@` or `www`. If it's still stuck, remove and re-add the domain in Railway. |
| "Too many redirects" | Cloudflare's SSL mode is **Flexible**: set it to **Full**. |
| The page loads but never connects ("Reconnecting…") | Cloudflare **WebSockets** is off, or a Bot Fight / Under Attack challenge is on. |
| The domain still shows Namecheap's parking page | The nameservers haven't switched yet. Wait, or recheck step 2. |

The game's own abuse limits keep working behind Cloudflare: the server still sees each player's address in the `X-Forwarded-For` header.
