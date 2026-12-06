/**
 * The homepage light: film grain for the background and the soft, grainy fan of a tool's spectrum
 * that spills out from behind a glass card. Both are drawn once in the browser (no outside files,
 * so the Content Security Policy is untouched); moving the cursor only turns the fan.
 */
import { hexToOklch, oklchToRgb, toGamut, type Oklch } from '../core/color.ts';
import { mulberry32 } from '../core/render/random.ts';

/** Fan size in CSS pixels: it starts at the card's centre and reaches this far out. */
export const FAN_LENGTH = 560;
export const FAN_HEIGHT = 240;

/** Angle used before the cursor has moved, for keyboard focus, and with reduced motion. */
export const DEFAULT_ANGLE = 18;

/** Direction (degrees, clockwise from pointing right, as CSS rotate) that points away from the cursor. */
export function fanAngle(dx: number, dy: number): number {
  return (Math.atan2(-dy, -dx) * 180) / Math.PI;
}

/** Returns `next` plus or minus whole turns so it is as close as possible to `previous`, so the fan never spins the long way round. */
export function nearestAngle(previous: number, next: number): number {
  return next + 360 * Math.round((previous - next) / 360);
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How strong the fan is along its length (0 at the card's centre, 1 at the far end): hidden behind the glass, then a fade out. */
export function fanAlong(t: number): number {
  return smoothstep(0.18, 0.4, t) * (1 - smoothstep(0.7, 1, t));
}

/** How strong the fan is across its width: `u` is 0 on the centre line, 1 at the fan's edge. Soft, like blurred light. */
export function fanAcross(u: number): number {
  return 1 - smoothstep(0.3, 1, Math.abs(u));
}

/** Blends a spectrum in OKLCH (shortest way round the hue circle) into a 256-step colour table, as 0–255 RGB. */
export function spectrumTable(spectrum: readonly string[]): Uint8ClampedArray {
  const stops = spectrum.map((hex) => hexToOklch(hex)).filter((c): c is Oklch => c !== null);
  const table = new Uint8ClampedArray(256 * 3);
  if (stops.length === 0) return table;
  for (let i = 0; i < 256; i++) {
    const p = (i / 255) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(p));
    const a = stops[Math.max(0, k)];
    const b = stops[Math.max(0, k + 1)] ?? a;
    const f = stops.length === 1 ? 0 : p - k;
    let dh = b.h - a.h;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    const rgb = oklchToRgb(
      toGamut({ l: a.l + (b.l - a.l) * f, c: a.c + (b.c - a.c) * f, h: (a.h + dh * f + 360) % 360, alpha: 1 }),
    );
    table[i * 3] = Math.round(rgb.r * 255);
    table[i * 3 + 1] = Math.round(rgb.g * 255);
    table[i * 3 + 2] = Math.round(rgb.b * 255);
  }
  return table;
}

/**
 * Pixels of the fan, pointing right from the middle of its left edge, at `scale` pixels per CSS pixel.
 * Colours run along the fan over the part that shows; grain is built in, so it stays fine and crisp.
 */
export function fanPixels(
  spectrum: readonly string[],
  scale: number,
  seed = 1,
): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const width = Math.round(FAN_LENGTH * scale);
  const height = Math.round(FAN_HEIGHT * scale);
  const data = new Uint8ClampedArray(width * height * 4);
  const table = spectrumTable(spectrum);
  const random = mulberry32(seed);
  for (let x = 0; x < width; x++) {
    const t = (x + 0.5) / width;
    const along = fanAlong(t);
    const colour = Math.round(Math.min(1, Math.max(0, (t - 0.18) / 0.82)) * 255) * 3;
    const halfWidth = (height / 2) * (0.04 + 0.96 * t);
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      const across = fanAcross((y + 0.5 - height / 2) / halfWidth);
      const grain = 0.45 + random() * 1.1;
      data[i] = table[colour];
      data[i + 1] = table[colour + 1];
      data[i + 2] = table[colour + 2];
      data[i + 3] = Math.round(Math.min(1, along * across * grain) * 255);
    }
  }
  return { width, height, data };
}

/** Pixels per CSS pixel for drawn light: matches the screen, capped at 2 to keep it quick on phones. */
export function lightScale(): number {
  return Math.min(2, Math.max(1, window.devicePixelRatio || 1));
}

/** Draws a tool's fan into a canvas (sized in CSS by the stylesheet). */
export function drawFan(canvas: HTMLCanvasElement, spectrum: readonly string[], seed: number): void {
  const { width, height, data } = fanPixels(spectrum, lightScale(), seed);
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.putImageData(new ImageData(data, width, height), 0, 0);
}

export const GRAIN_TILE = 256;

/** Grey film-grain noise for a repeating background tile. */
export function grainPixels(size = GRAIN_TILE, seed = 7): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(size * size * 4);
  const random = mulberry32(seed);
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.round(random() * 255);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  return data;
}

/** Makes the grain tile as a `blob:` address (allowed by the policy's img-src) for a CSS background. */
export function grainTileUrl(): Promise<string | null> {
  const canvas = document.createElement('canvas');
  canvas.width = GRAIN_TILE;
  canvas.height = GRAIN_TILE;
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.putImageData(new ImageData(grainPixels(), GRAIN_TILE, GRAIN_TILE), 0, 0);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null), 'image/png'));
}
