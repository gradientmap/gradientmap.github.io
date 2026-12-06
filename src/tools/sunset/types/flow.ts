/**
 * Flow: domain-warped noise run through the gradient map, giving liquid streaks and swirls.
 *
 * Noise is layered (fractal noise, "Detail" layers) and then folded into itself: the pattern is drawn at
 * positions pushed by other noise, once at low complexity and twice at high complexity, the way smoke or
 * marbled paper folds. Sharpness raises the contrast, so stops close together on the map become crisp bands.
 * Stretch draws the pattern long along a direction (aurora curtains, flames), and Ramp tilts the values
 * along the same direction so one side takes the end of the map (flames rising from the bottom).
 *
 * Everything is in distance units (engine rule 7). The noise loops seamlessly in time (engine rule 5) and
 * its seeds come from the design's seed and the Variation setting (engine rule 6).
 */
import type { GradientStop } from '../../../core/render/gradient.ts';
import { createRandom, deriveSeed } from '../../../core/render/random.ts';
import { defineGenerator } from '../../../core/render/types.ts';
import type { SettingValues } from '../../../core/settings.ts';
import { angleDirection } from './classic.ts';

export interface FlowValues extends SettingValues {
  readonly flowScale: number;
  readonly flowComplexity: number;
  readonly flowDetail: number;
  readonly flowSharpness: number;
  readonly flowStretch: number;
  readonly flowAngle: number;
  readonly flowRamp: number;
  readonly pattern: number;
}

export interface FlowData {
  readonly stops: readonly GradientStop[];
}

export const FLOW_MAX_DETAIL = 6;

/** Half-width of the contrast window: low sharpness keeps the values soft, high makes them snap. */
export const flowContrast = (sharpness: number) => 0.45 - 0.4 * Math.min(1, Math.max(0, sharpness));

export const flowGenerator = defineGenerator<FlowValues, FlowData>({
  id: 'sunset-flow',
  label: 'Flow',
  kind: 'map',
  settings: ['flowScale', 'flowComplexity', 'flowDetail', 'flowSharpness', 'flowStretch', 'flowAngle', 'flowRamp', 'pattern'],
  gradientMap: ({ data }) => data.stops,
  glsl: /* glsl */ `
uniform float u_freq;        // noise frequency per distance unit
uniform int u_octaves;
uniform float u_fold1;       // first fold strength
uniform float u_fold2;       // second fold amount, 0–1
uniform float u_contrast;    // half-width of the contrast window
uniform float u_sharpness;   // 0–1
uniform vec2 u_dir;          // stretch direction (y down)
uniform float u_stretch;     // 0–1
uniform float u_ramp;        // -1 to 1
uniform vec2 u_offset;       // where in noise space this variation starts
uniform uint u_noiseSeed;

float flow_fbm(vec2 p, uint seed) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  for (int i = 0; i < ${FLOW_MAX_DETAIL}; i++) {
    if (i >= u_octaves) break;
    sum += amp * pd_loopNoise(p, u_time, u_loop, 0.7, seed + uint(i) * 0x9E3779B9u);
    norm += amp;
    // Rotate and scale each layer so the layers never line up.
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(7.31, 3.17);
    amp *= 0.5;
  }
  return sum / norm;
}

float pd_value(vec2 uv) {
  vec2 q = pd_units(uv);
  vec2 across = vec2(-u_dir.y, u_dir.x);
  vec2 p = vec2(dot(q, across), dot(q, u_dir) / (1.0 + 5.0 * u_stretch)) * u_freq + u_offset;
  vec2 w = vec2(flow_fbm(p + vec2(0.0, 0.0), u_noiseSeed ^ 0x1u), flow_fbm(p + vec2(5.2, 1.3), u_noiseSeed ^ 0x2u));
  if (u_fold2 > 0.0) {
    vec2 w2 = vec2(flow_fbm(p + 4.0 * w + vec2(1.7, 9.2), u_noiseSeed ^ 0x3u), flow_fbm(p + 4.0 * w + vec2(8.3, 2.8), u_noiseSeed ^ 0x4u));
    w = mix(w, w2, u_fold2);
  }
  float v = 0.5 + 1.15 * flow_fbm(p + u_fold1 * w, u_noiseSeed ^ 0x5u);
  // Ramp along the direction: -1 at the side the direction comes from, 1 where it points.
  vec2 mid = 0.5 * u_fullSize / u_unit;
  float extent = abs(mid.x * u_dir.x) + abs(mid.y * u_dir.y);
  float along = dot(q - mid, u_dir) / max(extent, 1e-4);
  v += 0.55 * u_ramp * along;
  float s = clamp((v - 0.5) / (2.0 * u_contrast) + 0.5, 0.0, 1.0);
  return mix(s, s * s * (3.0 - 2.0 * s), u_sharpness);
}
`,
  uniforms: ({ settings, seed }) => {
    const random = createRandom(deriveSeed(seed, `flow:${Math.round(settings.pattern)}`));
    const complexity = Math.min(1, Math.max(0, settings.flowComplexity));
    return {
      u_freq: 1.6 / Math.max(0.05, settings.flowScale),
      u_octaves: Math.min(FLOW_MAX_DETAIL, Math.max(1, Math.round(settings.flowDetail))),
      u_fold1: Math.min(1, complexity * 2) * 3,
      u_fold2: Math.max(0, complexity * 2 - 1),
      u_contrast: flowContrast(settings.flowSharpness),
      u_sharpness: Math.min(1, Math.max(0, settings.flowSharpness)),
      u_dir: angleDirection(settings.flowAngle),
      u_stretch: Math.min(1, Math.max(0, settings.flowStretch)),
      u_ramp: Math.min(1, Math.max(-1, settings.flowRamp)),
      u_offset: [random.range(-60, 60), random.range(-60, 60)],
      u_noiseSeed: random.seed(),
    };
  },
});
