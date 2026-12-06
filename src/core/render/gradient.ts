/**
 * The gradient map as the GPU sees it: a lookup table of colours blended in OKLCH (engine rule 9).
 * Gradient-map generators (Blobs, Flow) produce a value 0–1 that picks a colour from this table.
 */
import { oklchToRgb, toGamut, type Oklch } from '../color.ts';
import type { DataTexture } from './types.ts';

export interface GradientStop {
  /** 0–1 along the gradient. */
  readonly position: number;
  readonly color: Oklch;
}

/** Number of entries in the lookup table. Neighbouring entries are blended in the shader. */
export const GRADIENT_LUT_SIZE = 1024;

/** Below this chroma a colour counts as grey, and its hue is ignored when blending. */
const GREY = 1e-3;

/** Blends two OKLCH colours, taking the short way round the hue circle. */
export function mixOklch(a: Oklch, b: Oklch, t: number): Oklch {
  let ha = a.h;
  let hb = b.h;
  if (a.c < GREY) ha = hb;
  if (b.c < GREY) hb = ha;
  let dh = hb - ha;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  let h = ha + dh * t;
  h = ((h % 360) + 360) % 360;
  return {
    l: a.l + (b.l - a.l) * t,
    c: a.c + (b.c - a.c) * t,
    h,
    alpha: a.alpha + (b.alpha - a.alpha) * t,
  };
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** The colour at a position along the gradient (OKLCH). */
export function sampleGradient(stops: readonly GradientStop[], position: number): Oklch {
  if (stops.length === 0) return { l: 0, c: 0, h: 0, alpha: 0 };
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  if (position <= sorted[0].position) return sorted[0].color;
  const last = sorted[sorted.length - 1];
  if (position >= last.position) return last.color;
  let i = 0;
  while (sorted[i + 1].position < position) i++;
  const a = sorted[i];
  const b = sorted[i + 1];
  const span = b.position - a.position;
  return span <= 0 ? b.color : mixOklch(a.color, b.color, (position - a.position) / span);
}

/** The lookup table as RGBA floats: linear sRGB with premultiplied alpha, pulled into screen range. */
export function gradientLut(stops: readonly GradientStop[], size = GRADIENT_LUT_SIZE): DataTexture {
  const data = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) {
    const color = sampleGradient(stops, i / (size - 1));
    const rgb = oklchToRgb(toGamut(color));
    const alpha = Math.min(1, Math.max(0, color.alpha));
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    data[i * 4] = toLinear(clamp(rgb.r)) * alpha;
    data[i * 4 + 1] = toLinear(clamp(rgb.g)) * alpha;
    data[i * 4 + 2] = toLinear(clamp(rgb.b)) * alpha;
    data[i * 4 + 3] = alpha;
  }
  return { width: size, height: 1, data };
}
