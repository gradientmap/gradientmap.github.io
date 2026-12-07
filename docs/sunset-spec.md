# Sunset: feature specification

Sunset makes gradients a designer can drop straight into Figma or Affinity: still images now, motion loops in phase 2. Read the section you need before each build step. The interface is in `ui-spec.md`.

## 1. Gradient types (phase 1)

Four engines. Presets are saved settings that appear in the type picker's preset list and in shuffle; they are not separate engines.

| Type | Kind | How it works | Presets to include |
| --- | --- | --- | --- |
| **Freeform** (default) | Direct colour | Colour points placed anywhere; each pixel blends nearby points. Points can be added, moved, recoloured, resized (spread) and deleted | Dusk, Peach glow, Neon night, Pastel |
| **Classic** | Direct colour | Linear, radial, conic or diamond (a shape choice), up to 32 colour stops with opacity, draggable direction or centre handle | Plain linear, Soft radial, Conic sweep |
| **Blobs** | Gradient map | 4 to 8 large soft blobs at seeded positions; softness and edge warp change their character | Soft glow (2 to 4 huge, very soft blobs), Organic (warped edges, tighter falloff) |
| **Flow** | Gradient map | Domain-warped noise mapped through the gradient map, giving liquid streaks and swirls | Liquid, Aurora (directional stretch, light bands), Holographic (spectrum map plus iridescence), Flames (vertical stretch) |

**Freeform blending is the biggest risk.** Simple distance blending makes dents and bullseyes around points. Prototype two or three methods (for example, Gaussian falloff with normalised weights, or smoothed inverse-distance with a softness setting) and let the owner choose by eye in step 1.1.

## 2. Colour

- **One palette per design** of up to about 8 colours. Hex input, colour picker, "New palette" (generator), "From image" (local file, colours extracted with k-means in OKLab), eyedropper (desktop Chrome only; hide where unsupported), saved palettes.
- **The colour rule:** direct-colour types colour their points or stops from the palette. Gradient-map types (Blobs, Flow) run a value through the **gradient map**, a bar of colour stops in the bottom dock. Stops are draggable; stops close together make sharp bands. Dock actions: even spacing, reverse, add from palette by dragging, remove stop. The dock shows only what the current type uses. Classic, Blobs and Flow share this one bar; its stops use palette colours, each with its own opacity.
- Transparent colours and stops are allowed; when present, the export panel offers "Keep transparency".
- Blending happens in OKLCH. There is no user setting for the blend space.
- **Palette generator** (used by "New palette" and by shuffle): reorder current colours, shift all hues together, or build a harmony around a locked colour (similar, opposite, triadic). Optional constraints: warm/cool, dark/light, muted/vivid.

## 3. Shape controls (all types)

- **Warp** is a modifier available on every type: amount, scale, direction, stretch. It is how a plain linear gradient becomes flames, or Flow becomes vertical waves.
- Per-type settings: Freeform softness and point spread; Classic shape, angle, centre; Blobs count, softness, edge warp; Flow complexity, detail, sharpness.
- Global adjustments: hue, saturation, contrast, brightness.

## 4. Effects (phase 1)

Effects are stacked cards, each with an on/off switch and its own settings. Any combination works with any type. Sizes are relative to the canvas.

| Effect | Settings |
| --- | --- |
| Grain | Amount, size (fine to coarse), mono or colour, apply to background only or whole image |
| Halftone | Cell size, angle, dot shape (round, square, line), mode: dark, light, **print look** (CMY-style colour dots). Port from the story maker |
| Iridescence | Strength (0 = album colours only), band frequency, hue shift. Port from the story maker |
| Blur | Amount |
| Vignette | Strength, size |
| Dither | Automatic at export, subtle; switch in advanced settings |
| Adjust | Hue, saturation, contrast, brightness: its own section under the effect cards, sliders in the panel |

Built in step 1.4. Drawing order: adjust, iridescence, blur, grain (when it covers the background only), halftone, vignette, grain (when it covers everything). **Grain covers "Background"** puts the grain under the halftone dots: it shows on the ground between the dots and the dots stay clean. Halftone dot sizes match the tone (a dot's area is the ink share), and large dots may reach into neighbouring cells. Shuffle never switches halftone or iridescence on or off; it only changes their settings. None of these effects is heavy enough to need a Simple-quality limit: a 4096 × 4096 export with every effect on takes about 3.5 s in 49 strips on the owner's PC.

Grain tooltip: fine grain can turn blotchy after Instagram's compression; a coarser size survives better.

## 5. Exploring: shuffle, variations, history

- **Shuffle** button (and spacebar on desktop) with a scope: everything, colours, composition (points, warp, scale), effects, type. Each inspector section also has its own shuffle button.
- **Locks** on every setting, every colour and every point. Shuffle never changes locked items.
- **Intensity** slider from Nudge (small changes around the current design) to Wild (fresh values within each setting's shuffle range).
- **Near-repeat avoidance:** compare a tiny thumbnail of each new result with recent ones and skip results that look too similar. No controls.
- **Variations grid:** 9 results at once around the current design. Pick one to use it, or "More like this" to make 9 new nudges around it. A round counter shows progress. All variations go into the history strip.
- **History strip** under the canvas: recent states including every shuffle and variation. Click to jump back; star to keep; "Compare with starred" shows a before/after.
- **Undo/redo** for everything, about 100 steps. **Reset** per setting (icon appears when changed), per section and for the whole design (itself undoable).

## 6. Library, links, autosave

- **Library** (left panel tab): save the current design with a name; list shows thumbnail, name, type, ratio, date; search; rename, duplicate, delete. Built-in presets live here too, read-only.
- **Saved palettes** in the library.
- **Backup:** export all library items and palettes as one JSON file; import merges by id. The UI says designs are saved on this device only.
- **Shareable link:** "Copy link" puts the full design (settings only) after the `#`, compressed and versioned.
- **Autosave** keeps the current design on the device continuously; no UI beyond restoring it on open.

## 7. Canvas and export

- **Ratio picker:** 1:1, 4:5, 9:16, 16:9, 3:2, custom. Changing ratio rearranges the design sensibly (relative positions, aspect-correct distances).
- **Export panel:** formats PNG, JPEG, WebP, CSS. Size by longest side with quick picks 1080, 1920, 2160, 3840, 4096 plus custom (max 4096 Full, 2048 Simple). Shows final pixel size and a note that Figma scales images above 4096 px down. Quality slider for JPEG and WebP only. Editable file name, default `sunset-<preset-or-type>-<size>.<ext>`. Buttons: Copy image (always PNG), Download.
- **CSS export:** exact for Classic; other types produce a layered-gradient approximation labelled "approximate".
- Footer line in the panel: "Everything you export is yours. Files contain no hidden data."

## 8. Quality limits

| | Simple | Full |
| --- | --- | --- |
| Preview resolution | Reduced | Full, reduced while dragging |
| Max export | 2048 px | 4096 px |
| Heavy effects (later foil, strong warp detail) | Off or lower detail | On |

The speed test decides the default; a badge in the top bar shows the level and opens the override and re-test.

## 9. Reference looks Sunset must reproduce

The owner supplied seven reference pictures. Sunset recreates each look as its own original result, not a copy. The S-shape look was dropped with Soft shape (2026-12-07).

| Look | How Sunset makes it |
| --- | --- |
| Teal-black with orange flames at the bottom | Flow + vertical stretch, map dark to teal to orange to red, grain |
| Soft pink, yellow and purple clouds | Flow or Blobs with low warp, warm map, fine grain |
| Dark swirls with thin orange-red bands | Flow with high warp, stops placed close together |
| Rainbow with a black wave, chunky grain | Flow, spectrum map with a dark stop, coarse grain |
| Purple top, orange bottom with vertical spikes | Classic linear + warp with vertical stretch, blur, grain |
| Crinkled holographic foil | Foil (phase 1.5) |

**Check after step 1.3** (each look built in the app by eye; foil waits for 1.5):

| Look | Result and recipe |
| --- | --- |
| Flames | Works: the **Flames** preset (Flow, stretch 0.85, direction 180°, ramp 0.65). |
| Clouds | Works with Flow: complexity about 0.15, sharpness 0, size 0.7, pastel purple, pink, yellow and cream stops, fine grain. With Blobs the colours must sit in the upper half of the bar, because blobs only use that half (the lower end is the background); many large blobs average into one flat colour. |
| Dark swirls, thin bands | Works: Flow complexity 0.8, size 1.6, sharpness 0.15; dark stops with orange and red stops 3% apart around 0.5 and 0.78. |
| Rainbow with a black wave | Works: Flow with rainbow stops and two black stops close together in the middle, direction 180° and **ramp 0.9** so the rainbow runs top to bottom; coarse grain (size 3, amount 0.3). Without the ramp, Flow mostly shows the middle of the bar. |
| Purple top, orange spikes | Works: Classic linear 180°, warp on with amount 0.7, **size 0.3**, direction 0°, stretch 1, blur 0.15, grain. Larger warp sizes give broad waves instead of spikes. |

## 10. Later phases

- **1.5 Foil:** treat noise as a bumpy surface, light it (highlights, soft shadows) and add angle-based rainbow colour. Build the lighting as a reusable piece of the effects stack.
- **1.5 Deeper halftone:** ellipse, diamond, cross and ring dots; two chosen colours or dots coloured by the gradient; size driven by brightness, a channel or noise; min/max dot size; softness; per-channel angles and a black channel in print look; dots warped with the gradient; random dither mode; opacity and blend mode.
- **1.5 Deeper iridescence:** physical (thin-film) or spectrum colour model; driven by brightness, edges, noise or a direction; apply everywhere, highlights only or edges only; band sharpness; blend mode.
- **2 Motion:** the bottom dock becomes a timeline. Loop length, speed, seamless looping. Export MP4 and WebM (via Mediabunny, MPL-2.0), GIF, and PNG sequence (zip) for transparent loops. Note: Figma needs a paid plan for video; PNG sequences are the reliable route for transparency in video apps.
- **2.5 True mesh:** a grid of points (for example 4×4) joined by bendable curves; colour flows along the grid. An alternative mode to Freeform, using the same on-canvas editor.
- **3:** layers with blend modes and opacity; layered PSD and PDF; 16-bit PNG (float rendering plus a 16-bit encoder; useful in Affinity); TIFF; SVG for linear and radial; shuffle ranges per slider and named shuffle profiles.
