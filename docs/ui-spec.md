# Interface specification

The approved mockups are in `docs/ui-draft/`. They are HTML files with inline styles, exported from a design tool, and they need that tool's runtime, so they will not open as working pages. Read their source as the reference for layout, spacing, colours and wording, then rebuild with the shared interface kit. Never copy their Google Fonts link (see privacy rules) or ship them. The owner can also export screenshots of the mockups into `docs/ui-draft/` if a picture helps.

| Mockup | Shows |
| --- | --- |
| `Main.dc.html` | Desktop editor, Freeform type, point 2 selected |
| `Phone.dc.html` | Phone layout at Simple quality |
| `Export.dc.html` | Export panel |
| `Variations.dc.html` | 9-variation grid |
| `Library.dc.html` | Library tab of the left panel |
| `FlowDock.dc.html` | Bottom dock showing the gradient map (Flow, Blobs) |
| `Home.dc.html` | Procedural Designs homepage with the hover light effect |

## Visual language (tools)

- Modern and neutral so the gradients stand out. Light and dark themes; follow the system setting with a manual switch.
- Font: Inter (bundled). Sizes about 12 to 14 px for controls, 17 px for panel titles.
- Each tool's **accent** comes from its spectrum. Sunset: `#C8325E` (light theme, white text on it), `#F0577F` (dark theme, near-black text on it).
- Theme values used in the drafts:

| Token | Light | Dark |
| --- | --- | --- |
| App background | `#F4F4F5` | `#0E0E11` |
| Panel | `#FFFFFF` | `#17171B` |
| Text | `#18181B` | `#F4F4F5` |
| Quiet text | `#5F5F6B` | `#A1A1AA` |
| Border | `#E4E4E7` | `#2C2C33` |
| Field | `#F1F1F3` | `#222228` |
| Canvas stage | `#E7E7EA` | `#0A0A0C` |
| Accent soft (selected) | `#FBE9EF` | `#33161F` |

- Corners 8 to 10 px on controls, 16 px on dialogs. Thin 1 px borders, no heavy shadows except under the canvas.

## Desktop editor layout

```
Top bar:     Procedural Designs / Sunset [9:16 ›]   [shuffle] [variations] [shuffle options]   undo redo theme [quality badge] [Export]
Left panel:  Types | Library tabs. Type tiles with live mini previews, presets for the selected type.
Centre:      canvas on a neutral stage with draggable colour points
             caption: final size and ratio, hint "click empty space to add a point"
             history strip (thumbnails, star, Compare with starred)
Bottom dock: Colours. Point colours for direct-colour types, gradient map bar for Blobs and Flow.
             New palette, From image, eyedropper, Saved palettes.
Right panel: inspector showing only what applies now:
             selected point (colour, X, Y, spread, lock, reset), then Shape, Effects cards, Adjust.
             Each section has its own shuffle and reset buttons. Advanced settings behind "More settings".
```

- The ratio picker starts folded as a chip showing the current ratio. Clicking it opens the choices inside the top bar, pushing the shuffle buttons aside (on narrow windows the shuffle buttons fold away while the choices are open); they fold away about 2.5 seconds after the pointer leaves, when focus moves elsewhere, or on Escape, and the shuffle buttons move back.
- Shuffle lives in the centre of the top bar as icon buttons: Shuffle, 9 variations, Shuffle options. Icon-only buttons explain themselves in a tooltip on hover or keyboard focus (name, short description, shortcut).
- Tools that need more room open as floating windows, like Photoshop panels: draggable by the title bar, closed with × or Escape, never blocking the editor. Shuffle options is the first (what to shuffle, Nudge–Wild); step 1.5 adds its deeper controls there.
- In phase 2 the bottom dock grows a timeline; leave room for it.
- Export and Variations open as dialogs over the editor.
- Panels collapse and stack at narrow widths; no horizontal scrolling of the page.

## Phone layout

- Top bar: tool name, ratio chip, quality badge, Export.
- Canvas fills the middle. Points have 44 px touch areas.
- Under the canvas: a wide Shuffle button, then Variations, Undo, Redo.
- Bottom sheet with four tabs: Type, Colours, Effects, Shape. No tab may be cut off.
- Touch targets at least 44 px. Sliders must not fight page scrolling.

## Homepage ("prism" style)

The prism is a quality of light, not a picture: do not draw a central triangle with a beam entering and a rainbow leaving.

- Near-black background (`#050506`) with fine film grain and a faint cool haze in the top-left corner.
- Small spaced capitals "PROCEDURAL DESIGNS", "by gradientmap", a light headline and one short paragraph. Draft copy (owner may change): headline "Light, split into tools for design."; paragraph "Free generators for gradients, textures and motion. Shape them, shuffle them, export them, and drop them straight into your designs."
- **Glass cards**, one per tool: frosted, slightly see-through white, thin bright edge, soft highlight along the top edge. Each shows three dots in the tool's colours, the name and a subtitle.
- **Hover or keyboard focus:** the edge brightens and the full description fades in. **The cursor is a light:** a bright white circle with a soft glow follows the mouse everywhere on the page, also outside the cards (the normal pointer stays visible). Over a card, the edge near it turns white, and on the far side, away from the cursor, the tool's own spectrum appears only on the thin edge, with a soft, weak shine of the same colours just inside it. Nothing spills outside the card. With keyboard focus the light sits near the top-left corner.
- On touch screens descriptions are always visible, the light circle shows under the finger while it touches, and a tap triggers the card light. With reduced motion on, no animation.
- Cards come from `src/tools/registry.ts`:

| Tool | Status | Spectrum | Subtitle | Description |
| --- | --- | --- | --- | --- |
| Sunset | Live, `/sunset/` | `#5B2A86 #C2187A #F25C54 #F7931E #FFC93C` | Gradients and motion gradients | From soft glows to liquid swirls. Drag colour points, shuffle until it clicks, export up to 4K. |
| Story maker | Live, `/mymusicjourney/` (separate repo) | `#2B2A8C #5B4FD6 #A86BDB #E79AC9 #FFD3E2` | Album ratings for Instagram stories | Search an album, set your score and favourite tracks, and get a story with a background drawn from the cover. |
| Patterns | Coming later, dashed card, no light | none yet | Coming later | Seamless repeats, geometric tiles and organic textures, on the same engine as Sunset. |

- Footer: the privacy note from the privacy rules, "Everything you export is yours." and "Code under the PolyForm Shield licence."

## Accessibility (all pages)

- Real buttons, links, inputs and labels; icon-only buttons have an accessible name.
- Text contrast at least 4.5:1 in both themes, including small grey labels.
- Everything works with the keyboard, with visible focus.
- Colours that must be told apart also differ in lightness.
