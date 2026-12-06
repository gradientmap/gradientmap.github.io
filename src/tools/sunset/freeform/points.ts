/**
 * Freeform colour points and the CPU side of the blending methods (step 1.1 prototype).
 *
 * Points are stored relative to the canvas (x, y from 0 to 1, top left origin, engine rule 2). For
 * blending they are converted to distance units (the shorter side is 1), so a point's influence is a
 * circle at every ratio. The same maths is mirrored in TypeScript for the tests.
 */
import type { Oklch } from '../../../core/color.ts';
import type { FrameInfo } from '../../../core/render/types.ts';

export const MAX_POINTS = 8;

export interface FreeformPoint {
  readonly id: string;
  /** 0–1 across the canvas. */
  readonly x: number;
  /** 0–1 down the canvas. */
  readonly y: number;
  readonly color: Oklch;
  /** How far the point's colour reaches. 1 is normal; 0.25 small, 3 large. */
  readonly spread: number;
}

export interface FreeformData {
  readonly points: readonly FreeformPoint[];
}

export const SPREAD_MIN = 0.25;
export const SPREAD_MAX = 3;

/** Canvas size in distance units: the shorter side is 1. */
export function unitSize(frame: Pick<FrameInfo, 'width' | 'height' | 'unit'>): [number, number] {
  return [frame.width / frame.unit, frame.height / frame.unit];
}

/** A point's position in distance units. */
export function toUnits(point: Pick<FreeformPoint, 'x' | 'y'>, size: readonly [number, number]): [number, number] {
  return [point.x * size[0], point.y * size[1]];
}

/** Uniforms every method shares: positions (as 0–1, converted in the shader), spreads and colours. */
export function pointUniforms(points: readonly FreeformPoint[]) {
  const used = points.slice(0, MAX_POINTS);
  const pos = new Float32Array(MAX_POINTS * 4);
  const colors = new Float32Array(MAX_POINTS * 4);
  let minL = 1;
  let maxL = 0;
  let maxC = 0;
  used.forEach((p, i) => {
    pos.set([p.x, p.y, Math.min(SPREAD_MAX, Math.max(SPREAD_MIN, p.spread)), 0], i * 4);
    colors.set([p.color.l, p.color.c, p.color.h, p.color.alpha], i * 4);
    minL = Math.min(minL, p.color.l);
    maxL = Math.max(maxL, p.color.l);
    maxC = Math.max(maxC, p.color.c);
  });
  return {
    u_points: pos,
    u_colors: colors,
    u_count: used.length,
    // The smooth surface can overshoot; colours are kept inside the palette's own lightness and chroma.
    u_colorRange: [minL, maxL, maxC, 0],
  };
}

// --- Softness for each method (0–1 slider → the method's own measure) ---

/** Soft cells: width of the soft edge between colours, in distance units. */
export const cellsSigma = (softness: number) => 0.02 + 0.25 * softness;
/** Smooth inverse distance: smoothing radius (no sharp spot at the point) and falloff power. */
export const idwEpsilon = (softness: number) => 0.01 + 0.3 * softness;
export const idwPower = (softness: number) => 4 - 2.5 * softness;
/** Smooth surface: how loosely the surface has to pass through each colour. */
export const surfaceLambda = (softness: number, spread: number) => 1e-4 + (0.08 * softness * softness) / (spread * spread);

// --- Weights (CPU mirror of the shaders, used by the tests) ---

function normalise(w: number[]): number[] {
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / sum);
}

/** Soft cells: exp(-smoothed distance / width), normalised. */
export function cellsWeights(q: readonly [number, number], pts: readonly (readonly [number, number, number])[], softness: number): number[] {
  const s = cellsSigma(softness);
  const e = pts.map(([x, y, spread]) => -Math.sqrt(((q[0] - x) / spread) ** 2 + ((q[1] - y) / spread) ** 2 + s * s) / s);
  const m = Math.max(...e);
  return normalise(e.map((v) => Math.exp(v - m)));
}

/** Smooth inverse distance: 1 / (d² + ε²)^(p/2), normalised. */
export function idwWeights(q: readonly [number, number], pts: readonly (readonly [number, number, number])[], softness: number): number[] {
  const eps = idwEpsilon(softness);
  const p = idwPower(softness);
  return normalise(pts.map(([x, y, spread]) => (((q[0] - x) / spread) ** 2 + ((q[1] - y) / spread) ** 2 + eps * eps) ** (-p / 2)));
}

/** Thin-plate kernel r² log r, written with r² to avoid a square root. */
export function tpsKernel(r2: number): number {
  return r2 <= 1e-12 ? 0 : 0.5 * r2 * Math.log(r2);
}

/** Rows of the smooth-surface matrix: one per point, then constant, x and y. */
export const SURFACE_ROWS = MAX_POINTS + 3;

/**
 * Smooth surface (thin-plate spline). Solves once per change on the CPU and returns a matrix M so that
 * the weight of point i at q is Σ k_m(q) · M[m·8 + i], with k = (kernel to each point, 1, q.x, q.y).
 * Weights always add up to 1 and give each point exactly its own colour when softness is 0.
 * Points in a line (or fewer than 3) fall back to a constant term only.
 */
export function surfaceMatrix(pts: readonly (readonly [number, number, number])[], softness: number): Float32Array {
  const n = pts.length;
  const out = new Float32Array(SURFACE_ROWS * MAX_POINTS);
  if (n === 0) return out;
  const inverse = invertSurface(pts, softness, 3) ?? invertSurface(pts, softness, 1);
  if (!inverse) {
    // Should not happen; spread evenly so the picture is still drawn.
    for (let i = 0; i < n; i++) out[MAX_POINTS * MAX_POINTS + i] = 1 / n;
    return out;
  }
  const { inv, terms } = inverse;
  const size = n + terms;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) out[j * MAX_POINTS + i] = inv[j * size + i];
    for (let a = 0; a < terms; a++) out[(MAX_POINTS + a) * MAX_POINTS + i] = inv[(n + a) * size + i];
  }
  return out;
}

function invertSurface(pts: readonly (readonly [number, number, number])[], softness: number, terms: 1 | 3) {
  const n = pts.length;
  const size = n + terms;
  const a = new Float64Array(size * size);
  for (let i = 0; i < n; i++) {
    const [xi, yi, si] = pts[i];
    for (let j = 0; j < n; j++) {
      const [xj, yj] = pts[j];
      a[i * size + j] = tpsKernel((xi - xj) ** 2 + (yi - yj) ** 2) + (i === j ? surfaceLambda(softness, si) : 0);
    }
    const affine = [1, xi, yi];
    for (let t = 0; t < terms; t++) {
      a[i * size + n + t] = affine[t];
      a[(n + t) * size + i] = affine[t];
    }
  }
  const inv = invert(a, size);
  return inv ? { inv, terms } : null;
}

/** Gauss–Jordan inverse with partial pivoting. Returns null when the matrix cannot be inverted. */
export function invert(m: Float64Array, size: number): Float64Array | null {
  const a = Float64Array.from(m);
  const inv = new Float64Array(size * size);
  for (let i = 0; i < size; i++) inv[i * size + i] = 1;
  for (let col = 0; col < size; col++) {
    let pivot = col;
    for (let r = col + 1; r < size; r++) if (Math.abs(a[r * size + col]) > Math.abs(a[pivot * size + col])) pivot = r;
    const p = a[pivot * size + col];
    if (Math.abs(p) < 1e-10) return null;
    if (pivot !== col) {
      for (let k = 0; k < size; k++) {
        [a[col * size + k], a[pivot * size + k]] = [a[pivot * size + k], a[col * size + k]];
        [inv[col * size + k], inv[pivot * size + k]] = [inv[pivot * size + k], inv[col * size + k]];
      }
    }
    for (let k = 0; k < size; k++) {
      a[col * size + k] /= p;
      inv[col * size + k] /= p;
    }
    for (let r = 0; r < size; r++) {
      if (r === col) continue;
      const f = a[r * size + col];
      if (f === 0) continue;
      for (let k = 0; k < size; k++) {
        a[r * size + k] -= f * a[col * size + k];
        inv[r * size + k] -= f * inv[col * size + k];
      }
    }
  }
  return inv;
}

/** Keeps smooth-surface weights above zero without a visible kink (shared with the shader). */
export const SURFACE_FLOOR = 0.0004;

/** Smooth-surface weights at q from a matrix made by `surfaceMatrix`. */
export function surfaceWeights(q: readonly [number, number], pts: readonly (readonly [number, number, number])[], matrix: Float32Array): number[] {
  const k = new Array<number>(SURFACE_ROWS).fill(0);
  pts.forEach(([x, y], j) => (k[j] = tpsKernel((q[0] - x) ** 2 + (q[1] - y) ** 2)));
  k[MAX_POINTS] = 1;
  k[MAX_POINTS + 1] = q[0];
  k[MAX_POINTS + 2] = q[1];
  const raw = pts.map((_, i) => k.reduce((sum, km, m) => sum + km * matrix[m * MAX_POINTS + i], 0));
  // Same smooth floor as the shader, so colours stay inside the palette.
  return normalise(raw.map((v) => 0.5 * (v + Math.sqrt(v * v + SURFACE_FLOOR))));
}
