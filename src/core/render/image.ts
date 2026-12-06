/**
 * Working with exported pixels: scaling down for comparisons, comparing two pictures, and encoding.
 * Encoding goes through the browser's canvas, which writes no names, dates, device or location into
 * the file (privacy rule 5).
 */
import type { PixelImage } from './renderer.ts';

/** Scales a picture down by a whole factor, averaging each block of pixels (alpha-weighted colour). */
export function downscale(image: PixelImage, factor: number): PixelImage {
  if (!Number.isInteger(factor) || factor < 1) throw new Error('downscale needs a whole factor of 1 or more');
  const width = Math.floor(image.width / factor);
  const height = Math.floor(image.height / factor);
  const data = new Uint8ClampedArray(width * height * 4);
  const n = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < factor; dy++) {
        let i = ((y * factor + dy) * image.width + x * factor) * 4;
        for (let dx = 0; dx < factor; dx++, i += 4) {
          const alpha = image.data[i + 3];
          r += image.data[i] * alpha;
          g += image.data[i + 1] * alpha;
          b += image.data[i + 2] * alpha;
          a += alpha;
        }
      }
      const o = (y * width + x) * 4;
      if (a > 0) {
        data[o] = r / a;
        data[o + 1] = g / a;
        data[o + 2] = b / a;
      }
      data[o + 3] = a / n;
    }
  }
  return { width, height, data };
}

export interface ImageDifference {
  /** Largest difference of any channel, 0–255. */
  readonly max: number;
  /** Average difference over all channels, 0–255. */
  readonly mean: number;
}

export function compareImages(a: PixelImage, b: PixelImage): ImageDifference {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`Sizes differ: ${a.width}×${a.height} and ${b.width}×${b.height}`);
  let max = 0;
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) {
    const d = Math.abs(a.data[i] - b.data[i]);
    sum += d;
    if (d > max) max = d;
  }
  return { max, mean: sum / a.data.length };
}

/** True when any pixel is not fully opaque (the export panel then offers "Keep transparency"). */
export function hasTransparency(image: PixelImage): boolean {
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] < 255) return true;
  return false;
}

/** Encodes pixels as PNG, JPEG or WebP in the browser. */
export async function encodeImage(image: PixelImage, type: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png', quality?: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the image file');
  context.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('Could not create the image file');
  return blob;
}
