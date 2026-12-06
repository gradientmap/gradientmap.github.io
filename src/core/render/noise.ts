/**
 * Integer hash noise (engine rules 5 and 6).
 *
 * The hash is PCG (Jarzynski and Olano, "Hash Functions for GPU Rendering", 2020). It uses only unsigned
 * 32-bit integer maths, which WebGL2 does exactly the same way on every GPU, so the same seed gives the
 * same noise on a PC and a phone. Never use sine-based float hashes: they differ between GPUs.
 *
 * `NOISE_GLSL` is the shader version. The TypeScript functions below are an exact copy of the integer
 * part (and a close copy of the float part) so tests can check the maths without a GPU.
 *
 * Moving noise loops seamlessly by travelling around a circle through two extra noise dimensions:
 * `loopNoise` samples 4D noise at (x, y, r·cos θ, r·sin θ) where θ goes once round per loop.
 */

export const NOISE_GLSL = /* glsl */ `
// ---- integer hash (PCG) ----
uvec3 pd_pcg3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
uvec4 pd_pcg4(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}
// Top 24 bits as a float from 0 (included) to 1 (not included). Exact on every GPU.
float pd_unorm(uint h) { return float(h >> 8u) * (1.0 / 16777216.0); }
vec3 pd_unorm(uvec3 h) { return vec3(h >> 8u) * (1.0 / 16777216.0); }
vec4 pd_unorm(uvec4 h) { return vec4(h >> 8u) * (1.0 / 16777216.0); }

// Whole-number cell index to unsigned, safe for negative cells.
uvec2 pd_cell(ivec2 c) { return uvec2(c + 0x40000000); }
uvec3 pd_cell(ivec3 c) { return uvec3(c + 0x40000000); }
uvec4 pd_cell(ivec4 c) { return uvec4(c + 0x40000000); }

// Random numbers 0–1 for a whole-number position and a seed.
float pd_hash01(ivec2 c, uint seed) { return pd_unorm(pd_pcg3(uvec3(pd_cell(c), seed)).x); }
vec3 pd_hash3(ivec2 c, uint seed) { return pd_unorm(pd_pcg3(uvec3(pd_cell(c), seed))); }
vec4 pd_hash4(ivec3 c, uint seed) { return pd_unorm(pd_pcg4(uvec4(pd_cell(c), seed))); }

// ---- gradient noise, output roughly -1 to 1 ----
vec3 pd_fade(vec3 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
vec4 pd_fade(vec4 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

float pd_noise3(vec3 p, uint seed) {
  vec3 i = floor(p);
  vec3 f = p - i;
  ivec3 c = ivec3(i);
  vec3 u = pd_fade(f);
  float result = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 o = ivec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 g = pd_unorm(pd_pcg4(uvec4(pd_cell(c + o), seed)).xyz) * 2.0 - 1.0;
    vec3 d = f - vec3(o);
    vec3 w = mix(1.0 - u, u, vec3(o));
    result += dot(g, d) * w.x * w.y * w.z;
  }
  return result;
}

float pd_noise4(vec4 p, uint seed) {
  vec4 i = floor(p);
  vec4 f = p - i;
  ivec4 c = ivec4(i);
  vec4 u = pd_fade(f);
  uint s = seed * 0x9E3779B9u;
  float result = 0.0;
  for (int k = 0; k < 16; k++) {
    ivec4 o = ivec4(k & 1, (k >> 1) & 1, (k >> 2) & 1, (k >> 3) & 1);
    uvec4 h = pd_cell(c + o);
    h.w ^= s;
    vec4 g = pd_unorm(pd_pcg4(h)) * 2.0 - 1.0;
    vec4 d = f - vec4(o);
    vec4 w = mix(1.0 - u, u, vec4(o));
    result += dot(g, d) * w.x * w.y * w.z * w.w;
  }
  return result;
}

// Noise that loops seamlessly: one full circle through noise space per loop.
// radius sets how much the noise changes during one loop.
float pd_loopNoise(vec2 p, float time, float loopLength, float radius, uint seed) {
  float angle = 6.283185307179586 * fract(time / loopLength);
  return pd_noise4(vec4(p, radius * cos(angle), radius * sin(angle)), seed);
}
`;

// ---- TypeScript copy ----

type U3 = [number, number, number];
type U4 = [number, number, number, number];

export function pcg3(x: number, y: number, z: number): U3 {
  let a = (Math.imul(x, 1664525) + 1013904223) >>> 0;
  let b = (Math.imul(y, 1664525) + 1013904223) >>> 0;
  let c = (Math.imul(z, 1664525) + 1013904223) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0;
  b = (b + Math.imul(c, a)) >>> 0;
  c = (c + Math.imul(a, b)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0;
  b = (b ^ (b >>> 16)) >>> 0;
  c = (c ^ (c >>> 16)) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0;
  b = (b + Math.imul(c, a)) >>> 0;
  c = (c + Math.imul(a, b)) >>> 0;
  return [a, b, c];
}

export function pcg4(x: number, y: number, z: number, w: number): U4 {
  let a = (Math.imul(x, 1664525) + 1013904223) >>> 0;
  let b = (Math.imul(y, 1664525) + 1013904223) >>> 0;
  let c = (Math.imul(z, 1664525) + 1013904223) >>> 0;
  let d = (Math.imul(w, 1664525) + 1013904223) >>> 0;
  a = (a + Math.imul(b, d)) >>> 0;
  b = (b + Math.imul(c, a)) >>> 0;
  c = (c + Math.imul(a, b)) >>> 0;
  d = (d + Math.imul(b, c)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0;
  b = (b ^ (b >>> 16)) >>> 0;
  c = (c ^ (c >>> 16)) >>> 0;
  d = (d ^ (d >>> 16)) >>> 0;
  a = (a + Math.imul(b, d)) >>> 0;
  b = (b + Math.imul(c, a)) >>> 0;
  c = (c + Math.imul(a, b)) >>> 0;
  d = (d + Math.imul(b, c)) >>> 0;
  return [a, b, c, d];
}

export const unorm = (h: number) => (h >>> 8) / 16777216;
const cell = (c: number) => (c + 0x40000000) >>> 0;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function hash01(x: number, y: number, seed: number): number {
  return unorm(pcg3(cell(x), cell(y), seed >>> 0)[0]);
}

export function noise3(x: number, y: number, z: number, seed: number): number {
  const p = [x, y, z];
  const i = p.map(Math.floor);
  const f = p.map((v, k) => v - i[k]);
  const u = f.map(fade);
  let result = 0;
  for (let k = 0; k < 8; k++) {
    const o = [k & 1, (k >> 1) & 1, (k >> 2) & 1];
    const h = pcg4(cell(i[0] + o[0]), cell(i[1] + o[1]), cell(i[2] + o[2]), seed >>> 0);
    let dot = 0;
    let weight = 1;
    for (let a = 0; a < 3; a++) {
      dot += (unorm(h[a]) * 2 - 1) * (f[a] - o[a]);
      weight *= o[a] ? u[a] : 1 - u[a];
    }
    result += dot * weight;
  }
  return result;
}

export function noise4(x: number, y: number, z: number, w: number, seed: number): number {
  const p = [x, y, z, w];
  const i = p.map(Math.floor);
  const f = p.map((v, k) => v - i[k]);
  const u = f.map(fade);
  const s = Math.imul(seed >>> 0, 0x9e3779b9) >>> 0;
  let result = 0;
  for (let k = 0; k < 16; k++) {
    const o = [k & 1, (k >> 1) & 1, (k >> 2) & 1, (k >> 3) & 1];
    const h = pcg4(cell(i[0] + o[0]), cell(i[1] + o[1]), cell(i[2] + o[2]), (cell(i[3] + o[3]) ^ s) >>> 0);
    let dot = 0;
    let weight = 1;
    for (let a = 0; a < 4; a++) {
      dot += (unorm(h[a]) * 2 - 1) * (f[a] - o[a]);
      weight *= o[a] ? u[a] : 1 - u[a];
    }
    result += dot * weight;
  }
  return result;
}

export function loopNoise(x: number, y: number, time: number, loopLength: number, radius: number, seed: number): number {
  const turns = time / loopLength;
  const angle = 2 * Math.PI * (turns - Math.floor(turns));
  return noise4(x, y, radius * Math.cos(angle), radius * Math.sin(angle), seed);
}
