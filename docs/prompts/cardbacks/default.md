# Default card back

The standard back, used everywhere except the themed private tables. It matches the CSS back in `src/styles.css` (navy `--back: #1f2b45`, a gold diagonal crosshatch, a small gold ring in the middle) and adds an emblem inside the ring. Built from the master prompt in [`../../card-back-prompt.md`](../../card-back-prompt.md); see that file for the size, format and consistency tips.

## Prompt

```
A luxury playing card back design, portrait orientation, 5:7 aspect ratio, 1000 x 1400 pixels.

Style: vintage casino elegance. Flat illustration with fine engraved-style linework, like a classic
high-end playing card. Two-colour look: a deep, rich midnight navy (#1F2B45) background with all artwork in
antique gold (hex #C9A45C) and a lighter gold highlight (hex #E6CC90). No other colours. No gradients
beyond a subtle vignette, no 3D rendering, no photorealism.

Composition: a single bold emblem centred on the card, inside a thin gold circular ring: an ornate
guilloche rosette medallion, like the engraved centrepiece of an antique banknote, with petals radiating evenly from the centre.
Behind it, filling the whole card edge to edge, a fine, low-contrast diagonal crosshatch lattice of thin
gold lines running at 45 degrees both ways, forming small diamonds, in gold at about 30% opacity. The emblem must
stay clearly readable when the card is shown only 60 pixels wide: bold shapes, strong silhouette,
minimal fine detail inside the emblem.

Symmetry: the design is rotationally symmetrical (looks identical when turned upside down), like a
traditional card back. Keep the emblem and all important detail within the central 80% of the card.

Theme: the house deck of an old-world private casino: timeless, understated and classic, the standard
back that every other themed deck is a variation of.

Do not include: any text, letters, numbers or logos; borders, frames or white margins (the artwork
must run to every edge); rounded corners; card suits or pips; people's faces; drop shadows.
```

## Notes

- This one differs from the master prompt in two places: the background is a crosshatch lattice (to match the current back) rather than staggered rows, and the emblem is a rosette because suits are excluded. For the favicon's spade instead, remove "card suits or pips" from the last line and describe a bold spade as the emblem.
- Make this one first and use it as the style reference for the themed backs.
