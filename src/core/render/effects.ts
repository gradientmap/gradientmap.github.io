/**
 * The effects stack: adjustments, iridescence, blur, grain, halftone and vignette (step 1.4). Halftone and
 * iridescence are ported from the story maker's background engine and improved: dots are sized so their
 * area matches the tone, neighbouring dots may overlap, edges are smoothed without GPU derivatives (so
 * every tile and every GPU draws the same), and the rainbow is built in OKLCH so all its colours are
 * equally bright.
 *
 * Every size is relative to the canvas (engine rule 7), so a 4096 px export looks like the preview, only
 * sharper. Effects work on any generator; most work on the colour as the screen shows it (sRGB-encoded,
 * not premultiplied), because that is how tones and dots are judged by eye.
 */
import { choice, number, toggle } from '../settings.ts';
import type { SettingValues } from '../settings.ts';
import { defineEffect, type Effect, type FrameInfo } from './types.ts';

const num = (s: SettingValues, id: string, fallback: number) => (typeof s[id] === 'number' ? (s[id] as number) : fallback);
const on = (s: SettingValues, id: string) => s[id] === true;
const str = (s: SettingValues, id: string, fallback: string) => (typeof s[id] === 'string' ? (s[id] as string) : fallback);

/** Helpers every effect pass below shares: to and from the colour the screen shows. */
const DISPLAY_GLSL = /* glsl */ `
// Linear premultiplied → sRGB-encoded, not premultiplied.
vec3 fx_display(vec4 c) { return pd_srgbEncode(c.a > 0.0 ? c.rgb / c.a : vec3(0.0)); }
vec4 fx_fromDisplay(vec3 s, float a) { return vec4(pd_srgbDecode(clamp(s, 0.0, 1.0)) * a, a); }
float fx_luma(vec3 s) { return dot(s, vec3(0.2126, 0.7152, 0.0722)); }
`;

// ---------- Adjust ----------

/** Hue, saturation, contrast and brightness, worked in OKLab so colours keep their character. */
export const adjustEffect = defineEffect({
  id: 'adjust',
  label: 'Adjust',
  settings: (section) => [
    number({ id: 'adjustHue', label: 'Hue', section, default: 0, min: -180, max: 180, step: 1, unit: '°', shuffle: false, help: 'Turns every colour round the colour wheel.' }),
    number({ id: 'adjustSaturation', label: 'Saturation', section, default: 0, min: -1, max: 1, step: 0.01, shuffle: { min: -0.2, max: 0.2 }, help: 'Left for greyer colours, right for more vivid ones.' }),
    number({ id: 'adjustContrast', label: 'Contrast', section, default: 0, min: -1, max: 1, step: 0.01, shuffle: { min: -0.15, max: 0.25 } }),
    number({ id: 'adjustBrightness', label: 'Brightness', section, default: 0, min: -1, max: 1, step: 0.01, shuffle: { min: -0.12, max: 0.12 } }),
  ],
  enabled: (s) => ['adjustHue', 'adjustSaturation', 'adjustContrast', 'adjustBrightness'].some((id) => num(s, id, 0) !== 0),
  passes: [
    {
      id: 'main',
      glsl: /* glsl */ `
uniform float u_hue;        // radians
uniform float u_saturation; // -1 to 1
uniform float u_contrast;   // -1 to 1
uniform float u_brightness; // -1 to 1
vec4 pd_effect() {
  vec4 c = pd_input();
  if (c.a <= 0.0) return c;
  vec3 lab = pd_linearToOklab(c.rgb / c.a);
  // Contrast spreads lightness away from a mid tone; brightness lifts or lowers it.
  float l = (lab.x - 0.55) * (1.0 + u_contrast) + 0.55 + u_brightness * 0.25;
  float cs = cos(u_hue), sn = sin(u_hue);
  vec2 ab = mat2(cs, sn, -sn, cs) * lab.yz * (1.0 + u_saturation);
  return vec4(pd_oklabToLinearInGamut(vec3(clamp(l, 0.0, 1.0), ab)) * c.a, c.a);
}
`,
      uniforms: (s) => ({
        u_hue: (num(s, 'adjustHue', 0) * Math.PI) / 180,
        u_saturation: num(s, 'adjustSaturation', 0),
        u_contrast: num(s, 'adjustContrast', 0),
        u_brightness: num(s, 'adjustBrightness', 0),
      }),
    },
  ],
});

// ---------- Iridescence ----------

/** How far apart, in pixels, colour changes are measured: a fixed share of the canvas, at least 1 px. */
const edgeStep = (frame: FrameInfo) => Math.max(1, Math.round(frame.unit / 400));

/**
 * Rainbow bands that follow the picture's colour changes, strongest along edges, like a soap film.
 * Strength 0 leaves the design's own colours.
 */
export const iridescenceEffect = defineEffect({
  id: 'iridescence',
  label: 'Iridescence',
  settings: (section) => [
    toggle({ id: 'iridescence', label: 'Iridescence', section, default: false, shuffle: false }),
    number({
      id: 'iridescenceStrength',
      label: 'Iridescence strength',
      section,
      default: 0.5,
      min: 0,
      max: 1,
      step: 0.01,
      shuffle: { min: 0.25, max: 0.8 },
      help: 'At 0 only the design’s own colours show.',
      when: { id: 'iridescence', is: [true] },
    }),
    number({
      id: 'iridescenceFrequency',
      label: 'Iridescence bands',
      section,
      default: 2,
      min: 0.5,
      max: 8,
      step: 0.1,
      shuffle: { min: 1, max: 5 },
      help: 'How many rainbow bands run across each change of colour.',
      when: { id: 'iridescence', is: [true] },
    }),
    number({
      id: 'iridescenceHue',
      label: 'Iridescence hue shift',
      section,
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      unit: '°',
      help: 'Slides the rainbow colours along the bands.',
      when: { id: 'iridescence', is: [true] },
    }),
  ],
  enabled: (s) => on(s, 'iridescence') && num(s, 'iridescenceStrength', 0) > 0,
  margin: (_, frame) => edgeStep(frame),
  passes: [
    {
      id: 'main',
      glsl: /* glsl */ `
${DISPLAY_GLSL}
uniform float u_strength;
uniform float u_frequency;
uniform float u_shift;  // 0–1 round the colour wheel
uniform int u_step;     // pixels between the samples that measure colour change
uniform float u_scale;  // turns a change per pixel into a change per canvas
vec3 labAt(ivec2 o) {
  vec4 c = pd_input(o);
  return pd_linearToOklab(c.a > 0.0 ? c.rgb / c.a : vec3(0.0));
}
vec4 pd_effect() {
  vec4 c = pd_input();
  if (c.a <= 0.0) return c;
  vec3 lab = pd_linearToOklab(c.rgb / c.a);
  vec3 dx = labAt(ivec2(u_step, 0)) - labAt(ivec2(-u_step, 0));
  vec3 dy = labAt(ivec2(0, u_step)) - labAt(ivec2(0, -u_step));
  float edge = length(vec2(length(dx), length(dy))) * u_scale;
  float phase = (lab.x * 2.0 + (lab.y + lab.z) * 3.0) * u_frequency + u_shift + edge * 0.3;
  // An even rainbow: one lightness and chroma, the hue turning with the phase.
  vec3 rainbow = pd_srgbEncode(pd_oklabToLinearInGamut(pd_oklchToOklab(vec3(0.75, 0.17, fract(phase) * 360.0))));
  float k = min(1.0, u_strength * (0.3 + 0.7 * smoothstep(0.0, 0.6, edge)));
  // Tint dark tones (like multiply) and lighten bright ones (like screen), so the rainbow shows on every tone.
  vec3 s = fx_display(c);
  float lum = fx_luma(s);
  vec3 holo = mix(s * (0.35 + 1.3 * rainbow), 1.0 - (1.0 - s) * (1.0 - rainbow), lum);
  return fx_fromDisplay(mix(s, clamp(holo, 0.0, 1.0), k), c.a);
}
`,
      uniforms: (s, frame) => {
        const step = edgeStep(frame);
        return {
          u_strength: num(s, 'iridescenceStrength', 0),
          u_frequency: num(s, 'iridescenceFrequency', 2),
          u_shift: num(s, 'iridescenceHue', 0) / 360,
          u_step: step,
          // The story maker measured change per pixel of a 1920 px tall picture, times 0.05.
          u_scale: (frame.unit * 0.05 * 1.6) / (2 * step),
        };
      },
    },
  ],
});

// ---------- Blur ----------

/** Blur radius in pixels: up to 5% of the shorter side. */
const blurRadius = (s: SettingValues, frame: FrameInfo) => num(s, 'blurAmount', 0) * 0.05 * frame.unit;

const BLUR_GLSL = /* glsl */ `
uniform float u_radius; // pixels
uniform ivec2 u_direction;
const int MAX_TAPS = 24;
vec4 pd_effect() {
  if (u_radius < 0.5) return pd_input();
  float sigma = u_radius / 2.5;
  int taps = int(min(ceil(u_radius), float(MAX_TAPS)));
  float spacing = u_radius / float(taps);
  vec4 sum = pd_input();
  float total = 1.0;
  for (int i = 1; i <= MAX_TAPS; i++) {
    if (i > taps) break;
    float x = float(i) * spacing;
    float w = exp(-0.5 * x * x / (sigma * sigma));
    ivec2 o = u_direction * int(round(x));
    sum += (pd_input(o) + pd_input(-o)) * w;
    total += 2.0 * w;
  }
  return sum / total;
}
`;

export const blurEffect = defineEffect({
  id: 'blur',
  label: 'Blur',
  settings: (section) => [
    toggle({ id: 'blur', label: 'Blur', section, default: false }),
    number({ id: 'blurAmount', label: 'Blur amount', section, default: 0.2, min: 0, max: 1, step: 0.01, when: { id: 'blur', is: [true] } }),
  ],
  enabled: (s) => on(s, 'blur') && num(s, 'blurAmount', 0) > 0,
  margin: (s, frame) => 2 * Math.ceil(blurRadius(s, frame)),
  passes: [
    { id: 'horizontal', glsl: BLUR_GLSL, uniforms: (s, frame) => ({ u_radius: blurRadius(s, frame), u_direction: [1, 0] }) },
    { id: 'vertical', glsl: BLUR_GLSL, uniforms: (s, frame) => ({ u_radius: blurRadius(s, frame), u_direction: [0, 1] }) },
  ],
});

// ---------- Halftone ----------

export const HALFTONE_SHAPES = [
  { value: 'round', label: 'Round' },
  { value: 'square', label: 'Square' },
  { value: 'line', label: 'Lines' },
] as const;

export const HALFTONE_MODES = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'print', label: 'Print look' },
] as const;

/** Halftone cell size in pixels: the setting is a percentage of the shorter side. */
const cellSize = (s: SettingValues, frame: FrameInfo) => (num(s, 'halftoneSize', 1.5) / 100) * frame.unit;

/**
 * Dots on a rotated grid, sized by the picture's tone. Dark: coloured dots on a dark ground, bigger where
 * the picture is bright. Light: coloured dots on a pale ground, bigger where it is dark. Print look:
 * cyan, magenta and yellow ink dots on paper, each on its own angle, like a magazine page.
 */
export const halftoneEffect = defineEffect({
  id: 'halftone',
  label: 'Halftone',
  settings: (section) => [
    toggle({ id: 'halftone', label: 'Halftone', section, default: false, shuffle: false }),
    number({
      id: 'halftoneSize',
      label: 'Halftone cell size',
      section,
      default: 1.5,
      min: 0.3,
      max: 8,
      step: 0.1,
      unit: '%',
      shuffle: { min: 0.8, max: 4 },
      help: 'Distance between dots, as a share of the canvas’s shorter side.',
      when: { id: 'halftone', is: [true] },
    }),
    number({ id: 'halftoneAngle', label: 'Halftone angle', section, default: 45, min: 0, max: 90, step: 1, unit: '°', when: { id: 'halftone', is: [true] } }),
    choice({ id: 'halftoneShape', label: 'Halftone dots', section, default: 'round', options: HALFTONE_SHAPES, when: { id: 'halftone', is: [true] } }),
    choice({
      id: 'halftoneMode',
      label: 'Halftone mode',
      section,
      default: 'dark',
      options: HALFTONE_MODES,
      help: 'Dark: colour dots on a dark ground. Light: colour dots on a pale ground. Print look: cyan, magenta and yellow ink dots.',
      when: { id: 'halftone', is: [true] },
    }),
  ],
  enabled: (s) => on(s, 'halftone'),
  // A pixel looks at the centres of its own and its neighbouring cells, and around them.
  margin: (s, frame) => Math.ceil(2 * cellSize(s, frame)) + 2,
  passes: [
    {
      id: 'main',
      glsl: /* glsl */ `
${DISPLAY_GLSL}
uniform float u_cell;  // pixels
uniform float u_angle; // radians
uniform int u_shape;   // 0 round, 1 square, 2 lines
uniform int u_mode;    // 0 dark, 1 light, 2 print look

// The picture's colour around a point (whole-picture pixels): four samples, so one stray pixel or a
// fleck of grain does not decide a whole dot.
vec4 ht_sample(vec2 p) {
  float r = u_cell * 0.25;
  ivec2 here = ivec2(floor(pd_pixel()));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i == 0 || i == 2 ? -r : r, i < 2 ? -r : r);
    sum += pd_input(ivec2(floor(p + o)) - here);
  }
  return sum * 0.25;
}

// How much of this pixel a dot of tone v (0–1) covers. local is the position inside the cell (-0.5–0.5
// at the cell edges); aa is one pixel in cell units. Dot sizes are chosen so the inked share of the cell
// matches the tone.
float ht_cover(vec2 local, float v, float aa) {
  v = clamp(v, 0.0, 1.0);
  float d, r;
  if (u_shape == 0) {
    d = length(local);
    // A circle's area is pi r²; past the point where neighbours touch, grow on to fill the corners.
    r = v < 0.785398 ? sqrt(v / 3.14159265) : mix(0.5, 0.7072, (v - 0.785398) / 0.214602);
  } else if (u_shape == 1) {
    d = max(abs(local.x), abs(local.y));
    r = sqrt(v) * 0.5;
  } else {
    d = abs(local.y);
    r = v * 0.5;
  }
  if (v <= 0.0) return 0.0;
  return clamp((r - d) / aa + 0.5, 0.0, 1.0);
}

// One screen of dots at an angle. channel < 0: tone from brightness (dark or light mode); 0, 1, 2: ink
// for red, green or blue (cyan, magenta, yellow). Returns the coverage; colour is the colour of the
// cell whose dot covers most.
float ht_screen(float angle, int channel, out vec3 colour) {
  vec2 centre = u_fullSize * 0.5;
  float cs = cos(angle), sn = sin(angle);
  mat2 toGrid = mat2(cs, -sn, sn, cs);
  mat2 fromGrid = mat2(cs, sn, -sn, cs);
  vec2 g = toGrid * (pd_pixel() - centre) / u_cell;
  vec2 id = floor(g);
  vec2 local = g - id - 0.5;
  vec2 side = vec2(local.x < 0.0 ? -1.0 : 1.0, local.y < 0.0 ? -1.0 : 1.0);
  float aa = 1.0 / u_cell;
  float best = 0.0;
  colour = vec3(0.0);
  // The pixel's own cell and the three nearest: large dots reach a little into neighbouring cells.
  for (int k = 0; k < 4; k++) {
    vec2 nb = vec2(k == 1 || k == 3 ? side.x : 0.0, k >= 2 ? side.y : 0.0);
    vec2 cell = id + nb + 0.5;
    vec4 c = ht_sample(centre + fromGrid * cell * u_cell);
    vec3 s = fx_display(c);
    float v = channel < 0 ? (u_mode == 0 ? fx_luma(s) : 1.0 - fx_luma(s)) : 1.0 - s[channel];
    float cover = ht_cover(g - cell, v * min(c.a * 4.0, 1.0), aa);
    if (cover > best) {
      best = cover;
      colour = s;
    }
  }
  return best;
}

vec4 pd_effect() {
  vec4 here = pd_input();
  // Detail finer than a cell (background grain) stays on the ground between the dots.
  vec3 near = fx_display(ht_sample(pd_pixel()));
  vec3 detail = fx_display(here) - near;
  vec3 s;
  if (u_mode == 2) {
    // Ink dots on warm paper. Real inks are not pure, so overlapping dots mix like print: cyan and
    // magenta make a deep blue, all three a near black.
    vec3 unused;
    float cy = ht_screen(u_angle + radians(15.0), 0, unused);
    float mg = ht_screen(u_angle + radians(75.0), 1, unused);
    float ye = ht_screen(u_angle, 2, unused);
    vec3 paper = vec3(0.99, 0.98, 0.955);
    s = paper;
    s *= mix(vec3(1.0), vec3(0.0, 0.64, 0.93), cy);
    s *= mix(vec3(1.0), vec3(0.93, 0.05, 0.56), mg);
    s *= mix(vec3(1.0), vec3(1.0, 0.94, 0.0), ye);
    s += detail * (1.0 - max(cy, max(mg, ye)));
  } else {
    vec3 dotColour;
    float cover = ht_screen(u_angle, -1, dotColour);
    vec3 ground = u_mode == 0 ? near * 0.1 + detail * 0.35 : mix(near, vec3(1.0), 0.88) + detail;
    s = mix(ground, dotColour, cover);
  }
  return fx_fromDisplay(s, here.a);
}
`,
      uniforms: (s, frame) => ({
        u_cell: Math.max(1, cellSize(s, frame)),
        u_angle: (num(s, 'halftoneAngle', 45) * Math.PI) / 180,
        u_shape: Math.max(0, HALFTONE_SHAPES.findIndex((o) => o.value === str(s, 'halftoneShape', 'round'))),
        u_mode: Math.max(0, HALFTONE_MODES.findIndex((o) => o.value === str(s, 'halftoneMode', 'dark'))),
      }),
    },
  ],
});

// ---------- Vignette ----------

export const vignetteEffect = defineEffect({
  id: 'vignette',
  label: 'Vignette',
  settings: (section) => [
    toggle({ id: 'vignette', label: 'Vignette', section, default: false }),
    number({ id: 'vignetteStrength', label: 'Vignette strength', section, default: 0.35, min: 0, max: 1, step: 0.01, when: { id: 'vignette', is: [true] } }),
    number({ id: 'vignetteSize', label: 'Vignette size', section, default: 0.5, min: 0, max: 1, step: 0.01, when: { id: 'vignette', is: [true] } }),
  ],
  enabled: (s) => on(s, 'vignette') && num(s, 'vignetteStrength', 0) > 0,
  passes: [
    {
      id: 'main',
      glsl: /* glsl */ `
uniform float u_strength;
uniform float u_size;
vec4 pd_effect() {
  vec4 c = pd_input();
  float d = length((pd_uv() - 0.5) * 2.0) / 1.41421356; // 0 in the centre, 1 in the corners
  float start = mix(0.0, 0.9, u_size);
  float v = smoothstep(start, start + 0.75, d);
  return vec4(c.rgb * (1.0 - u_strength * v), c.a);
}
`,
      uniforms: (s) => ({ u_strength: num(s, 'vignetteStrength', 0), u_size: num(s, 'vignetteSize', 0.5) }),
    },
  ],
});

// ---------- Grain ----------

export const GRAIN_SCOPES = [
  { value: 'image', label: 'Everything' },
  { value: 'background', label: 'Background' },
] as const;

const grainScope = (s: SettingValues) => str(s, 'grainScope', 'image');

const GRAIN_PASS = {
  id: 'main',
  glsl: /* glsl */ `
uniform float u_amount;
uniform float u_cell;   // grain cell size in pixels (relative to the canvas)
uniform bool u_colored;
vec4 pd_effect() {
  vec4 c = pd_input();
  float cell = max(u_cell, 1.0);
  // Grain finer than a pixel averages out, the way it would in a scaled-down export.
  float fade = min(u_cell, 1.0);
  vec3 n = pd_hash3(ivec2(floor(pd_pixel() / cell)), u_seed ^ 0x2545F491u) - 0.5;
  vec3 g = u_colored ? n : vec3(n.x);
  vec3 s = pd_srgbEncode(c.a > 0.0 ? c.rgb / c.a : vec3(0.0));
  s = clamp(s + g * u_amount * 0.5 * fade, 0.0, 1.0);
  return vec4(pd_srgbDecode(s) * c.a, c.a);
}
`,
  uniforms: (s: SettingValues, frame: FrameInfo) => ({
    u_amount: num(s, 'grainAmount', 0),
    u_cell: (num(s, 'grainSize', 1) * frame.unit) / 1000,
    u_colored: on(s, 'grainColor'),
  }),
};

const grainOn = (s: SettingValues) => on(s, 'grain') && num(s, 'grainAmount', 0) > 0;

/** Grain over the whole picture: the last effect, on top of everything else. */
export const grainEffect = defineEffect({
  id: 'grain',
  label: 'Grain',
  settings: (section) => [
    toggle({ id: 'grain', label: 'Grain', section, default: true }),
    number({ id: 'grainAmount', label: 'Grain amount', section, default: 0.12, min: 0, max: 1, step: 0.01, shuffle: { min: 0, max: 0.4 }, when: { id: 'grain', is: [true] } }),
    number({
      id: 'grainSize',
      label: 'Grain size',
      section,
      default: 1,
      min: 0.5,
      max: 4,
      step: 0.1,
      help: 'Fine grain can turn blotchy after Instagram’s compression; a coarser size survives better.',
      when: { id: 'grain', is: [true] },
    }),
    toggle({ id: 'grainColor', label: 'Colour grain', section, default: false, help: 'Off: grey grain, like film. On: specks of colour.', when: { id: 'grain', is: [true] } }),
    choice({
      id: 'grainScope',
      label: 'Grain covers',
      section,
      default: 'image',
      options: GRAIN_SCOPES,
      shuffle: false,
      help: 'Background puts the grain under the halftone dots, so the dots stay clean.',
      when: { id: 'grain', is: [true] },
    }),
  ],
  enabled: (s) => grainOn(s) && grainScope(s) !== 'background',
  passes: [GRAIN_PASS],
});

/** The same grain, drawn under halftone when it covers the background only. Its settings are Grain's. */
export const backgroundGrainEffect = defineEffect({
  id: 'grain-background',
  label: 'Grain (background)',
  settings: () => [],
  enabled: (s) => grainOn(s) && grainScope(s) === 'background',
  passes: [GRAIN_PASS],
});

// ---------- Dither ----------

/** Dither is drawn by the renderer's last pass (see shader.ts); this is only its switch. */
export const ditherSetting = (section: string) =>
  toggle({
    id: 'dither',
    label: 'Dither',
    section,
    default: true,
    shuffle: false,
    advanced: true,
    help: 'Adds invisible noise so smooth gradients do not show bands. Leave it on unless you add your own.',
  });

/**
 * The whole stack in drawing order. Colour first (adjust, iridescence), then blur, background grain,
 * halftone, vignette and finally grain over everything.
 */
export const EFFECTS: readonly Effect[] = [
  adjustEffect,
  iridescenceEffect,
  blurEffect,
  backgroundGrainEffect,
  halftoneEffect,
  vignetteEffect,
  grainEffect,
];

/** Effects shown as cards in the Effects section, in the order the panel lists them. */
export const EFFECT_CARDS: readonly Effect[] = [grainEffect, halftoneEffect, iridescenceEffect, blurEffect, vignetteEffect];
