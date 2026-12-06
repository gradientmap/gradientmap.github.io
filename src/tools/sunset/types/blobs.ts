/**
 * Blobs: 2 to 8 large soft blobs at seeded places, run through the gradient map.
 *
 * The background takes the start of the gradient map. Each blob has its own level further along the map,
 * so different blobs take different colours, and where blobs meet their levels blend through the colours
 * in between. Each blob fades out over its radius: soft blobs fade gently from the middle, firm ones keep
 * their level almost to the edge and then drop. Edge warp bends the blob edges with looping noise.
 *
 * Places, sizes and levels come from seeded random numbers on the CPU (engine rule 6): the design's seed
 * and the Variation setting pick the arrangement. Places are stored relative to the canvas and sizes in
 * distance units, so blobs stay round when the ratio changes. Blob 1 to 8 always come out in the same
 * order, so changing the count adds or removes blobs without moving the others.
 */
import type { GradientStop } from '../../../core/render/gradient.ts';
import { createRandom, deriveSeed } from '../../../core/render/random.ts';
import { defineGenerator } from '../../../core/render/types.ts';
import type { SettingValues } from '../../../core/settings.ts';

export const MAX_BLOBS = 8;

export interface BlobsValues extends SettingValues {
  readonly blobCount: number;
  readonly blobSize: number;
  readonly blobSoftness: number;
  readonly blobWarp: number;
  readonly pattern: number;
}

export interface BlobsData {
  readonly stops: readonly GradientStop[];
}

export interface Blob {
  /** 0–1 across and down the canvas. */
  readonly x: number;
  readonly y: number;
  /** Radius at size 1, in distance units (about half the shorter side). */
  readonly radius: number;
  /** Where on the gradient map the blob's centre sits, 0–1. */
  readonly level: number;
}

/** The eight blobs of an arrangement. Same seed and variation, same blobs, on every device. */
export function blobLayout(seed: number, variation: number): Blob[] {
  const random = createRandom(deriveSeed(seed, `blobs:${Math.round(variation)}`));
  const blobs: Blob[] = [];
  // Levels are spread over the upper part of the map and dealt out in a random order.
  const levels = Array.from({ length: MAX_BLOBS }, (_, i) => 0.42 + (0.58 * (i + 0.5)) / MAX_BLOBS);
  for (let i = levels.length - 1; i > 0; i--) {
    const j = random.int(0, i);
    [levels[i], levels[j]] = [levels[j], levels[i]];
  }
  for (let i = 0; i < MAX_BLOBS; i++) {
    // Keep blobs apart: try a few places and take the one furthest from the blobs placed so far.
    let best = { x: 0.5, y: 0.5 };
    let bestD = -1;
    for (let attempt = 0; attempt < 12; attempt++) {
      const spot = { x: random.range(0.08, 0.92), y: random.range(0.08, 0.92) };
      const d = Math.min(Infinity, ...blobs.map((b) => Math.hypot(b.x - spot.x, b.y - spot.y)));
      if (d > bestD) {
        bestD = d;
        best = spot;
      }
    }
    blobs.push({ ...best, radius: random.range(0.35, 0.65), level: levels[i] });
  }
  return blobs;
}

/**
 * The falloff exponent from the softness slider. A blob's weight is exp(-(distance / radius)^exponent):
 * 1.6 fades gently from the middle; 10 stays flat almost to the edge, then drops.
 */
export const blobFalloff = (softness: number) => 10 - 8.4 * Math.min(1, Math.max(0, softness));

/** max(x, 1) with the corner rounded off. */
const smoothMax1 = (x: number) => 0.5 * (x + 1 + Math.sqrt((x - 1) ** 2 + 0.01));

/** The value 0–1 Blobs draws at a spot, before edge warp. CPU copy of the shader, used by the tests. */
export function blobValue(blobs: readonly Blob[], size: number, softness: number, spot: { x: number; y: number }, units: readonly [number, number]): number {
  const exponent = blobFalloff(softness);
  let sum = 0;
  let acc = 0;
  for (const b of blobs) {
    const r = b.radius * size;
    const d2 = (((spot.x - b.x) * units[0]) ** 2 + ((spot.y - b.y) * units[1]) ** 2) / (r * r);
    const f = Math.exp(-(Math.max(d2, 1e-8) ** (exponent / 2)));
    sum += f;
    acc += f * b.level;
  }
  // Where blobs overlap, their levels are averaged; where the total weight falls below one blob's middle,
  // the background shows through. A smooth maximum keeps the change seamless.
  return acc / smoothMax1(sum);
}

export const blobsGenerator = defineGenerator<BlobsValues, BlobsData>({
  id: 'sunset-blobs',
  label: 'Blobs',
  kind: 'map',
  settings: ['blobCount', 'blobSize', 'blobSoftness', 'blobWarp', 'pattern'],
  gradientMap: ({ data }) => data.stops,
  glsl: /* glsl */ `
uniform vec4 u_blobs[${MAX_BLOBS}]; // x, y (0–1), radius (distance units), level
uniform int u_blobCount;
uniform float u_falloff;            // exponent
uniform float u_edgeWarp;           // distance units
uniform uint u_noiseSeed;

float pd_value(vec2 uv) {
  vec2 q = pd_units(uv);
  if (u_edgeWarp > 0.0) {
    vec2 p = q * 2.4;
    q += u_edgeWarp * vec2(
      pd_loopNoise(p, u_time, u_loop, 0.5, u_noiseSeed),
      pd_loopNoise(p + vec2(19.1, 7.3), u_time, u_loop, 0.5, u_noiseSeed ^ 0x7F4A7C15u));
  }
  float sum = 0.0;
  float acc = 0.0;
  for (int i = 0; i < ${MAX_BLOBS}; i++) {
    if (i >= u_blobCount) break;
    vec4 b = u_blobs[i];
    vec2 d = (q - pd_units(b.xy)) / b.z;
    float f = exp(-pow(max(dot(d, d), 1e-8), 0.5 * u_falloff));
    sum += f;
    acc += f * b.w;
  }
  // Overlapping blobs average their levels; below one blob's weight the background shows through.
  return acc / (0.5 * (sum + 1.0 + sqrt((sum - 1.0) * (sum - 1.0) + 0.01)));
}
`,
  uniforms: ({ settings, seed }) => {
    const blobs = blobLayout(seed, settings.pattern);
    const packed = new Float32Array(MAX_BLOBS * 4);
    blobs.forEach((b, i) => packed.set([b.x, b.y, b.radius * settings.blobSize, b.level], i * 4));
    return {
      u_blobs: packed,
      u_blobCount: Math.min(MAX_BLOBS, Math.max(1, Math.round(settings.blobCount))),
      u_falloff: blobFalloff(settings.blobSoftness),
      u_edgeWarp: settings.blobWarp * 0.3 * Math.max(0.4, settings.blobSize),
      u_noiseSeed: deriveSeed(seed, `blobs-edge:${Math.round(settings.pattern)}`),
    };
  },
});
