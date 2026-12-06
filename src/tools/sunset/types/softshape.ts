/**
 * Soft shape: a smooth closed curve filled with the gradient stops, its edge blurred, on a background
 * colour (direct colour; docs/sunset-spec.md section 1).
 *
 * The shape is stored as 4 to 16 dots on its outline, in order around it. A closed centripetal
 * Catmull-Rom curve runs through every dot; it never forms loops or cusps between two dots, so dragging
 * one dot bends the outline smoothly. The curve is measured in distance units (the shorter side is 1), so
 * its roundness is the same at every ratio. On the CPU it is cut into a polygon of short straight pieces;
 * the shader finds each pixel's signed distance to that polygon and blurs the edge over that distance.
 *
 * The fill is a linear gradient across the shape at the fill angle (CSS angles: 180° runs from the top of
 * the shape to its bottom). It always spans the shape itself, so moving the shape moves its colours too.
 */
import type { Oklch } from '../../../core/color.ts';
import { gradientLut, GRADIENT_LUT_SIZE, type GradientStop } from '../../../core/render/gradient.ts';
import { defineGenerator, type DataTexture } from '../../../core/render/types.ts';
import type { SettingValues } from '../../../core/settings.ts';
// The even-odd rule, the same as the shader uses.
import { insidePolygon, type Spot } from '../../../ui/canvas/geometry.ts';

export const MIN_SHAPE_POINTS = 4;
export const MAX_SHAPE_POINTS = 16;
/** Outline dots may sit a little past the canvas edge, so a shape can run off the canvas. */
export const SHAPE_MIN = -0.5;
export const SHAPE_MAX = 1.5;
/** The polygon the shader draws has at most this many corners. */
export const MAX_CURVE_SAMPLES = 160;

export type { Spot };

export interface SoftShapeValues extends SettingValues {
  readonly shapeBlur: number;
  readonly shapeFillAngle: number;
}

export interface SoftShapeData {
  readonly stops: readonly GradientStop[];
  /** Outline dots, 0–1 across and down the canvas (may lie a little outside it). */
  readonly outline: readonly Spot[];
  readonly background: Oklch;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Canvas size in distance units (the shorter side is 1). */
function units(size: { w: number; h: number }): [number, number] {
  const short = Math.min(size.w, size.h);
  return [size.w / short, size.h / short];
}

/** Pieces per span between two dots, so the whole curve stays under the shader's limit. */
export const piecesPerSpan = (dots: number) => clamp(Math.floor(MAX_CURVE_SAMPLES / Math.max(1, dots)), 6, 32);

/**
 * The smooth closed curve through the dots, as a polygon (0–1 canvas positions). Each span from dot i to
 * dot i + 1 gives `pieces` corners, starting at dot i, so corner k belongs to span floor(k / pieces).
 */
export function shapeCurve(dots: readonly Spot[], size: { w: number; h: number }, pieces = piecesPerSpan(dots.length)): Spot[] {
  const n = dots.length;
  if (n < 3) return dots.map((d) => ({ x: d.x, y: d.y }));
  const [w, h] = units(size);
  const p = dots.map((d) => [d.x * w, d.y * h] as const);
  const out: Spot[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n];
    const p1 = p[i];
    const p2 = p[(i + 1) % n];
    const p3 = p[(i + 2) % n];
    // Centripetal knots (alpha 0.5): no loops or cusps inside a span.
    const knot = (a: readonly number[], b: readonly number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0;
    const t1 = t0 + knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    for (let k = 0; k < pieces; k++) {
      const t = t1 + ((t2 - t1) * k) / pieces;
      const pt = [0, 1].map((c) => {
        const a1 = ((t1 - t) * p0[c] + (t - t0) * p1[c]) / (t1 - t0);
        const a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
        const a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      });
      out.push({ x: pt[0] / w, y: pt[1] / h });
    }
  }
  return out;
}

/** Distance from a spot to the segment a–b, in the units given. */
function segmentDistance(spot: Spot, a: Spot, b: Spot, w: number, h: number): number {
  const ex = (b.x - a.x) * w;
  const ey = (b.y - a.y) * h;
  const px = (spot.x - a.x) * w;
  const py = (spot.y - a.y) * h;
  const t = clamp((px * ex + py * ey) / Math.max(1e-12, ex * ex + ey * ey), 0, 1);
  return Math.hypot(px - ex * t, py - ey * t);
}

/** Signed distance (distance units) from a spot to the shape's edge: negative inside. CPU copy of the shader. */
export function shapeDistance(dots: readonly Spot[], spot: Spot, size: { w: number; h: number }): number {
  const polygon = shapeCurve(dots, size);
  const [w, h] = units(size);
  let d = Infinity;
  for (let i = 0; i < polygon.length; i++) d = Math.min(d, segmentDistance(spot, polygon[i], polygon[(i + 1) % polygon.length], w, h));
  return insidePolygon(polygon, spot) ? -d : d;
}

/**
 * Where a new dot added at a spot goes in the list: after the dot that starts the span of the outline
 * nearest the spot, so the outline bends out to the new dot instead of crossing itself.
 */
export function insertIndex(dots: readonly Spot[], spot: Spot, size: { w: number; h: number }): number {
  const pieces = piecesPerSpan(dots.length);
  const polygon = shapeCurve(dots, size, pieces);
  const [w, h] = units(size);
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < polygon.length; k++) {
    const d = segmentDistance(spot, polygon[k], polygon[(k + 1) % polygon.length], w, h);
    if (d < bestD) {
      bestD = d;
      best = Math.floor(k / pieces);
    }
  }
  return best + 1;
}

/**
 * Outline dots for a soft ribbon along a middle line (used by presets and the starting shape): one dot on
 * each side of every middle-line dot, and one past each end for the round caps. `halfWidth` is in distance
 * units; `size` is the ratio the ribbon is laid out for.
 */
export function ribbon(spine: readonly Spot[], halfWidth: number, size: { w: number; h: number }): Spot[] {
  const [w, h] = units(size);
  const p = spine.map((s) => [s.x * w, s.y * h] as const);
  const n = p.length;
  const tangent = (i: number) => {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as const;
  };
  const at = (i: number, side: number, along: number) => {
    const [tx, ty] = tangent(i);
    return [p[i][0] - ty * halfWidth * side + tx * halfWidth * along, p[i][1] + tx * halfWidth * side + ty * halfWidth * along] as const;
  };
  const dots = [
    ...p.map((_, i) => at(i, 1, 0)),
    at(n - 1, 0, 1),
    ...p.map((_, i) => at(n - 1 - i, -1, 0)),
    at(0, 0, -1),
  ];
  const round = (v: number) => Math.round(clamp(v, SHAPE_MIN, SHAPE_MAX) * 1000) / 1000;
  return dots.map(([x, y]) => ({ x: round(x / w), y: round(y / h) }));
}

/** Edge blur in distance units, from the slider (0–1). Small values stay crisp; 1 is a very soft cloud. */
export const blurWidth = (blur: number) => 0.004 + 0.32 * Math.pow(clamp(blur, 0, 1), 1.6);

/** The direction of a CSS angle in canvas orientation (y goes down). */
function direction(degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;
  return [Math.sin(a), -Math.cos(a)];
}

/** Where the fill starts and how far it runs along its direction, in distance units, so it spans the shape. */
export function fillSpan(polygon: readonly Spot[], degrees: number, size: { w: number; h: number }): { min: number; range: number } {
  const [w, h] = units(size);
  const [dx, dy] = direction(degrees);
  let min = Infinity;
  let max = -Infinity;
  for (const p of polygon) {
    const v = p.x * w * dx + p.y * h * dy;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  if (!Number.isFinite(min)) return { min: 0, range: 1 };
  return { min, range: Math.max(1e-4, max - min) };
}

/** OKLCH → OKLab with alpha, as the shader blends in OKLab. */
function oklab(color: Oklch): [number, number, number, number] {
  const h = (color.h * Math.PI) / 180;
  return [color.l, color.c * Math.cos(h), color.c * Math.sin(h), clamp(color.alpha, 0, 1)];
}

// The polygon and lookup table only change when the outline or stops do, not when a setting moves.
let curveCache: { key: string; polygon: Spot[]; texture: DataTexture } | null = null;
function curveFor(outline: readonly Spot[], size: { w: number; h: number }) {
  const [w, h] = units(size);
  const key = `${w.toFixed(5)}:${h.toFixed(5)}:${JSON.stringify(outline)}`;
  if (curveCache?.key !== key) {
    const polygon = shapeCurve(outline, size);
    const data = new Float32Array(MAX_CURVE_SAMPLES * 4);
    polygon.forEach((p, i) => data.set([p.x, p.y, 0, 0], i * 4));
    curveCache = { key, polygon, texture: { width: MAX_CURVE_SAMPLES, height: 1, data } };
  }
  return curveCache;
}

let lutCache: { key: string; lut: DataTexture } | null = null;
function stopsLut(stops: readonly GradientStop[]): DataTexture {
  const key = JSON.stringify(stops);
  if (lutCache?.key !== key) lutCache = { key, lut: gradientLut(stops) };
  return lutCache.lut;
}

export const softShapeGenerator = defineGenerator<SoftShapeValues, SoftShapeData>({
  id: 'sunset-softshape',
  label: 'Soft shape',
  kind: 'direct',
  settings: ['shapeBlur', 'shapeFillAngle'],
  glsl: /* glsl */ `
uniform sampler2D u_shapeCurve;  // ${MAX_CURVE_SAMPLES} corners: x, y (0–1)
uniform int u_shapeCount;
uniform sampler2D u_shapeStops;  // ${GRADIENT_LUT_SIZE} entries, linear premultiplied
uniform vec4 u_shapeBackground;  // OKLab and alpha
uniform float u_shapeBlur;       // distance units
uniform vec2 u_shapeFillDir;     // direction of the fill angle (y down)
uniform vec2 u_shapeFill;        // start and length along the direction, distance units

vec4 shape_stops(float t) {
  float x = clamp(t, 0.0, 1.0) * float(${GRADIENT_LUT_SIZE - 1});
  int i = int(floor(x));
  int j = min(i + 1, ${GRADIENT_LUT_SIZE - 1});
  return mix(texelFetch(u_shapeStops, ivec2(i, 0), 0), texelFetch(u_shapeStops, ivec2(j, 0), 0), x - float(i));
}

vec2 shape_corner(int i) { return pd_units(texelFetch(u_shapeCurve, ivec2(i, 0), 0).xy); }

// Signed distance to the polygon, negative inside (even-odd rule).
float shape_distance(vec2 p) {
  vec2 first = shape_corner(0);
  vec2 prev = shape_corner(u_shapeCount - 1);
  float d = dot(p - first, p - first);
  float s = 1.0;
  for (int i = 0; i < ${MAX_CURVE_SAMPLES}; i++) {
    if (i >= u_shapeCount) break;
    vec2 v = shape_corner(i);
    vec2 e = prev - v;
    vec2 w = p - v;
    vec2 b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-12), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= v.y, p.y < prev.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
    prev = v;
  }
  return s * sqrt(d);
}

vec4 pd_generate(vec2 uv) {
  vec2 p = pd_units(uv);
  // Never sharper than about one and a half pixels, so a crisp edge is still smooth.
  float blur = max(u_shapeBlur, 1.5 / u_unit);
  float cover = 1.0 - smoothstep(-blur, blur, shape_distance(p));

  vec4 fill = shape_stops((dot(p, u_shapeFillDir) - u_shapeFill.x) / u_shapeFill.y);
  vec3 fillLab = pd_linearToOklab(fill.a > 0.0 ? fill.rgb / fill.a : vec3(0.0));
  float w = cover * fill.a;
  float alpha = w + u_shapeBackground.a * (1.0 - w);
  // The edge blends from background to fill in OKLab (engine rule 9).
  vec3 lab = mix(u_shapeBackground.rgb, fillLab, alpha > 0.0 ? w / alpha : 1.0);
  return vec4(pd_oklabToLinearInGamut(lab), alpha);
}
`,
  textures: ({ data }, frame) => ({
    u_shapeCurve: curveFor(data.outline, { w: frame.width, h: frame.height }).texture,
    u_shapeStops: stopsLut(data.stops),
  }),
  uniforms: ({ settings, data }, frame) => {
    const size = { w: frame.width, h: frame.height };
    const { polygon } = curveFor(data.outline, size);
    const span = fillSpan(polygon, settings.shapeFillAngle, size);
    return {
      u_shapeCount: Math.max(1, Math.min(MAX_CURVE_SAMPLES, polygon.length)),
      u_shapeBackground: oklab(data.background),
      u_shapeBlur: blurWidth(settings.shapeBlur),
      u_shapeFillDir: direction(settings.shapeFillAngle),
      u_shapeFill: [span.min, span.range],
    };
  },
});
