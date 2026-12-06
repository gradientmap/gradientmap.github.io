/**
 * Colours from outside the design, read on this device only (privacy rule 1):
 * - the eyedropper picks a colour anywhere on the screen (Chrome and Edge on computers; hidden elsewhere);
 * - `readImagePixels` reads a picture the user chooses, shrunk to a small size, so its main colours can be
 *   found. The picture is never stored or sent anywhere; only the colours taken from it are kept.
 */
import { hexToOklch, type Oklch } from '../core/color.ts';

interface EyeDropperApi {
  open(): Promise<{ sRGBHex: string }>;
}

declare global {
  interface Window {
    EyeDropper?: new () => EyeDropperApi;
  }
}

export function eyedropperSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.EyeDropper === 'function';
}

/** Opens the eyedropper. Null when the user cancels (Escape) or it is not available. */
export async function pickFromScreen(): Promise<Oklch | null> {
  if (!eyedropperSupported()) return null;
  try {
    const { sRGBHex } = await new window.EyeDropper!().open();
    return hexToOklch(sRGBHex);
  } catch {
    return null;
  }
}

/** Longest side the picture is shrunk to before its colours are counted. Plenty for a palette, and quick. */
export const IMAGE_SAMPLE_SIDE = 160;

/** Reads a chosen picture as RGBA pixels at a small size. Throws a plain-English error if it cannot be read. */
export async function readImagePixels(file: Blob): Promise<Uint8ClampedArray> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This file could not be opened as a picture. Try a JPEG, PNG or WebP.');
  }
  try {
    const scale = Math.min(1, IMAGE_SAMPLE_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This browser could not read the picture.');
    context.drawImage(bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  } finally {
    bitmap.close();
  }
}
