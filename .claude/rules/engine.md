# Engine rules

The shared engine in `src/core` is what every tool and every later phase stands on. These rules prevent rebuilds.

1. **One settings definition per tool.** Each setting is declared once: id, label, section, kind, default, range, step, shuffle range, lockable, quality limit, animatable. Controls, reset, locks, shuffle, undo, library items and links all read from it. Never hard-code a setting anywhere else.
2. **Versioned design format.** A design is one JSON document with a `version` field. Positions are stored relative to the canvas (0 to 1); distances are measured so circles stay circles when the ratio changes. Colours are stored in OKLCH. Every change to the format comes with an upgrade step for older versions, and a test. Never rename or remove a setting without one.
3. **History.** Every change goes through the store. One drag, one slider movement or one shuffle is one undo step. The history strip records shuffles and variations; starring keeps an item. Images never go into history.
4. **Generator interface.** A generator is a shader, its settings, its data (points, curves, sent to the GPU as uniforms or textures), optional on-canvas handles and a thumbnail. There are two kinds: direct colour (Classic, Freeform, Soft shape, later True mesh) and value-through-gradient-map (Blobs, Flow). The interface shows only the colour control the current type uses; both draw from the same palette.
5. **Time is built in.** Every generator takes a time input and a loop length. Noise must loop seamlessly (move through noise space in a circle). Phase 1 renders with time held still.
6. **Same seed, same image, every device.** Seeded random on the CPU (for example mulberry32). Integer-based hash noise in shaders using WebGL2 unsigned integer maths, at high precision. Never use `fract(sin(...))` hashes.
7. **Resolution independence.** Every size inside a generator or effect (grain, halftone cells, blur, warp scale) is relative to the canvas. One render function serves preview and export; only the scale changes.
8. **Safe exports.** Render heavy exports in horizontal strips to stay under the roughly 2-second GPU limit on Windows. Handle `webglcontextlost` and `webglcontextrestored`. Cap exports at 4096 px longest side in Full quality and 2048 px in Simple.
9. **Colour.** Blend in OKLCH by default. Pull colours a screen cannot show back into sRGB range. Exports are sRGB. Hex input and output always round-trip exactly. Add subtle dither at export (switchable in advanced settings).
10. **Quality limits.** A speed test of about one second runs on first visit and is stored per device, with a manual override and a re-test button. Limits change preview resolution, maximum export size and which heavy effects run, never the layout.
11. **Shared code stays shared.** `src/core` and `src/ui` never import from `src/tools/`. Tool-specific code stays in its own folder.
12. **Tests that must exist:** design-format upgrades, preview versus export (compare a scaled-down export), same-seed determinism, shuffle respecting locks, link round-trip.
13. **WebGL2 is required.** If it is missing, show a clear message instead of a blank page.
