# Le Shoppe De Sloppe

Open **Le Shoppe De Sloppe** in the lobby at `/slots`. Up to six people can spin independently at one table. Choose a name to watch another machine, then **My machine** to return. Chat and reactions stay available. The seats are for people only.

## A round

Choose $1, $2, $5, $10, $20, $25 or $50 and press the red spin button. A spin deals six columns of five symbols. Nine or more of an ingredient anywhere on a board pay once for that ingredient. Two different matches on the same board both pay.

| Ingredient | Return before multipliers |
| --- | ---: |
| Apple core, corn, onion, carrot | 1× bet |
| Cheese, cabbage | 2× bet |
| Barbecue ribs | 4× bet |

Golden domes open to reveal a wild or a double. A wild counts toward every ingredient. Each double multiplies that board's return by two. A match sends the winning ingredients and all domes into the trough. The remaining ingredients fall straight down and fresh food fills the gaps. Each refill adds 1× to the starting multiplier for the next board, up to 12×. A spin ends on a miss or after 20 boards.

Three domes on a paid spin trigger **Feeding Frenzy**, with ten free spins starting at 1×. Four or more trigger **Le Grand Buffet**, starting those ten at 5×. The multiplier carries across free spins, including misses. Domes still open on free spins but cannot award more spins. The stake stays fixed. Press **Play free spins** to run the series and **Pause** to stop after the current spin. Leaving saves the remaining spins in the player's wallet.

**Win** includes the stake returned. The last-round line shows the net change. The entire round, including its bonus, ends at a combined payout of 1,000× the bet. The four celebrations start at 10×, 40×, 100× and 1,000×. Tap a celebration to dismiss it or the spin button during a spin to skip the animation. The machine respects reduced motion. Its music toggle works alongside the casino's master mute.

## Implementation and checks

The server resolves every board of a spin and credits it in one operation. The wallet tracks pending free spins and the counts of paid and free spins. Their sum is the next request serial. Stale requests and free requests without a bonus cannot debit a stake. The leaderboard counts paid rounds only. A table save includes the last result for reconnecting viewers.

On each opening board, each cell independently has a 0.95% chance of wild, a 0.95% chance of double, and about 14.01% of each food. Refills draw only food. Run `node test/slots-simulation.ts` with Node 24 to replay the seeded simulation of $1 rounds including all bonuses. Over two million rounds, the observed reel return was 90.39% (±0.31 percentage points) plus 3.33% from the progressive jackpot (seeded at $500, fed by 3% of paid spins, won at bet / 150,000) for ~93.7% total RTP. About 1.90% of rounds trigger a bonus, including 0.24% that trigger the buffet. These are estimates.

In development, `/slots-preview` runs the same resolver locally with pretend chips. Select Ribs, Feeding Frenzy or Grand Buffet to force the corresponding opening board. These controls are excluded from the production build.

The [art prompts](../prompts/slots.md) produced the scenes in [public/art/slots](../../public/art/slots). The renderer traces individual symbols from the daytime illustration and animates them on canvas. Keep the 1672 × 941 desktop and 1254 × 1254 mobile framing when replacing artwork, or update the source paths and the deck positions together.
