/**
 * Near-repeat avoidance for shuffle (docs/sunset-spec.md section 5). Each new result is drawn as a tiny
 * thumbnail and compared with the current design and recent results; results that look too similar are
 * skipped. There are no controls: the threshold follows the shuffle intensity, so a nudge may stay close
 * to the current design while a wild shuffle must look clearly different.
 *
 * Thumbnails are compared in OKLab, so the distance matches how different two pictures look.
 */

/** Side of the square thumbnails used for comparing, in pixels. Small enough to draw in a moment. */
export const REPEAT_THUMB_SIDE = 16;

/** How many attempts a shuffle makes before it settles for the most different result. */
export const REPEAT_ATTEMPTS = 6;

/** A tiny picture as 8-bit sRGB RGBA pixels (not premultiplied), as the renderer returns them. */
export interface Thumb {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** One thumbnail as OKLab values (three numbers per pixel), seen over black so see-through areas count as dark. */
export function toLab(thumb: Thumb): Float32Array {
  const n = thumb.width * thumb.height;
  const out = new Float32Array(n * 3);
  const d = thumb.data;
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3] / 255;
    const r = LINEAR[d[i * 4]] * a;
    const g = LINEAR[d[i * 4 + 1]] * a;
    const b = LINEAR[d[i * 4 + 2]] * a;
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[i * 3] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    out[i * 3 + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    out[i * 3 + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  return out;
}

/** Average OKLab distance between two thumbnails of the same size: 0 for the same picture, about 0.02 is barely visible. */
export function labDistance(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i += 3) sum += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
  return sum / (a.length / 3);
}

/** Distance from a picture to the nearest of the others (Infinity when there are none). */
export function nearestDistance(candidate: Float32Array, others: readonly Float32Array[]): number {
  return others.reduce((best, o) => Math.min(best, labDistance(candidate, o)), Infinity);
}

/**
 * How different a new result must look, by intensity: a nudge needs only a visible change, a wild shuffle
 * a clearly new look.
 */
export function repeatThreshold(amount: number): number {
  const t = Math.min(1, Math.max(0, amount));
  return 0.012 + 0.05 * t;
}

/**
 * Picks the first candidate far enough from every recent picture, or else the one furthest away.
 * Returns -1 only when there are no candidates.
 */
export function pickFresh(candidates: readonly Float32Array[], recent: readonly Float32Array[], threshold: number): number {
  let best = -1;
  let bestDistance = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const d = nearestDistance(candidates[i], recent);
    if (d >= threshold) return i;
    if (d > bestDistance) {
      best = i;
      bestDistance = d;
    }
  }
  return best;
}
