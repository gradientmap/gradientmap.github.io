/**
 * Colour maths for the CPU side. Designs store every colour in OKLCH; screens and exports use sRGB.
 * Conversions follow Björn Ottosson's OKLab definition.
 */

/** A colour in OKLCH. `l` is 0–1, `c` is 0 or more (screen colours stay under about 0.37), `h` is degrees 0–360, `alpha` is 0–1. */
export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
  readonly alpha: number;
}

/** sRGB with channels 0–1 (gamma encoded, as in hex). */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly alpha: number;
}

export function oklch(l: number, c: number, h: number, alpha = 1): Oklch {
  return { l, c, h, alpha };
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.sign(v) * Math.abs(v) ** (1 / 2.4) - 0.055);

/** Linear sRGB → OKLCH. */
function linearToOklch(r: number, g: number, b: number, alpha: number): Oklch {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h, alpha };
}

/** OKLCH → linear sRGB (may fall outside 0–1 when the colour is out of gamut). */
function oklchToLinear(color: Oklch): [number, number, number] {
  const hr = (color.h * Math.PI) / 180;
  const A = color.c * Math.cos(hr);
  const B = color.c * Math.sin(hr);
  const l = (color.l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (color.l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (color.l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function rgbToOklch(rgb: Rgb): Oklch {
  return linearToOklch(toLinear(rgb.r), toLinear(rgb.g), toLinear(rgb.b), rgb.alpha);
}

/** OKLCH → sRGB without gamut mapping; channels may fall outside 0–1. */
export function oklchToRgb(color: Oklch): Rgb {
  const [r, g, b] = oklchToLinear(color);
  return { r: toGamma(r), g: toGamma(g), b: toGamma(b), alpha: color.alpha };
}

/** True when a screen can show the colour (sRGB). */
export function inGamut(color: Oklch, tolerance = 1e-6): boolean {
  return oklchToLinear(color).every((v) => v >= -tolerance && v <= 1 + tolerance);
}

/**
 * Pulls a colour a screen cannot show back into sRGB by lowering its chroma,
 * keeping lightness and hue. Colours already in gamut come back unchanged.
 */
export function toGamut(color: Oklch): Oklch {
  if (color.l >= 1) return { l: 1, c: 0, h: color.h, alpha: color.alpha };
  if (color.l <= 0) return { l: 0, c: 0, h: color.h, alpha: color.alpha };
  if (inGamut(color)) return color;
  let low = 0;
  let high = color.c;
  for (let i = 0; i < 32; i++) {
    const mid = (low + high) / 2;
    if (inGamut({ ...color, c: mid })) low = mid;
    else high = mid;
  }
  return { ...color, c: low };
}

const HEX = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Reads #rgb, #rgba, #rrggbb or #rrggbbaa (the # is optional). Returns null for anything else. */
export function hexToOklch(hex: string): Oklch | null {
  const match = HEX.exec(hex.trim());
  if (!match) return null;
  let digits = match[1];
  if (digits.length <= 4) digits = [...digits].map((d) => d + d).join('');
  const channel = (i: number) => parseInt(digits.slice(i * 2, i * 2 + 2), 16) / 255;
  return rgbToOklch({ r: channel(0), g: channel(1), b: channel(2), alpha: digits.length === 8 ? channel(3) : 1 });
}

/**
 * Writes lowercase #rrggbb, or #rrggbbaa when the colour is not fully opaque.
 * Out-of-gamut colours are pulled into range first. hexToOklch → oklchToHex always gives back the same hex.
 */
export function oklchToHex(color: Oklch): string {
  const rgb = oklchToRgb(toGamut(color));
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  const alpha = Math.min(1, Math.max(0, color.alpha));
  return `#${byte(rgb.r)}${byte(rgb.g)}${byte(rgb.b)}${alpha < 1 ? byte(alpha) : ''}`;
}

/** True for a well-formed OKLCH object with finite numbers. */
export function isOklch(value: unknown): value is Oklch {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return [v.l, v.c, v.h, v.alpha].every((n) => typeof n === 'number' && Number.isFinite(n));
}

/** Clamps a stored colour to valid ranges (lightness and alpha 0–1, chroma not negative, hue 0–360). */
export function normalizeOklch(color: Oklch): Oklch {
  const h = color.h % 360;
  return {
    l: Math.min(1, Math.max(0, color.l)),
    c: Math.max(0, color.c),
    h: h < 0 ? h + 360 : h,
    alpha: Math.min(1, Math.max(0, color.alpha)),
  };
}

export function sameColor(a: Oklch, b: Oklch): boolean {
  return a.l === b.l && a.c === b.c && a.h === b.h && a.alpha === b.alpha;
}
