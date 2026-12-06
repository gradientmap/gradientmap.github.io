/**
 * Palettes: the palette generator ("New palette" and shuffle) and colours taken from a picture
 * (k-means in OKLab). Pure colour maths on OKLCH colours; nothing here knows about a particular tool.
 *
 * Every function takes its random numbers from the caller (for example `mulberry32(seed)`), so the same
 * seed gives the same palette on every device. Locked colours are never changed.
 */
import { normalizeOklch, rgbToOklch, toGamut, type Oklch } from './color.ts';

export type Harmony = 'similar' | 'opposite' | 'triadic' | 'random';
export type Temperature = 'any' | 'warm' | 'cool';
export type Tone = 'any' | 'dark' | 'light';
export type Saturation = 'any' | 'muted' | 'vivid';

/** Optional limits for new colours. "any" means no limit. */
export interface Mood {
  readonly temperature: Temperature;
  readonly tone: Tone;
  readonly saturation: Saturation;
}

export const ANY_MOOD: Mood = { temperature: 'any', tone: 'any', saturation: 'any' };

/** OKLCH hue bands, in degrees. Warm runs from pink through red and orange to yellow; cool from teal through blue to violet. */
const HUE_BANDS: Record<Exclude<Temperature, 'any'>, readonly [number, number]> = {
  warm: [-30, 100],
  cool: [150, 295],
};
const TONES: Record<Tone, readonly [number, number]> = { any: [0.3, 0.9], dark: [0.16, 0.55], light: [0.7, 0.96] };
const SATURATIONS: Record<Saturation, readonly [number, number]> = { any: [0.07, 0.2], muted: [0.02, 0.075], vivid: [0.16, 0.3] };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrapHue = (h: number) => ((h % 360) + 360) % 360;

/** The shortest way round from hue a towards hue b, by t. */
export function lerpHue(a: number, b: number, t: number): number {
  const delta = ((((b - a) % 360) + 540) % 360) - 180;
  return wrapHue(a + delta * t);
}

/** Blends two OKLCH colours (hue the short way round), for nudging a colour towards a new one. */
export function lerpOklch(a: Oklch, b: Oklch, t: number): Oklch {
  // A grey has no real hue: take the other colour's, so a grey never swings through a rainbow.
  const ha = a.c < 1e-4 ? b.h : a.h;
  const hb = b.c < 1e-4 ? ha : b.h;
  return normalizeOklch(toGamut({ l: lerp(a.l, b.l, t), c: lerp(a.c, b.c, t), h: lerpHue(ha, hb, t), alpha: lerp(a.alpha, b.alpha, t) }));
}

/** Squeezes the whole hue circle into the band, keeping the order of hues, so a harmony stays varied. */
export function fitHue(h: number, temperature: Temperature): number {
  if (temperature === 'any') return wrapHue(h);
  const [start, end] = HUE_BANDS[temperature];
  return wrapHue(start + (wrapHue(h - start) / 360) * (end - start));
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Hues for `count` colours in a harmony around `anchor`. The first one is the anchor itself. */
export function harmonyHues(anchor: number, harmony: Harmony, count: number, random: () => number): number[] {
  const jitter = (size: number) => (random() * 2 - 1) * size;
  return Array.from({ length: count }, (_, i) => {
    if (i === 0) return wrapHue(anchor);
    switch (harmony) {
      case 'similar': {
        // Neighbours on alternating sides, each a little further out: 0, +18, −18, +36, …
        const side = i % 2 === 1 ? 1 : -1;
        return wrapHue(anchor + side * Math.ceil(i / 2) * 18 + jitter(5));
      }
      case 'opposite':
        return wrapHue(anchor + (i % 2 === 1 ? 180 : 0) + jitter(16));
      case 'triadic':
        return wrapHue(anchor + (i % 3) * 120 + jitter(10));
      case 'random':
        return random() * 360;
    }
  });
}

export interface GenerateOptions {
  /** The current palette. The result has the same number of colours. */
  readonly colors: readonly Oklch[];
  /** Locked colours (same order as `colors`) stay exactly as they are. */
  readonly locked: readonly boolean[];
  readonly harmony: Harmony;
  readonly mood?: Mood;
  readonly random: () => number;
}

/**
 * A new palette in a harmony. It is built around the first locked colour, or around a random hue when
 * nothing is locked. Lightness is spread out so neighbouring colours always differ in lightness too.
 */
export function generatePalette(options: GenerateOptions): Oklch[] {
  const { colors, locked, harmony, random } = options;
  const mood = options.mood ?? ANY_MOOD;
  const anchorIndex = locked.findIndex(Boolean);
  const anchor = anchorIndex >= 0 ? colors[anchorIndex].h : random() * 360;
  // Hues for the free colours: the anchor's own hue is used by the locked colour, unless nothing is locked.
  const free = colors.map((_, i) => i).filter((i) => !locked[i]);
  const hues = harmonyHues(anchor, harmony, free.length + (anchorIndex >= 0 ? 1 : 0), random).slice(anchorIndex >= 0 ? 1 : 0);
  const [l0, l1] = TONES[mood.tone];
  const [c0, c1] = SATURATIONS[mood.saturation];
  const steps = Math.max(1, free.length - 1);
  const lightness = shuffled(
    free.map((_, k) => lerp(l0, l1, free.length === 1 ? random() : k / steps + (random() - 0.5) * (0.6 / steps))),
    random,
  );
  const out = [...colors];
  free.forEach((index, k) => {
    out[index] = normalizeOklch(
      toGamut({
        l: Math.min(l1, Math.max(l0, lightness[k])),
        c: lerp(c0, c1, random()),
        h: fitHue(hues[k], mood.temperature),
        alpha: colors[index].alpha,
      }),
    );
  });
  return out;
}

/** The same colours in a new order. Locked colours keep their place. */
export function reorderPalette(colors: readonly Oklch[], locked: readonly boolean[], random: () => number): Oklch[] {
  const free = colors.map((_, i) => i).filter((i) => !locked[i]);
  if (free.length < 2) return [...colors];
  let order = shuffled(free, random);
  // Make sure something actually moves.
  for (let attempt = 0; attempt < 8 && order.every((v, k) => v === free[k]); attempt++) order = shuffled(free, random);
  if (order.every((v, k) => v === free[k])) order = [...free.slice(1), free[0]];
  const out = [...colors];
  free.forEach((index, k) => (out[index] = colors[order[k]]));
  return out;
}

/** Turns every free colour's hue by the same amount. Lightness and chroma stay, within what a screen can show. */
export function shiftHues(colors: readonly Oklch[], locked: readonly boolean[], degrees: number): Oklch[] {
  return colors.map((c, i) => (locked[i] ? c : normalizeOklch(toGamut({ ...c, h: wrapHue(c.h + degrees) }))));
}

// ---------- Colours from a picture ----------

type Lab = readonly [number, number, number];

const toLab = (c: Oklch): Lab => {
  const h = (c.h * Math.PI) / 180;
  return [c.l, c.c * Math.cos(h), c.c * Math.sin(h)];
};

const fromLab = ([l, a, b]: Lab): Oklch => {
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return normalizeOklch(toGamut({ l, c: Math.hypot(a, b), h: h < 0 ? h + 360 : h, alpha: 1 }));
};

const dist2 = (p: Lab, q: Lab) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

/**
 * The main colours of a picture: k-means in OKLab, started with k-means++ from the given random numbers
 * (so the same picture always gives the same colours). `rgba` is 8-bit RGBA pixels, as from
 * `getImageData`; see-through pixels are ignored. Colours come back sorted from dark to light. A picture
 * with fewer distinct colours than asked for gives fewer colours.
 */
export function paletteFromPixels(rgba: Uint8ClampedArray | readonly number[], count: number, random: () => number, iterations = 16): Oklch[] {
  // Count each distinct colour once (pictures repeat colours a lot), as OKLab with a weight.
  const seen = new Map<number, number>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const points: Lab[] = [];
  const weights: number[] = [];
  for (const [key, weight] of seen) {
    points.push(toLab(rgbToOklch({ r: ((key >> 16) & 255) / 255, g: ((key >> 8) & 255) / 255, b: (key & 255) / 255, alpha: 1 })));
    weights.push(weight);
  }
  const k = Math.min(Math.max(1, Math.round(count)), points.length);
  if (k === 0) return [];

  // k-means++: each new centre is picked with a chance that grows with its distance from the others.
  const pick = (scores: readonly number[]) => {
    const total = scores.reduce((a, b) => a + b, 0);
    let r = random() * total;
    for (let i = 0; i < scores.length; i++) {
      r -= scores[i];
      if (r <= 0) return i;
    }
    return scores.length - 1;
  };
  const centres: Lab[] = [points[pick(weights)]];
  const nearest = points.map((p) => dist2(p, centres[0]));
  while (centres.length < k) {
    const next = points[pick(nearest.map((d, i) => d * weights[i]))];
    centres.push(next);
    points.forEach((p, i) => (nearest[i] = Math.min(nearest[i], dist2(p, next))));
  }

  const owner = new Int32Array(points.length);
  for (let round = 0; round < iterations; round++) {
    let moved = false;
    points.forEach((p, i) => {
      let best = 0;
      let bestD = Infinity;
      centres.forEach((c, j) => {
        const d = dist2(p, c);
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      if (owner[i] !== best) moved = true;
      owner[i] = best;
    });
    const sums = centres.map(() => [0, 0, 0, 0]);
    points.forEach((p, i) => {
      const s = sums[owner[i]];
      const w = weights[i];
      s[0] += p[0] * w;
      s[1] += p[1] * w;
      s[2] += p[2] * w;
      s[3] += w;
    });
    sums.forEach((s, j) => {
      if (s[3] > 0) centres[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
    if (!moved && round > 0) break;
  }
  return centres.map(fromLab).sort((a, b) => a.l - b.l);
}
