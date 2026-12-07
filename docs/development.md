# Development notes

For the owner and anyone working on the code. The README is for people using the tools; everything about building lives here.

## What you need

- **Node.js 24** (includes npm) and **Git**.
- A terminal in the project folder. In the Claude desktop app, Claude runs these commands for you.

## First time on a new computer

```
npm ci
```

This installs the exact package versions recorded in `package-lock.json`.

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the dev server at http://localhost:5173/ . Pages reload when files change. |
| `npm run dev -- --host` | Same, but also reachable from your phone on the same Wi-Fi. Use the "Network" address it prints. |
| `npm test` | Runs the tests once. |
| `npm run build` | Type-checks, builds the site into `dist/`, then runs the privacy check. |
| `npm run preview` | Serves the built `dist/` folder at http://localhost:4173/ , like the live site. |

## Pages

The site is a multi-page Vite build. Each page has its own HTML file and entry script:

| Address | HTML | Entry |
| --- | --- | --- |
| `/` | `index.html` | `src/home/main.tsx` |
| `/sunset/` | `sunset/index.html` | `src/tools/sunset/main.tsx` |
| `/dev/engine.html` (dev server only) | `dev/engine.html` | `src/dev/engine.ts` |

A new tool gets a new folder with an `index.html`, an entry in `build.rollupOptions.input` in `vite.config.ts`, and its code in `src/tools/<tool>/`.

## Privacy lock (Content Security Policy)

- The policy is defined once, in `config/csp.ts`. A small plugin in `vite.config.ts` adds it as a `<meta>` tag to every page, in the dev server and in the build, so the dev server already behaves like the live site. Every HTML page must contain `<meta charset="UTF-8" />`; the policy goes right after it.
- `scripts/check-dist.mjs` runs at the end of every build. It fails the build if a page is missing the exact policy, has an inline script, or links to another site, or if a stylesheet loads anything from another site.
- `build.assetsInlineLimit` is 0 so fonts are never turned into `data:` URLs (the policy only allows fonts from the site itself).
- The React fast-refresh plugin is deliberately not used: it needs an inline script, which the policy blocks. Pages reload fully on change instead.

## Fonts

Inter comes from `@fontsource/inter` and is bundled with the site. Its licence is kept at `public/licenses/Inter-OFL.txt` and published at `/licenses/Inter-OFL.txt`. If the font package is updated, copy its `LICENSE` file there again.

## Deploying

- Pushing to the `main` branch on GitHub runs `.github/workflows/deploy.yml`: install, tests, build (with privacy check), then publish to GitHub Pages. If any step fails, nothing is published.
- Progress and errors are on the repository's **Actions** tab.
- The live site is https://gradientmap.github.io/ . After a deploy it can take a minute to update; a hard refresh (Ctrl+F5) helps.

### One-time GitHub setup (already done once per repository)

1. On github.com open the repository, then **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.

### Keeping your email private in commits

The repository is public and every commit shows the author's email. This project sets its own commit email to the GitHub "noreply" address:

```
git config user.email "<id>+<username>@users.noreply.github.com"
```

Find your own noreply address on github.com under **Settings → Emails** ("Keep my email addresses private"). Turning on "Block command line pushes that expose my email" there adds a safety net.

## Shared engine (`src/core`)

The parts every tool builds on. `src/core` and `src/ui` never import from `src/tools/` (a test checks this).

| File | What it does |
| --- | --- |
| `color.ts` | OKLCH colours, hex in and out (always round-trips exactly), pulling out-of-range colours back into sRGB. |
| `settings.ts` | The settings definition. A tool declares each setting once with `number`, `choice`, `toggle` or `color` inside `defineSettings`. Defaults, clean-up of stored values, quality limits and visibility all come from it. |
| `design.ts` | The versioned design format: `defineDesignFormat` with the tool's settings, its data and its upgrade steps. `parse` upgrades and checks any stored design. |
| `store.ts` | `createDesignStore`: a Zustand store with undo and redo (100 steps), gestures that group a drag into one step, resets, and locks (kept outside undo). |
| `storage.ts` | On-device storage in IndexedDB (database `procedural-designs`, keys start with the tool id). `memoryStorage` is the stand-in used by tests. |
| `autosave.ts` | Saves the current design and locks shortly after each change and when the page is hidden; `restoreAutosave` brings it back on open. |
| `library.ts` | Named designs, built-in presets (read-only), saved palettes, and backup export and import (merges by id, newer wins). |
| `palette.ts` | Palette tools on OKLCH colours: blending two colours, harmonies (similar, opposite, triadic, random) around locked colours with a warm/cool, dark/light and muted/vivid mood, reordering dark to light, shifting hues, and the colours of a picture (k-means in OKLab with a fixed seed, so the same picture always gives the same colours). |
| `shuffle.ts` | Shuffle: new values inside each setting's shuffle range, never touching locked settings; `amount` goes from a nudge (0.05) to wild (1). Scopes say what a shuffle changes: Everything (all sections except settings marked `shuffleAlone`, plus a new seed) or a list of sections. `shuffleDesign` shuffles a whole design in a scope and calls the tool's data hook once per section, so the tool can shuffle its own data (Sunset's palette and points). Colour modes (`ColourShuffle`): New colours in a harmony and mood, Reorder, or Shift hues. |
| `repeats.ts` | Near-repeat check: each shuffle result is drawn as a 16×16 thumbnail and compared in OKLab with the current design and the last history items. Too close, and another try is made (up to 6). The allowed distance grows with the intensity, so a nudge may stay close but a wild shuffle must look new. |
| `strip.ts` | The history strip store: shuffles and variations in order, starring, clearing unstarred items. Kept on the device (IndexedDB key `<tool>:history`); unstarred items beyond 60 drop off oldest first, starred ones stay. Stored designs are upgraded on load; unreadable ones are skipped. Holds designs only, never images. |
| `link.ts` | Shareable links: `#design=1.<data>`, where the data is the design (tool, version, seed, ratio, settings, data, nothing else) as JSON, compressed with the browser's own `CompressionStream` (deflate-raw) and written in URL-safe base64. The `1` is the link format version. Opening a link upgrades older designs; damaged links, links from a newer version and links for another tool give a clear message. Unpacking stops at 512 KB. |

### Rendering engine (`src/core/render`)

| File | What it does |
| --- | --- |
| `random.ts` | Seeded random on the CPU: `mulberry32`, `createRandom(seed)`, and `deriveSeed(seed, 'purpose')` so each use of randomness has its own stream. Tests pin known values: changing this file changes every saved design. |
| `noise.ts` | Integer hash noise for shaders (PCG hash, gradient noise in 3D and 4D, `pd_loopNoise` for seamless loops) plus a TypeScript copy for tests. No sine-based hashes anywhere (a test scans the code). |
| `color-glsl.ts` | OKLab/OKLCH maths for shaders, matching `color.ts`, with gamut mapping and sRGB encoding. |
| `types.ts` | The generator interface (`direct` colour or `map` value through the gradient map), effects, and `Scene` (generator + input + effects + time). |
| `gradient.ts` | Gradient map stops blended in OKLCH into a 1024-entry lookup table. |
| `shader.ts` | Wraps generator and effect snippets into full WebGL2 shaders with shared helpers (`pd_uv()`, `pd_units()`, `u_time`, `u_loop`, `u_seed`). |
| `gl.ts` | Context options, the WebGL2 check and its message, shader compiling with readable errors, uniforms set by name, drawing targets. |
| `renderer.ts` | `createRenderer(canvas)`: `render()` draws the preview onto the canvas; `renderPixels()` draws any size up to 4096 in tiles and returns pixels. Recovers from a lost graphics context. A generator may hand in several data textures; each texture unit is made active before its texture is uploaded, or the upload would replace the previous one. |
| `tiles.ts` | Plans export tiles (full-width strips, or a grid) with a margin so effects like blur join seamlessly. `sizeForRatio`. |
| `effects.ts` | The effects stack, in drawing order: adjust (hue, saturation, contrast, brightness in OKLab), iridescence, blur, background grain, halftone (round, square or line dots; dark, light or print look with cyan, magenta and yellow screens), vignette, grain. `EFFECTS` is the stack, `EFFECT_CARDS` the order of the cards in the panel, `ditherSetting` the switch for the dither in the last pass (passed on as `Scene.dither`). Grain is one set of settings drawn by two effects: `grain` on top of everything, or `grain-background` under the halftone when "Grain covers" is Background. Halftone and iridescence are ported from the story maker and work on sRGB-encoded colour; neither uses GPU derivatives (`fwidth`, `dFdx`), so tiles and GPUs agree. |
| `image.ts` | Downscale and compare pixels, detect transparency, encode PNG/JPEG/WebP (no metadata is written). |
| `warp.ts` | Warp for any generator: `warpSettings(section)` declares the Warp switch with amount, scale, direction and stretch; `withWarp(generator)` wraps a generator so it draws at positions pushed by looping noise. The generator's own `pd_generate` / `pd_value` is renamed with a `#define` and called from a wrapper, so generators need no changes. |
| `quality.ts` | The speed test, the stored result (localStorage key `procedural-designs:quality`), override, re-test, and the limits per level. |

Conventions every generator and effect follows:

- `pd_uv()` is 0–1 across the whole picture with (0, 0) at the top left, also inside a tile of a large export. Distances use `pd_units()`, where the shorter side is 1, so circles stay circles.
- In-between results are linear sRGB with premultiplied alpha in half-float textures (8-bit sRGB-encoded on GPUs without float targets). The last pass encodes sRGB and adds subtle dither.
- Every size is relative to the canvas: work from `u_unit` (the shorter side in pixels) or `frame.unit`, never fixed pixels.
- An effect that reads neighbouring pixels must declare `margin`, or tiled exports will show seams.
- Phase 1 renders with time 0; noise that should move later uses `pd_loopNoise`.

### Engine tests that need a GPU

Vitest runs in Node, which has no WebGL, so shader compiling, same-seed determinism, preview-versus-export, tiled-versus-whole and lost-context recovery are tested in the browser instead. With `npm run dev` running, open http://localhost:5173/dev/engine.html . It runs the checks in `src/core/testing/selftest.ts` and shows PASS or FAIL for each, then the speed score and how long a 4096 × 4096 export takes. This page is only served by the dev server; it is never built or deployed. Run it after changing anything in `src/core/render`.

### Quality level and the speed test

The speed test draws a Flow-like test pattern for about a second (a quarter of it warming the GPU up) and scores millions of pixels per second. A score of `FULL_QUALITY_SCORE` (40) or more gives Full; software rendering always gets Simple. A typical integrated laptop GPU scores roughly 80–350, depending on its power state. The quality badge in Sunset's top bar shows the level and the score, and offers a re-test; if a device gets the wrong level, adjust the threshold in `quality.ts`.

### Changing what a design stores

Users' autosaves, library items and backups hold older designs, so every change to the stored shape needs an upgrade step:

1. Raise `version` in the tool's `defineDesignFormat`.
2. Add an upgrade step keyed by the old version, for example `upgrades: { 3: (doc) => ({ ...doc, settings: { ...renamed } }) }`. It receives a copy of the stored JSON and returns it in the new shape.
3. Add a test that opens a stored document from the old version, written out as JSON (see `src/core/testing/demo-format.ts` and `design.test.ts`).

Missing settings get their default when a design is read, so the step for a newly added setting can return the document unchanged; it still gets a version and a test, as the engine rules say. Renaming or removing a setting must move or convert its value in the step, because settings with unknown ids are dropped when a design is read.

## Interface kit (`src/ui`)

Shared by every tool. Controls are built from the settings definition, so a tool never writes a slider by hand: it declares its settings and places sections.

| File | What it does |
| --- | --- |
| `base.css` | Inter and the theme colours from `docs/ui-spec.md`. Each colour is written once as `light-dark(light, dark)`; the theme picks one. A tool sets its own `--accent`, `--on-accent` and `--accent-soft` (Sunset's are in `src/tools/sunset/sunset.css`). |
| `kit.css` | Styles for controls and the layout shells. Phone layout below 760 px wide; touch screens and the phone layout get 44 px buttons. |
| `theme.ts` | Auto (follow the system), Light or Dark, remembered on this device (localStorage `procedural-designs:theme`) and set as `<html data-theme>`. Call `initTheme()` before the first render. |
| `editor.tsx` | `EditorProvider` hands the tool's store and settings to every control; `useDesign` reads from the store. Also holds shuffle (strength, scope, colour mode, near-repeat avoidance, one undo step per shuffle, recording into the history strip), `variants()` for the variations grid, `openDesign` (open a design as one undo step), and which design is being compared. A tool with its own design data (Sunset's palette and points) passes `data` hooks, so shuffle, lock-all and section reset include that data too. `useGesture` turns a drag into one undo step. |
| `controls/ColorField.tsx` | Swatch with the browser's colour picker plus a hex box (Enter or leaving the box applies it). One picker session is one undo step. |
| `controls/GradientBar.tsx` | The gradient bar with draggable stops: drag to move, double-click or double-tap to add, arrows/Home/End to move, Delete to remove, Escape to let go. `positionOnBar` and `overBar` let a tool drop things onto it (Sunset drops palette colours). |
| `canvas/DirectionLayer.tsx` | A centre handle and a knob joined by a dashed line, for direction and size (Classic). A knob outside the canvas is drawn at the edge. Arrows move the focused handle. |
| `controls/ValueSlider.tsx` | A plain slider for values that are not settings (a point's spread, shifting hues), with the same one-drag-one-step hooks. |
| `canvas/PointLayer.tsx` | The on-canvas editor for colour points, laid over the preview. Drag to move (mouse, pen, touch), drag the ring's knob for spread, double-click or double-tap empty space to add, arrows to move (Shift for bigger steps), `[` `]` for spread, Delete to remove, Escape to let go. The ring uses the `cqmin` container unit, so it stays a circle at every ratio. Maths in `canvas/geometry.ts` (tested). |
| `pick-colour.ts` | The eyedropper (shown only where the browser has one: desktop Chrome and Edge) and reading a picture the user opens, shrunk to 160 px on a hidden canvas. The picture never leaves the page and is never stored; only the colours taken from it are. |
| `controls/SettingRow.tsx` | One row per setting: slider with exact value box (number), switch (toggle), buttons or dropdown (choice), swatch and hex box (colour), plus reset and lock. A drag, a held arrow key or one colour-picker session is one undo step. |
| `controls/SectionPanel.tsx` | A whole section: title with shuffle, lock-all and reset buttons, then its rows. A toggle that other settings depend on becomes a card (Grain with its amount and size). Settings marked `advanced: true` wait behind "More settings". A setting's `when` can be one condition or a list (all must hold), so a setting can depend on the type and on a toggle at once. Settings marked `shuffleAlone` (Sunset's type) are skipped by "Shuffle everything" and change only when their own section is shuffled. |
| `shell/EditorLayout.tsx` | The desktop and phone shells. Tools fill the slots: canvas, left panel, dock, inspector, phone tabs. |
| `shell/TopBar.tsx`, `RatioPicker.tsx`, `QualityBadge.tsx`, `ThemeButton.tsx`, `UndoRedo.tsx` | Top bar parts. The ratio chip unfolds on click and folds 2.5 s after the pointer leaves; ratio changes are undoable; the quality badge shows Full or Simple, lets you override it and re-runs the speed test (on phones it also holds the theme choice). |
| `shell/Shuffle.tsx` | Shuffle icon buttons for the top bar (Shuffle, 9 variations, Shuffle options) and the floating Shuffle window (what to shuffle, Nudge to Wild, colour mode with harmony and mood), plus the phone action row. |
| `shell/HistoryStrip.tsx` | The history strip under the canvas: a thumbnail per shuffle or variation, click to go back (one undo step), star to keep, "Compare with starred", and Clear (unstarred only, asks first). |
| `shell/Compare.tsx` | Compare: the starred design laid over the preview with a divider to drag (or arrow keys), Escape or "Done comparing" to close. |
| `shell/Variations.tsx` | The 9 variations dialog: a big preview of the selected one, a 3×3 grid, arrows or 1–9 to pick, "Shuffle 9 again", "More like this" (the next round around the selected one), and "Use variation N". All nine go into the history strip. On the phone it fills the screen. |
| `library/LibraryPanel.tsx` | The Library tab: search, Copy link, My designs (save, open, rename, duplicate, replace, delete), saved palettes, built-in presets (read-only, can be copied), and backup export and import. |
| `links.ts` | Copy link (with a box to copy by hand where the clipboard is not allowed) and opening a link: the design opens as one undo step and the `#` part is cleared from the address. |
| `thumbnails.ts`, `DesignThumb.tsx` | Small pictures of designs (history strip, variations, library) drawn one at a time by a shared hidden renderer and kept in memory only. |
| `Dialog.tsx` | A modal dialog on the browser's own `<dialog>`: Escape or a click outside closes it. |
| `controls/Segmented.tsx` | A row of buttons that work as one radio choice. |
| `explore.css` | Styles for the history strip, compare, variations, library and menus. |
| `Tooltip.tsx` | `TipButton`: icon button with a tooltip (name, description, shortcut) on hover or keyboard focus; Escape hides it. |
| `FloatingPanel.tsx` | Floating tool windows: drag by the title bar, close with × or Escape, position kept while the page is open. |
| `shell/CanvasStage.tsx` | Fits the canvas to the space in the design's ratio and draws the preview with the shared renderer. |
| `hooks.ts` | Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) and Space to shuffle; text fields keep their own. |
| `toast.tsx` | Short messages such as "Undone: Warp", read out by screen readers. `comingLater()` is used by placeholder buttons. |

Placeholders for later steps (export) are real buttons that say which step brings them.

Accessibility rules the kit follows: real buttons, inputs and labels; icon buttons have names; text contrast at least 4.5:1 and control outlines (`--border-strong`) at least 3:1 in both themes; everything works by keyboard with a visible focus ring; per-setting reset and lock buttons appear on hover or keyboard focus on computers and are always shown on touch screens; a locked setting always shows its lock.

## Sunset (`src/tools/sunset`)

| File | What it does |
| --- | --- |
| `design.ts` | Sunset's settings definition and design format (tool `sunset`, version 3). The `type` setting picks the generator (Freeform, Classic, Blobs, Flow) and each type's settings show only for it. The design data is a palette (up to 8 colours, each with an id), 2 to 8 points and 2 to 32 gradient stops; points and stops each point at a palette colour, so several can share one colour. Stops also have a place (0–1) and their own opacity. Version 1 designs get one evenly spaced stop per palette colour; version 2 designs get the step 1.4 effects switched off or neutral, so they look as before. Locks for single colours and points are stored as `colour:<id>` and `point:<id>`. `sunsetScene` turns a design into what the renderer draws. |
| `edit.ts` | Every change to the palette, points and stops as a pure function (add, remove, move, spread, recolour, even spacing, reverse, apply a whole palette, section reset). A new point or stop takes the colour the picture or bar already has there. A colour stays while any point or stop uses it; removing a colour switches its points and stops to the nearest other colour. |
| `types/classic.ts`, `types/blobs.ts`, `types/flow.ts` | The Classic (linear, radial, conic, diamond along the stops), Blobs (seeded soft blobs through the gradient map) and Flow (domain-warped noise through the gradient map) generators, each with a CPU copy of its maths for the tests. Every type is wrapped with warp in `design.ts`. |
| `presets.ts` | The built-in presets (4 Freeform, 3 Classic, 2 Blobs, 4 Flow). Each is a whole design with a fixed seed, kept in the library as a read-only item; picking one keeps the current ratio and is one undo step. |
| `gradient.tsx` | The gradient dock for Classic, Blobs and Flow: the bar, Even spacing, Reverse, the selected stop's colour, place and opacity, and palette chips that can be clicked (recolour the selected stop) or dragged onto the bar (new stop). |
| `fields.tsx` | Small shared fields (the percentage box). |
| `shuffle.ts` | Shuffle for Sunset's data: the palette in the chosen colour mode (new colours in a harmony and mood, reorder, or shift hues; locked colours kept) and the points (new places and spreads, locked points kept), from nudge to wild. Sunset's shuffle scopes (Everything, Colours, Composition, Effects, Type) are declared in `SunsetApp.tsx`. |
| `context.tsx` | The selected point or colour, and the actions the panels call (each one undo step), including opening a design from the library or history. |
| `colours.tsx` | The colour dock: swatches, hex and picker, eyedropper, lock and remove, the palette generator window, From image, and saved palettes (in the library, on this device only). |
| `panels.tsx` | Type picker with presets, the canvas with the right on-canvas editor for the type (points for Freeform, centre and direction handles for Classic), the dock for the type, the point inspector, and the shape, effects and adjust sections. |

The old demo autosave (`sunset-demo:autosave`) is deleted on start.

### Freeform blending (`src/tools/sunset/freeform`)

Freeform uses **Soft cells** (chosen in step 1.1). The other two methods stay in the code as possible extra looks for later. Each is a direct-colour generator on the shared engine:

| File | What it does |
| --- | --- |
| `points.ts` | The colour point (x, y from 0 to 1, OKLCH colour, spread 0.25–3, up to 8 points), packing points into uniforms, how the 0–1 softness slider maps onto each method, a TypeScript copy of each method's weights for the tests, and the smooth-surface solver. |
| `blend.ts` | The three generators: **Soft cells** (each colour holds an area; weights fall off exponentially with a smoothed distance, so edges are equally soft however far apart points are), **Smooth inverse distance** (classic inverse-distance weights with a smoothing radius), **Smooth surface** (thin-plate spline solved on the CPU when points change; weights are kept above zero so no colours outside the palette appear). All three share one OKLCH blend: lightness and chroma are averaged, the hue follows the vivid colours, and chroma drops only where two nearly opposite hues cancel, so the hue never flips in a hard line. |

Distances are measured in distance units (the shorter side is 1), so a point's influence stays round at every ratio. `softCellsColorAt` in `points.ts` is a CPU copy of the Soft cells shader, used to give a new point the colour already under it.

## Homepage (`src/home`) and the tool list

- The cards come from `src/tools/registry.ts`: name, subtitle, description, spectrum (five colours, dark to light), path and status (`live` or `coming-later`). To add a tool to the homepage, add an entry there. A tool that is coming later gets a dashed card with no link and no light. `src/home` may read the registry; `src/core` and `src/ui` never do (a test checks this).
- The story maker links to `/mymusicjourney/`. It is a separate repository served on the same domain, so on the dev server that link shows a "not found" page.
- The film grain comes from `src/home/light.ts`: a 256 px noise tile drawn in the browser with seeded random numbers, turned into a `blob:` address (allowed by `img-src`) and repeated as a fixed background. No image files are needed, and the privacy lock stays untouched.
- The card light is plain CSS in `home.css`. `Home.tsx` sets four variables on each card: `--light-x` and `--light-y` (the cursor, a white radial glow on the glass and on the edge), `--light-angle` (pointing away from the cursor) and `--spectrum-arc` (the tool's colours as conic-gradient stops, from `spectrumArc()` in `light.ts`). `.tool-edge` shows the colours on the 1 px border only, using a mask with the inside cut out; `.tool-shine` repeats them faintly inside the edge, fading towards the middle. `--light-angle` and `--cursor-glow` are registered with `@property` so they can animate.
- The cursor light (`CursorLight` in `Home.tsx`, `.home-cursor-light` in `home.css`) is one fixed 320 px circle drawn over the page with `mix-blend-mode: screen`, so it brightens whatever is under it and never catches clicks. It is moved with a transform at most once per frame, without re-rendering React. It hides when the mouse leaves the window; on touch screens it shows only while a finger is down.
- Behaviour: on hover or keyboard focus, the edge brightens, the description fades in and the light appears. Touch screens always show descriptions; a press lights the card where the finger is, and the light fades 0.9 s after the finger lifts if the tool did not open. With reduced motion, nothing fades or turns, and the light sits in a fixed place near the top-left.
- The homepage is always dark. It loads Inter Light (300) for the headline in addition to the shared weights.

## Tests

Vitest runs every `*.test.ts` file in `src/`, `config/` and `scripts/`. The tests that must exist are listed in `.claude/rules/engine.md`. `src/core/testing/demo-format.ts` is a small made-up tool used only by the core tests. `src/core/testing/scenes.ts` holds two test generators used by the GPU self-test. Tests that need a GPU are described under "Engine tests that need a GPU" above.
