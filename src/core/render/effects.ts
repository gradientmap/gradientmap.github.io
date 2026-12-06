/**
 * Starter effects that prove the effects stack: blur (reads neighbours, two passes), vignette and grain.
 * Step 1.4 finishes them and adds halftone, iridescence and adjustments. Every size is relative to the
 * canvas (engine rule 7), so a 4096 px export looks like the preview, only sharper.
 */
import { number, toggle } from '../settings.ts';
import type { SettingValues } from '../settings.ts';
import { defineEffect, type FrameInfo } from './types.ts';

const num = (s: SettingValues, id: string, fallback: number) => (typeof s[id] === 'number' ? (s[id] as number) : fallback);
const on = (s: SettingValues, id: string) => s[id] === true;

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
    toggle({ id: 'grainColor', label: 'Colour grain', section, default: false, when: { id: 'grain', is: [true] } }),
  ],
  enabled: (s) => on(s, 'grain') && num(s, 'grainAmount', 0) > 0,
  passes: [
    {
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
      uniforms: (s, frame) => ({
        u_amount: num(s, 'grainAmount', 0),
        u_cell: (num(s, 'grainSize', 1) * frame.unit) / 1000,
        u_colored: on(s, 'grainColor'),
      }),
    },
  ],
});

/** The starter stack in its usual order: blur first, grain last. */
export const STARTER_EFFECTS = [blurEffect, vignetteEffect, grainEffect] as const;
