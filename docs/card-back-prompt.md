# Themed card back prompt

One master prompt for generating the card backs of the themed private tables (XMAS, MEOW, RIBS, WEED, WIFF, CODE, WOOF, BEER, YINZ) with an image generator. The fixed parts keep the set consistent with each other and with the game's look (green felt, walnut and brass, ivory cards, a classic serif). Fill in the four bracketed slots per table.

## What to send back

- **Size:** 1000 × 1400 px (5:7 portrait). Anything 5:7 at least 600 px wide works. If the tool only offers fixed ratios, use 2:3 portrait (for example 1024 × 1536); it gets trimmed slightly top and bottom.
- **Format:** PNG straight from the generator, uncompressed. It gets trimmed, resized and converted to WebP for the site.
- **Artwork only:** no border, rounded corners or margin. Every back gets the same ivory and gold frame and rounded corners in the game.

The only face-down card in the game is the dealer's hole card, shown 84 px wide on desktop and 60 px on phones, so the design has to read at that size.

## Master prompt

```
A luxury playing card back design, portrait orientation, 5:7 aspect ratio, 1000 x 1400 pixels.

Style: vintage casino elegance. Flat illustration with fine engraved-style linework, like a classic
high-end playing card. Two-colour look: a deep, rich [BASE COLOUR] background with all artwork in
antique gold (hex #C9A45C) and a lighter gold highlight (hex #E6CC90). No other colours. No gradients
beyond a subtle vignette, no 3D rendering, no photorealism.

Composition: a single bold emblem centred on the card, inside a thin gold circular ring: [CENTRAL MOTIF].
Behind it, filling the whole card edge to edge, a fine, low-contrast repeating pattern of
[SMALL PATTERN ELEMENT] in gold at about 30% opacity, arranged in neat staggered rows. The emblem must
stay clearly readable when the card is shown only 60 pixels wide: bold shapes, strong silhouette,
minimal fine detail inside the emblem.

Symmetry: the design is rotationally symmetrical (looks identical when turned upside down), like a
traditional card back. Keep the emblem and all important detail within the central 80% of the card.

Theme: [THEME DESCRIPTION].

Do not include: any text, letters, numbers or logos; borders, frames or white margins (the artwork
must run to every edge); rounded corners; card suits or pips; people's faces; drop shadows.
```

## Slots per table

RIBS is a guess at the theme; change it as needed.

| Table | Base colour | Central motif | Small pattern element | Theme description |
| --- | --- | --- | --- | --- |
| **XMAS** | deep pine green (#1F3A2A) | a decorated Christmas tree with a star on top | snowflakes | festive winter holiday, cosy and elegant |
| **MEOW** | deep plum (#3A2340) | a cat's face with pointed ears and whiskers | tiny paw prints | playful but refined, a cat lover's deck |
| **RIBS** (barbecue) | smoky burgundy (#4A1C1C) | a rack of ribs crossed with a basting brush over flames | small flames | Southern barbecue smokehouse, warm and hearty |
| **WEED** | dark forest green (#1E2E1A) | a single five-point leaf in a laurel wreath | small leaves | relaxed and laid-back, tasteful rather than cartoonish |
| **WIFF** (whiffle ball) | deep cobalt blue (#1E3566) | a slim plastic bat crossed over a plastic ball with oval cut-out holes | small perforated plastic balls | a nostalgic backyard summer game of whiffle ball, fun and sporty |
| **CODE** (software) | dark slate (#1B2228) | a square microchip with circuit traces branching out symmetrically to all four sides | tiny circuit nodes joined by short traces | a programmer's deck: clean, technical and precise, like a circuit board drawn by an engraver |
| **WOOF** (dogs) | deep teal (#173B3E) | a dog's face with floppy ears and a round blank collar tag | tiny dog bones | loyal and good-natured, a dog lover's deck, warm but refined |
| **BEER** | deep amber brown (#3A2410) | a foaming beer stein flanked by two ears of barley | small hop cones | an old-world beer hall, convivial and hearty, like the engraving on a vintage brewery label |
| **YINZ** (Pittsburgh Steelers; see `prompts/cardbacks/yinz.md` for an extra "Do not include" item) | near-black charcoal (#17181A) | a vintage leather football resting across a riveted steel I-beam | small round steel rivets | Pittsburgh football Sundays: black and gold, steel-town grit and pride, classic rather than flashy |

## Keeping the set consistent

1. **Make your favourite first, then use it as a reference.** Attach it to the later prompts and add: *"Match the style, line weight, gold colour and composition of the attached card back exactly; only change the theme."*
2. **Stay in one tool and one session**, and reuse the same seed if the tool shows one.
3. **Check it small before sending.** Shrink the image to about 60 px wide; if the emblem isn't obvious, ask for "bolder, simpler shapes in the central emblem".
4. **Ignore stray borders.** If a generator adds a border anyway, send it as is; it gets cropped.
