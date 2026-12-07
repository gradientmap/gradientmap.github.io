# Procedural Designs

The project plan. Read it at the start of every session. Detail lives in `docs/`; the rules in `.claude/rules/` load automatically and must always be followed.

## What this is

- **Procedural Designs** is a suite of free, browser-only generators for graphic designers. Repo `gradientmap/gradientmap.github.io`, served at `https://gradientmap.github.io/`.
- The first tool is **Sunset** at `/sunset/`: still gradients first, motion gradients later. Later tools (patterns and others) are new pages in this repo, on the same shared engine.
- The owner is one designer using a Windows PC and an Android phone in Chrome. Designs go into **Figma and Affinity** and end up on **social media, websites and video**. No print.
- The owner works in the Code tab of the Claude desktop app. Explain every step they must do themselves in plain English.
- The **story maker** (`gradientmap/mymusicjourney`) is a separate, finished project. Its background engine (`src/render/`, including halftone and iridescence) is a **reference only**: read it, port and improve ideas, never import from it or change it. Ask the owner for its folder path when you need it.

## How to work

1. One build step per session. Read the doc sections the step needs before writing code.
2. Before coding, say in a few lines what you will build and anything unclear. Ask when a decision belongs to the owner.
3. When a step works: run the build and tests, commit with a clear message, tell the owner how to see it (dev server address, or the live URL after pushing), and stop for feedback.
4. For testing on the phone, run the dev server with `--host` and give the owner the address to type.
5. Never add an npm package without asking first (see the privacy rules).
6. Do not change the decisions below without asking. When a decision changes, update the docs and add a line to the decision log.
7. Keep this file under 200 lines. Detail goes in `docs/`.

## Decisions (settled)

| Area | Decision |
| --- | --- |
| Hosting | Public user-site repo `gradientmap.github.io` on GitHub Pages. Vite `base` is `/` |
| Pages | `/` = Procedural Designs homepage, `/sunset/` = Sunset |
| Licence | Code under PolyForm Shield 1.0.0. Everything users export is theirs |
| Privacy | Nothing leaves the device, no outside connections, enforced by a CSP (see rules) |
| Sunset types | 4 engines with presets: Classic, Freeform (default), Blobs, Flow. Later: Foil (1.5), True mesh (2.5) |
| Core mechanisms | Draggable colour points, gradient map editor, warp on every type, grain with size control |
| Saving | Three ideas only: Undo, History strip (star to keep), Library (named designs; presets are library items). Autosave runs silently |
| Exploring | Shuffle (all or per section, locks, nudge to wild, colour modes, no near-repeats, spacebar), 9-variation grid with "more like this" |
| Safety net | Every setting undoable and resettable (setting, section, whole design) |
| Canvas | Ratio picker 1:1, 4:5, 9:16, 16:9, 3:2, custom. Size chosen at export. Max 4096 px longest side |
| Export (phase 1) | PNG, JPEG, WebP, CSS, copy to clipboard (PNG), transparent PNG when the design has transparency |
| Devices | One interface. A speed test sets quality limits (Simple or Full); manual override |
| Interface | Modern, light and dark themes, Inter. Homepage uses the "prism" glass style. See `docs/ui-spec.md` |
| Offline | Installable and works offline, with a clear "new version available" message |

## Tech stack

- TypeScript, React, Vite as a multi-page build (homepage, Sunset, later tools).
- Zustand for state; one store per tool built on shared helpers in `src/core`.
- Raw WebGL2 shaders. No three.js.
- `idb-keyval` for on-device storage.
- `@fontsource/inter` for the interface font. Fonts are always bundled.
- Vitest for tests.
- `vite-plugin-pwa` for offline and install.
- Deploy: GitHub Actions to Pages, build and tests must pass first.

## Repository layout (target)

```
index.html                homepage entry
sunset/index.html         Sunset entry
src/core/                 shared engine: settings, design format, history, shuffle,
                          colour, noise, renderer, effects, on-canvas editor, export, quality
src/ui/                   shared interface kit: controls built from settings, themes, layout
src/home/                 homepage
src/tools/registry.ts     tool list: name, description, spectrum, path, status
src/tools/sunset/         Sunset-only code: generators, presets, panels
docs/sunset-spec.md       Sunset features in detail
docs/ui-spec.md           interface layout and visual rules
docs/ui-draft/            interface mockups (reference only, never shipped)
docs/development.md       setup, scripts and deploy notes for the owner (create and maintain)
.claude/rules/            rules: privacy, engine, readme
```

## Build order

Each numbered item is roughly one session. Show a working result after each.

**Phase 0: foundation and homepage**
- 0.1 Scaffold the multi-page app, deploy workflow, CSP, `LICENSE` (official PolyForm Shield 1.0.0 text from polyformproject.org, with `Required Notice: Copyright 2026 gradientmap`), README, `docs/development.md`. Live on Pages.
- 0.2 Settings definition, design format with versions and upgrades, store with grouped undo/redo, autosave, library storage. Tests.
- 0.3 Renderer: WebGL2 setup, generator interface, effects stack, one render function for any size, strip rendering, context-loss recovery, integer noise, seeded random, time input. Speed test and quality limits.
- 0.4 Interface kit: controls generated from settings, themes, reset/lock/shuffle buttons, the desktop and phone layout shells from `docs/ui-spec.md`.
- 0.5 Homepage from `docs/ui-spec.md`, reading the tool registry.

**Phase 1: Sunset stills**
- 1.1 Prototype Freeform point blending and judge it by eye with the owner before building the interface around it.
- 1.2 On-canvas editor for points; colour tools (palette, hex, eyedropper, from image, palette generator).
- 1.3 Classic, Blobs, Flow with presets; gradient map dock; warp; reference-look check.
- 1.4 Effects: grain, halftone and iridescence (ported from the story maker, print look included), blur, vignette, adjustments, automatic dither.
- 1.5 Shuffle engine, variations grid, history strip with compare, library, shareable links.
- 1.6 Ratio picker and export panel.
- 1.7 Phone layout, accessibility pass, offline and install, remaining tests.

**Later phases** (details in `docs/sunset-spec.md`)
- 1.5 Foil, plus deeper halftone and iridescence.
- 2 Motion: timeline in the bottom dock, seamless loops, MP4/WebM (Mediabunny), GIF, PNG sequence.
- 2.5 True mesh as an alternative to Freeform.
- 3 Layers, PSD and PDF, 16-bit PNG, TIFF, SVG, shuffle ranges and profiles.
- Then new tools (patterns first) as new pages.

## Phase 1 is done when

- [ ] A good-looking gradient can be made and exported in under a minute
- [ ] All six reference looks in `docs/sunset-spec.md` can be recreated (foil only after 1.5)
- [ ] An exported PNG matches the preview at every size up to 4096 px
- [ ] Same seed and settings give the same image on PC and phone
- [ ] Every setting can be undone, reset and locked; shuffle never touches locked settings
- [ ] Library items and shared links still open after a settings change (upgrade test)
- [ ] The site makes no outside network requests (check the browser's network panel)
- [ ] It works on the owner's Android phone, at Simple quality at least
- [ ] Light and dark themes both pass contrast checks; everything works by keyboard

## Decision log

- 2026-12-05 Plan review accepted: 5 types plus presets, three-part save system, one interface with quality limits, 16-bit PNG/TIFF/SVG deferred to phase 3, true mesh after motion, CSP privacy lock, offline support.
- 2026-12-05 Licence: PolyForm Shield 1.0.0 for code; exports belong to users.
- 2026-12-06 Interface drafts approved (`docs/ui-draft/`). Shuffle row sits under the history strip.
- 2026-12-06 Interface kit (0.4): the editor shell replaces the engine demo on `/sunset/`; per-setting reset and lock show on hover or focus on computers and always on touch; the theme button cycles Auto, Light, Dark; settings can be marked `advanced` for "More settings".
- 2026-12-06 Top bar redesign (owner): ratio picker folds into a chip that unfolds on click and folds again after the pointer leaves; shuffle moves from under the canvas to the top bar centre as icon buttons with hover descriptions; deeper tool controls open in floating, draggable windows (Shuffle options first). Replaces the earlier "shuffle row under the history strip".
- 2026-12-06 Homepage light (owner): no fan of light spilling from behind the cards. The cursor is a bright white light circle that follows the mouse over the whole page; over a card, the tool's spectrum shows only on the card's thin edge on the far side, with a soft, weak shine inside.
- 2026-12-06 Freeform blending (owner, step 1.1): **Soft cells** is the Freeform method (each colour holds its own area, soft edges of even width, OKLCH blend). Smooth surface and smooth inverse distance were also liked; they stay in `src/tools/sunset/freeform/blend.ts` until the editor is built, as possible extra looks.
- 2026-12-06 Point editor (owner, step 1.2): a design holds a palette (up to 8 colours) and 2 to 8 points that each use a palette colour. Double-click (double-tap on the phone) adds a point, which takes the colour already at that spot. Saved palettes were built in 1.2 rather than waiting for the library step.
- 2026-12-06 Types and gradient map (owner, step 1.3): the step is split in two (part A: type switching, gradient dock, warp, Classic, Blobs, Flow and presets; part B: Soft shape and the reference-look check). Classic, Blobs, Flow and Soft shape's fill share one gradient bar, whose stops use palette colours like points do, each with its own opacity. "Shuffle everything" keeps the type. A colour can always be removed: its points and stops switch to the nearest other colour.
- 2026-12-07 Soft shape dropped (owner, after trying it in step 1.3 part B): Sunset has 4 types (Freeform, Classic, Blobs, Flow); the S-shape reference look goes with it. The design format stays at version 2. The renderer fix found while building it (texture units) was kept.
- 2026-12-07 Effects (owner, step 1.4): grain "Background" means under the halftone dots and iridescence, "Everything" on top of all effects; Adjust shows its sliders in the panel instead of a separate window. Design format version 3.
- 2026-12-07 Exploring (owner, step 1.5): shuffle scopes are Everything, Colours, Composition, Effects and Type; colour modes are New (harmony and mood), Reorder and Shift hues. The history strip is kept on the device (unstarred items drop off after 60, starred ones stay). Copy link sits in the Library tab; links are `#design=1.` plus the compressed design, no package needed. Design format stays at version 3.
