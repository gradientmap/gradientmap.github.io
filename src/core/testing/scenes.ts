/**
 * Two small test generators, one of each kind, with the starter effects. Used by the engine's browser
 * self-test (dev/engine.html) and by the temporary demo on the Sunset page until step 1.1 replaces it.
 * They are not Sunset's real gradient types.
 */
import { hexToOklch, type Oklch } from '../color.ts';
import { STARTER_EFFECTS } from '../render/effects.ts';
import type { GradientStop } from '../render/gradient.ts';
import { defineGenerator, type Generator, type Scene } from '../render/types.ts';
import { defineSettings, number, type ValuesOf } from '../settings.ts';

const shapeSettings = [
  number({ id: 'scale', label: 'Scale', section: 'shape', default: 1.4, min: 0.2, max: 6, step: 0.1 }),
  number({ id: 'warp', label: 'Warp', section: 'shape', default: 0.8, min: 0, max: 3, step: 0.05 }),
  number({ id: 'angle', label: 'Angle', section: 'shape', default: 90, min: 0, max: 360, step: 1, unit: '°' }),
] as const;

export const testSettings = defineSettings({
  sections: [
    { id: 'shape', label: 'Shape' },
    { id: 'effects', label: 'Effects' },
  ],
  settings: [...shapeSettings, ...STARTER_EFFECTS.flatMap((e) => e.settings('effects'))],
});

export type TestValues = ValuesOf<typeof shapeSettings> & Record<string, number | boolean | string | Oklch>;

export interface TestData {
  readonly stops: readonly GradientStop[];
}

const SUNSET = ['#5b2a86', '#c2187a', '#f25c54', '#f7931e', '#ffc93c'];
const POSITIONS = [0, 0.35, 0.6, 0.8, 1];

export const testData: TestData = {
  stops: SUNSET.map((hex, i) => ({ position: POSITIONS[i], color: hexToOklch(hex)! })),
};

/** Gradient map: domain-warped looping noise over a vertical ramp, through the gradient map. */
export const testFlow = defineGenerator<TestValues, TestData>({
  id: 'test-flow',
  label: 'Test: noise through gradient map',
  kind: 'map',
  settings: ['scale', 'warp'],
  glsl: /* glsl */ `
uniform float u_scale;
uniform float u_warp;
float pd_value(vec2 uv) {
  vec2 p = pd_units(uv) * u_scale;
  vec2 w = vec2(
    pd_loopNoise(p, u_time, u_loop, 0.6, u_seed),
    pd_loopNoise(p + vec2(17.3, -4.1), u_time, u_loop, 0.6, u_seed ^ 0x9E37u));
  float n = pd_loopNoise(p + u_warp * w, u_time, u_loop, 0.6, u_seed + 1u);
  return clamp(0.05 + 0.9 * uv.y + 0.35 * n, 0.0, 1.0);
}
`,
  uniforms: ({ settings }) => ({ u_scale: settings.scale, u_warp: settings.warp }),
  gradientMap: ({ data }) => data.stops,
});

/** Direct colour: a linear blend of the gradient's colours in OKLCH, lightly warped. */
export const testLinear = defineGenerator<TestValues, TestData>({
  id: 'test-linear',
  label: 'Test: OKLCH linear blend',
  kind: 'direct',
  settings: ['angle', 'warp'],
  glsl: /* glsl */ `
const int MAX_COLORS = 8;
uniform vec4 u_colors[MAX_COLORS]; // OKLCH l, c, h and alpha
uniform int u_count;
uniform float u_angle;
uniform float u_warp;
vec4 pd_generate(vec2 uv) {
  float a = radians(u_angle);
  vec2 dir = vec2(cos(a), sin(a));
  float t = 0.5 + dot(uv - 0.5, dir) / (abs(dir.x) + abs(dir.y));
  t += u_warp * 0.08 * pd_loopNoise(pd_units(uv) * 2.0, u_time, u_loop, 0.5, u_seed);
  float x = clamp(t, 0.0, 1.0) * float(u_count - 1);
  int i = min(int(floor(x)), u_count - 2);
  vec4 c = u_colors[0];
  for (int k = 0; k < MAX_COLORS - 1; k++) {
    if (k == i) c = pd_mixOklch(u_colors[k], u_colors[k + 1], x - float(k));
  }
  return vec4(pd_oklabToLinearInGamut(pd_oklchToOklab(c.xyz)), c.w);
}
`,
  uniforms: ({ settings, data }) => {
    const colors = new Float32Array(8 * 4);
    data.stops.slice(0, 8).forEach((s, i) => colors.set([s.color.l, s.color.c, s.color.h, s.color.alpha], i * 4));
    return { u_colors: colors, u_count: Math.min(8, data.stops.length), u_angle: settings.angle, u_warp: settings.warp };
  },
});

export const TEST_GENERATORS: readonly Generator<TestValues, TestData>[] = [testFlow, testLinear];

export function testScene(generator: Generator<TestValues, TestData>, seed: number, settings: Partial<TestValues> = {}): Scene {
  return {
    generator: generator as Generator,
    input: { settings: { ...testSettings.defaults(), ...settings } as TestValues, data: testData, seed },
    effects: STARTER_EFFECTS,
  };
}
