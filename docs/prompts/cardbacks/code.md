# CODE card back

Back for the CODE (software) private table. Built from the master prompt in [`../../card-back-prompt.md`](../../card-back-prompt.md); see that file for the size, format and consistency tips.

## Prompt

```
A luxury playing card back design, portrait orientation, 5:7 aspect ratio, 1000 x 1400 pixels.

Style: vintage casino elegance. Flat illustration with fine engraved-style linework, like a classic
high-end playing card. Two-colour look: a deep, rich dark slate (#1B2228) background with all artwork in
antique gold (hex #C9A45C) and a lighter gold highlight (hex #E6CC90). No other colours. No gradients
beyond a subtle vignette, no 3D rendering, no photorealism.

Composition: a single bold emblem centred on the card, inside a thin gold circular ring: a square microchip with circuit traces branching out symmetrically to all four sides.
Behind it, filling the whole card edge to edge, a fine, low-contrast repeating pattern of
tiny circuit nodes joined by short traces in gold at about 30% opacity, arranged in neat staggered rows. The emblem must
stay clearly readable when the card is shown only 60 pixels wide: bold shapes, strong silhouette,
minimal fine detail inside the emblem.

Symmetry: the design is rotationally symmetrical (looks identical when turned upside down), like a
traditional card back. Keep the emblem and all important detail within the central 80% of the card.

Theme: a programmer's deck: clean, technical and precise, like a circuit board drawn by an engraver.

Do not include: any text, letters, numbers or logos; borders, frames or white margins (the artwork
must run to every edge); rounded corners; card suits or pips; people's faces; drop shadows.
```

## Notes

- Generators like to print code, binary or labels on chips. If any characters appear, add "a plain chip with no markings, no code or binary digits" to the "Do not include" line.
