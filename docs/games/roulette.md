# Roulette

A single-zero wheel for up to six, all betting on one layout. Everyone's chips are in their seat's colour, yours ringed in brass, so you can see who backed what.

- **Bets:** every bet on the layout. Inside: straight up (pays 35 to 1), splits (17), streets and the two trios with zero (11), corners and the first four (8), and six lines (5). Outside: dozens and columns (2), and red, black, odd, even, 1–18 and 19–36 (1 to 1). Even-money bets lose on zero. At least $1 a spot, at most $5,000 a spin.
- **Placing chips:** pick a chip ($1 to $500) and tap a spot. Splits, streets, corners and six lines sit on the lines between numbers, in targets wider than the lines. Pressing lights up the numbers a bet covers and names it above your finger ("Split 14–17 · pays 17 to 1"); slide to another spot before lifting to change your mind, or off the layout to cancel. The eraser takes your chips off a spot. **Undo**, **Clear**, **Repeat** (last spin's bets) and **×2** sit beside **Spin**.
- **The spin:** like blackjack's deal: once everyone connected has pressed Spin, or 20 seconds after the first, and **Spin now** skips the wait. Your chips stay in your bankroll until the wheel starts. The ball rolls for about five seconds; where it'll land is drawn as the wheel starts but sent to nobody until it lands. Then losing chips fade, winning spots glow, the number is marked, and winnings are paid. The number called beside the wheel has a ring: green if your bets came out ahead, red if behind, brass if you sat it out or broke even. After each spin the layout starts empty, and **Repeat** puts last spin's bets back in one tap.
- **Leaving and restarts:** leave mid-spin and your bets still ride and are paid. A spin cut off by a restart is refunded.
- **Layout:** it stands upright on a phone, and lies across the table, zero on the left, on a wide screen. The last 20 numbers run along the top. A preview with pretend players, for working on the design, is at `/roulette-preview` in development.

## House players

Each bets in a style: one even-money bet on a colour, a martingale who doubles after every loss, lucky numbers straight up, a spreader across the inside bets, and two dozens or columns at a time. Their chips are down as soon as betting opens, but the wheel only spins for a person. Every rule, with its numbers, is in [docs/npcs.md](../npcs.md#roulette-npcs).

## The code

- `shared/roulette.ts`: the wheel, every bet and what it covers and pays
- `server/roulette/room.ts`: the table, `server/roulette/npc.ts`: its NPCs
- `src/games/roulette.tsx` and `src/components/roulette/` (the table, the wheel, the layout, the dock and the preview)
- Tests: `test/roulette.test.ts`
