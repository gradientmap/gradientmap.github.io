/**
 * Warp: a modifier that bends any generator's picture with smooth noise (docs/sunset-spec.md section 3).
 * It is how a plain linear gradient becomes flames, or a flow pattern becomes vertical waves.
 *
 * `withWarp(generator)` wraps a generator so it draws at warped positions; the generator itself does not
 * change. Warp declares its own settings, like an effect: a tool adds them with `...warpSettings('shape')`.
 *
 * - Amount: how far the picture is pushed, up to half the shorter side.
 * - Size: how large the bends are (relative to the canvas, engine rule 7).
 * - Direction: the angle the stretch follows, 0° = up and down, 90° = left and right.
 * - Stretch: 0 bends evenly in every direction; 1 draws long streaks along the direction and pushes only
 *   along it, which turns a gradient into spikes or flames.
 *
 * The noise loops seamlessly in time (engine rule 5) and uses the integer hash (engine rule 6).
 */
import { number, toggle, type SettingValues } from '../settings.ts';
import type { FrameInfo, Generator, Uniforms } from './types.ts';

const num = (s: SettingValues, id: string, fallback: number) => (typeof s[id] === 'number' ? (s[id] as number) : fallback);

/** The warp settings, placed in the given section of a tool's settings definition. */
export function warpSettings(section: string) {
  return [
    toggle({ id: 'warp', label: 'Warp', section, default: false, help: 'Bends the whole picture with smooth noise.' }),
    number({ id: 'warpAmount', label: 'Warp amount', section, default: 0.3, min: 0, max: 1, step: 0.01, shuffle: { min: 0.05, max: 0.6 }, when: { id: 'warp', is: [true] } }),
    number({ id: 'warpScale', label: 'Warp size', section, default: 1, min: 0.2, max: 4, step: 0.05, shuffle: { min: 0.4, max: 2.5 }, when: { id: 'warp', is: [true] } }),
    number({ id: 'warpAngle', label: 'Warp direction', section, default: 0, min: 0, max: 180, step: 1, unit: '°', when: { id: 'warp', is: [true] } }),
    number({ id: 'warpStretch', label: 'Warp stretch', section, default: 0, min: 0, max: 1, step: 0.01, when: { id: 'warp', is: [true] } }),
  ] as const;
}

/** The warp uniforms for a design's settings. Amount 0 (or warp off) leaves the picture untouched. */
export function warpUniforms(settings: SettingValues): Uniforms {
  const on = settings.warp === true;
  const angle = (num(settings, 'warpAngle', 0) * Math.PI) / 180;
  return {
    u_warpAmount: on ? num(settings, 'warpAmount', 0) * 0.5 : 0,
    u_warpFreq: 2.2 / Math.max(0.05, num(settings, 'warpScale', 1)),
    // 0° points up the canvas; uv has y going down.
    u_warpDir: [Math.sin(angle), -Math.cos(angle)],
    u_warpStretch: Math.min(1, Math.max(0, num(settings, 'warpStretch', 0))),
  };
}

export const WARP_GLSL = /* glsl */ `
uniform float u_warpAmount;   // distance units
uniform float u_warpFreq;     // noise frequency per distance unit
uniform vec2 u_warpDir;       // unit vector, uv orientation (y down)
uniform float u_warpStretch;  // 0–1

float pd_warpNoise(vec2 p, uint seed) {
  // Two octaves of looping noise: smooth bends with a little texture.
  return pd_loopNoise(p, u_time, u_loop, 0.6, seed) + 0.35 * pd_loopNoise(p * 2.03 + 11.7, u_time, u_loop, 0.6, seed ^ 0x68E31DA4u);
}

vec2 pd_warp(vec2 uv) {
  if (u_warpAmount <= 0.0) return uv;
  vec2 q = pd_units(uv);
  vec2 along = u_warpDir;
  vec2 across = vec2(-along.y, along.x);
  float s = u_warpStretch;
  // Stretch: features grow long along the direction, and the push turns to follow it.
  vec2 p = vec2(dot(q, across), dot(q, along) / (1.0 + 6.0 * s)) * u_warpFreq;
  float n1 = pd_warpNoise(p, u_seed ^ 0xB5297A4Du);
  float n2 = pd_warpNoise(p + vec2(31.4, 17.9), u_seed ^ 0x1B56C4E9u);
  q += (along * n1 + across * n2 * (1.0 - s)) * u_warpAmount * 1.6;
  return q * u_unit / u_fullSize;
}
`;

/**
 * The generator drawn through the warp. Its own `pd_generate` / `pd_value` is renamed and called with
 * warped positions; its uniforms, textures, handles and gradient map are kept, with the warp's uniforms added.
 */
export function withWarp<G extends Generator<V, Data>, V extends SettingValues, Data>(generator: G): G {
  const entry = generator.kind === 'direct' ? 'pd_generate' : 'pd_value';
  const signature = generator.kind === 'direct' ? 'vec4 pd_generate(vec2 uv)' : 'float pd_value(vec2 uv)';
  const glsl = `${WARP_GLSL}
#define ${entry} ${entry}_unwarped
${generator.glsl}
#undef ${entry}
${signature} { return ${entry}_unwarped(pd_warp(uv)); }
`;
  return {
    ...generator,
    id: `${generator.id}+warp`,
    glsl,
    uniforms: (input, frame: FrameInfo) => ({ ...(generator.uniforms?.(input, frame) ?? {}), ...warpUniforms(input.settings) }),
  };
}
