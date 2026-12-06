/**
 * Freeform blending methods (step 1.1 prototype). Three direct-colour generators that draw the same
 * colour points in different ways, so the owner can judge them by eye:
 *
 * - Soft cells: each colour holds its own area; neighbours meet in soft edges (normalised exponential falloff).
 * - Smooth inverse distance: colours spread from their points and run into each other (Shepard,
 *   smoothed so there is no sharp spot at a point).
 * - Smooth surface: one smooth surface through every colour (thin-plate spline), like a painted blend.
 *
 * All three turn positions into weights and share one OKLCH blend, so only the weights differ.
 */
import { defineSettings, number, type ValuesOf } from '../../../core/settings.ts';
import { defineGenerator, type Generator } from '../../../core/render/types.ts';
import { cellsSigma, idwEpsilon, idwPower, MAX_POINTS, pointUniforms, surfaceMatrix, SURFACE_FLOOR, SURFACE_ROWS, toUnits, unitSize, type FreeformData } from './points.ts';

const prototypeSettingList = [
  number({ id: 'softness', label: 'Softness', section: 'shape', default: 0.5, min: 0, max: 1, step: 0.01 }),
] as const;

/** Settings of the temporary prototype page. The real Sunset definition comes with the editor. */
export const freeformPrototypeSettings = defineSettings({
  sections: [{ id: 'shape', label: 'Shape' }],
  settings: [...prototypeSettingList],
});

export type FreeformValues = ValuesOf<typeof prototypeSettingList>;

/**
 * Shared GLSL. `ff_blend` turns weights (summing to 1, possibly negative for the smooth surface) into a
 * colour. Lightness, chroma and alpha are averaged; the hue follows the weighted hue directions (vivid
 * colours steer the hue more than muted ones). Where two nearly opposite hues cancel out, the hue would
 * flip in a hard line, so chroma is lowered just there to keep the blend seamless.
 */
const SHARED_GLSL = /* glsl */ `
#define FF_MAX ${MAX_POINTS}
uniform vec4 u_points[FF_MAX];  // x, y (0–1), spread, unused
uniform vec4 u_colors[FF_MAX];  // OKLCH l, c, h (degrees), alpha
uniform int u_count;
uniform vec4 u_colorRange;      // lowest and highest lightness, highest chroma
uniform float u_softness;

vec2 ff_point(int i) { return pd_units(u_points[i].xy); }
float ff_spread(int i) { return u_points[i].z; }

vec4 ff_blend(float w[FF_MAX]) {
  float L = 0.0, C = 0.0, A = 0.0, sumC = 0.0;
  vec2 hue = vec2(0.0);
  for (int i = 0; i < FF_MAX; i++) {
    if (i >= u_count) break;
    vec4 c = u_colors[i];
    float h = radians(c.z);
    L += w[i] * c.x;
    C += w[i] * c.y;
    A += w[i] * c.w;
    hue += w[i] * c.y * vec2(cos(h), sin(h));
    sumC += abs(w[i]) * c.y;
  }
  float coherence = length(hue) / max(sumC, 1e-6);
  L = clamp(L, u_colorRange.x, u_colorRange.y);
  C = clamp(C, 0.0, u_colorRange.z) * smoothstep(0.0, 0.45, coherence);
  vec2 ab = length(hue) > 1e-9 ? normalize(hue) * C : vec2(0.0);
  return vec4(pd_oklabToLinearInGamut(vec3(L, ab)), clamp(A, 0.0, 1.0));
}
`;

const pointsOf = (data: FreeformData, size: readonly [number, number]) =>
  data.points.slice(0, MAX_POINTS).map((p) => [...toUnits(p, size), p.spread] as const);

export const softCells = defineGenerator<FreeformValues, FreeformData>({
  id: 'freeform-soft-cells',
  label: 'Soft cells',
  kind: 'direct',
  settings: ['softness'],
  glsl: /* glsl */ `${SHARED_GLSL}
uniform float u_sigma;
vec4 pd_generate(vec2 uv) {
  vec2 q = pd_units(uv);
  float e[FF_MAX];
  float top = -1e30;
  for (int i = 0; i < FF_MAX; i++) {
    e[i] = -1e30;
    if (i >= u_count) continue;
    // Smoothed distance (no point at the tip), so edges are equally soft however far apart points are.
    vec2 d = (q - ff_point(i)) / ff_spread(i);
    e[i] = -sqrt(dot(d, d) + u_sigma * u_sigma) / u_sigma;
    top = max(top, e[i]);
  }
  float w[FF_MAX];
  float sum = 0.0;
  for (int i = 0; i < FF_MAX; i++) {
    w[i] = i < u_count ? exp(e[i] - top) : 0.0;
    sum += w[i];
  }
  for (int i = 0; i < FF_MAX; i++) w[i] /= sum;
  return ff_blend(w);
}
`,
  uniforms: ({ settings, data }) => ({ ...pointUniforms(data.points), u_softness: settings.softness, u_sigma: cellsSigma(settings.softness) }),
});

export const smoothInverseDistance = defineGenerator<FreeformValues, FreeformData>({
  id: 'freeform-inverse-distance',
  label: 'Smooth inverse distance',
  kind: 'direct',
  settings: ['softness'],
  glsl: /* glsl */ `${SHARED_GLSL}
uniform float u_epsilon;
uniform float u_power;
vec4 pd_generate(vec2 uv) {
  vec2 q = pd_units(uv);
  float w[FF_MAX];
  float sum = 0.0;
  for (int i = 0; i < FF_MAX; i++) {
    w[i] = 0.0;
    if (i >= u_count) continue;
    vec2 d = (q - ff_point(i)) / ff_spread(i);
    w[i] = pow(dot(d, d) + u_epsilon * u_epsilon, -0.5 * u_power);
    sum += w[i];
  }
  for (int i = 0; i < FF_MAX; i++) w[i] /= sum;
  return ff_blend(w);
}
`,
  uniforms: ({ settings, data }) => ({
    ...pointUniforms(data.points),
    u_softness: settings.softness,
    u_epsilon: idwEpsilon(settings.softness),
    u_power: idwPower(settings.softness),
  }),
});

export const smoothSurface = defineGenerator<FreeformValues, FreeformData>({
  id: 'freeform-smooth-surface',
  label: 'Smooth surface',
  kind: 'direct',
  settings: ['softness'],
  glsl: /* glsl */ `${SHARED_GLSL}
uniform float u_surface[${SURFACE_ROWS * MAX_POINTS}];
float ff_kernel(vec2 d) {
  float r2 = dot(d, d);
  return r2 <= 1e-12 ? 0.0 : 0.5 * r2 * log(r2);
}
vec4 pd_generate(vec2 uv) {
  vec2 q = pd_units(uv);
  float k[FF_MAX];
  for (int j = 0; j < FF_MAX; j++) k[j] = j < u_count ? ff_kernel(q - ff_point(j)) : 0.0;
  float w[FF_MAX];
  for (int i = 0; i < FF_MAX; i++) {
    float v = u_surface[FF_MAX * FF_MAX + i] + q.x * u_surface[(FF_MAX + 1) * FF_MAX + i] + q.y * u_surface[(FF_MAX + 2) * FF_MAX + i];
    for (int j = 0; j < FF_MAX; j++) v += k[j] * u_surface[j * FF_MAX + i];
    // Smoothly keep weights above zero, so the surface never invents colours outside the palette.
    w[i] = i < u_count ? 0.5 * (v + sqrt(v * v + ${SURFACE_FLOOR})) : 0.0;
  }
  float sum = 0.0;
  for (int i = 0; i < FF_MAX; i++) sum += w[i];
  for (int i = 0; i < FF_MAX; i++) w[i] /= sum;
  return ff_blend(w);
}
`,
  uniforms: ({ settings, data }, frame) => ({
    ...pointUniforms(data.points),
    u_softness: settings.softness,
    u_surface: surfaceMatrix(pointsOf(data, unitSize(frame)), settings.softness),
  }),
});

export const BLEND_METHODS: readonly Generator<FreeformValues, FreeformData>[] = [softCells, smoothInverseDistance, smoothSurface];
