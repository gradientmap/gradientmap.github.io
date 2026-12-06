/**
 * The homepage light. The cursor is a white light on a glass card; on the far side, the tool's spectrum
 * shows on the card's thin edge with a faint shine just inside it, like light leaving a prism.
 * The film grain for the background is drawn here once (no outside files, so the Content Security
 * Policy is untouched).
 */
import { mulberry32 } from '../core/render/random.ts';

/** Where the light sits before the cursor has been over a card, for keyboard focus, and with reduced motion (fractions of the card). */
export const DEFAULT_POINT: { readonly x: number; readonly y: number } = { x: 0.15, y: 0.2 };

/** How far round the card's edge the spectrum reaches, in degrees. */
export const SPECTRUM_ARC = 150;

/** Direction (degrees, clockwise from pointing right, as CSS rotate) that points away from the light. */
export function awayAngle(dx: number, dy: number): number {
  return (Math.atan2(-dy, -dx) * 180) / Math.PI;
}

/** Returns `next` plus or minus whole turns so it is as close as possible to `previous`, so the colour never swings the long way round. */
export function nearestAngle(previous: number, next: number): number {
  return next + 360 * Math.round((previous - next) / 360);
}

/** Direction away from a light at (x, y), given as fractions of a card that is `width` by `height`. */
export function angleFromPoint(x: number, y: number, width: number, height: number): number {
  return awayAngle((x - 0.5) * width, (y - 0.5) * height);
}

/**
 * Colour stops for a CSS conic-gradient: the spectrum spread over SPECTRUM_ARC degrees,
 * fading in and out at both ends (to the same colour, see-through, so it never turns grey).
 */
export function spectrumArc(spectrum: readonly string[]): string {
  if (spectrum.length === 0) return 'transparent 0deg, transparent 360deg';
  const fade = SPECTRUM_ARC * 0.14;
  const span = SPECTRUM_ARC - 2 * fade;
  const step = spectrum.length > 1 ? span / (spectrum.length - 1) : 0;
  const stops = [
    `${spectrum[0]}00 0deg`,
    ...spectrum.map((colour, i) => `${colour} ${round(fade + step * i)}deg`),
    `${spectrum[spectrum.length - 1]}00 ${SPECTRUM_ARC}deg`,
    `transparent ${SPECTRUM_ARC}deg`,
  ];
  return stops.join(', ');
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Pixels per CSS pixel for drawn textures: matches the screen, capped at 2 to keep it quick on phones. */
export function lightScale(): number {
  return Math.min(2, Math.max(1, window.devicePixelRatio || 1));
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
