/**
 * Turns generator and effect snippets into complete WebGL2 shaders. Every shader gets the same header:
 * high precision, the frame uniforms, canvas-relative coordinates, noise and colour maths.
 *
 * Coordinates: the GPU counts pixels from the bottom left; `pd_uv()` turns that into 0–1 across the whole
 * picture with (0, 0) at the top left, the way designs store positions. A tile of a large export sees the
 * same `pd_uv()` values as the whole picture would, so tiles join without seams.
 */
import { COLOR_GLSL } from './color-glsl.ts';
import { GRADIENT_LUT_SIZE } from './gradient.ts';
import { NOISE_GLSL } from './noise.ts';
import type { EffectPass, Generator } from './types.ts';

/** One triangle that covers the whole viewport; no vertex data needed. */
export const VERTEX_SHADER = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * @param linearStorage true when in-between results are kept in half-float textures (linear light);
 * false on GPUs that can only draw into 8-bit textures, where values are stored sRGB-encoded instead.
 */
export function header(linearStorage: boolean): string {
  return /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define PD_LINEAR_STORAGE ${linearStorage ? 1 : 0}

uniform vec2 u_fullSize;     // whole picture in pixels
uniform vec2 u_regionOrigin; // where this drawing area starts in the picture (pixels, from the bottom left)
uniform float u_unit;        // distance unit in pixels: the shorter side
uniform float u_time;        // seconds
uniform float u_loop;        // loop length in seconds
uniform uint u_seed;

out vec4 pd_out;

// Pixel centre in whole-picture pixels, from the bottom left.
vec2 pd_pixel() { return u_regionOrigin + gl_FragCoord.xy; }
// 0–1 across the picture, (0, 0) at the top left.
vec2 pd_uv() { vec2 p = pd_pixel() / u_fullSize; return vec2(p.x, 1.0 - p.y); }
// A uv position measured in distance units (the shorter side is 1), so circles stay circles.
vec2 pd_units(vec2 uv) { return uv * u_fullSize / u_unit; }
// Picture aspect: width / height.
float pd_aspect() { return u_fullSize.x / u_fullSize.y; }
${NOISE_GLSL}
${COLOR_GLSL}
vec4 pd_store(vec4 c) {
#if PD_LINEAR_STORAGE
  return c;
#else
  return vec4(pd_srgbEncode(c.rgb), c.a);
#endif
}
vec4 pd_load(vec4 s) {
#if PD_LINEAR_STORAGE
  return s;
#else
  return vec4(pd_srgbDecode(s.rgb), s.a);
#endif
}
`;
}

const INPUT_GLSL = /* glsl */ `
uniform sampler2D u_input;
uniform ivec2 u_regionMax; // last pixel of the drawing area
// The previous result, offset in pixels from this pixel. Reads past the edge repeat the edge pixel.
vec4 pd_input(ivec2 offset) {
  ivec2 p = clamp(ivec2(gl_FragCoord.xy) + offset, ivec2(0), u_regionMax);
  return pd_load(texelFetch(u_input, p, 0));
}
vec4 pd_input() { return pd_input(ivec2(0)); }
`;

export function generatorShader(generator: Pick<Generator, 'kind' | 'glsl'>, linearStorage: boolean): string {
  if (generator.kind === 'direct') {
    return `${header(linearStorage)}
${generator.glsl}
void main() {
  vec4 c = pd_generate(pd_uv());
  float a = clamp(c.a, 0.0, 1.0);
  pd_out = pd_store(vec4(max(c.rgb, vec3(0.0)) * a, a));
}
`;
  }
  return `${header(linearStorage)}
uniform sampler2D u_gradientMap; // ${GRADIENT_LUT_SIZE} entries, linear premultiplied
vec4 pd_gradient(float v) {
  float x = clamp(v, 0.0, 1.0) * float(${GRADIENT_LUT_SIZE - 1});
  int i = int(floor(x));
  int j = min(i + 1, ${GRADIENT_LUT_SIZE - 1});
  return mix(texelFetch(u_gradientMap, ivec2(i, 0), 0), texelFetch(u_gradientMap, ivec2(j, 0), 0), x - float(i));
}
${generator.glsl}
void main() {
  pd_out = pd_store(pd_gradient(pd_value(pd_uv())));
}
`;
}

export function effectShader(pass: EffectPass, linearStorage: boolean): string {
  return `${header(linearStorage)}
${INPUT_GLSL}
${pass.glsl}
void main() {
  pd_out = pd_store(pd_effect());
}
`;
}

/**
 * The last pass: linear premultiplied → sRGB 8-bit. Adds subtle dither (±1 step, triangular) so smooth
 * gradients do not band, using a hash of the picture pixel so every tile layout dithers identically.
 */
export function outputShader(linearStorage: boolean): string {
  return `${header(linearStorage)}
uniform sampler2D u_input;
uniform ivec2 u_crop;          // where the output tile starts inside the drawing area
uniform bool u_dither;
uniform bool u_premultiplied;  // true for the on-screen canvas, false for exported pixels
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + u_crop;
  vec4 c = pd_load(texelFetch(u_input, p, 0));
  float a = clamp(c.a, 0.0, 1.0);
  vec3 s = pd_srgbEncode(a > 0.0 ? c.rgb / a : vec3(0.0));
  if (u_dither) {
    ivec2 px = ivec2(u_regionOrigin) + p;
    vec3 r1 = pd_hash3(px, u_seed ^ 0x5bd1e995u);
    vec3 r2 = pd_hash3(px, u_seed ^ 0x1b873593u);
    s = clamp(s + (r1 + r2 - 1.0) / 255.0, 0.0, 1.0);
  }
  pd_out = u_premultiplied ? vec4(s * a, a) : vec4(s, a);
}
`;
}
