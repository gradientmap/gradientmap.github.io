import { describe, expect, it } from 'vitest';
import { compareImages, downscale, hasTransparency } from './image.ts';
import type { PixelImage } from './renderer.ts';

function image(width: number, height: number, fill: (x: number, y: number) => number[]): PixelImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(fill(x, y), (y * width + x) * 4);
  return { width, height, data };
}

describe('pixel helpers', () => {
  it('scales down by averaging blocks, weighting colour by alpha', () => {
    const stripes = image(4, 2, (x) => (x % 2 ? [200, 0, 0, 255] : [0, 0, 100, 255]));
    const small = downscale(stripes, 2);
    expect([small.width, small.height]).toEqual([2, 1]);
    expect(Array.from(small.data.slice(0, 4))).toEqual([100, 0, 50, 255]);
    const halfClear = downscale(image(2, 2, (x) => (x ? [255, 255, 255, 255] : [0, 0, 0, 0])), 2);
    expect(Array.from(halfClear.data)).toEqual([255, 255, 255, 128]);
  });

  it('compares pictures', () => {
    const a = image(2, 2, () => [10, 20, 30, 255]);
    const b = image(2, 2, (x, y) => (x === 1 && y === 1 ? [14, 20, 30, 255] : [10, 20, 30, 255]));
    expect(compareImages(a, a)).toEqual({ max: 0, mean: 0 });
    expect(compareImages(a, b)).toEqual({ max: 4, mean: 4 / 16 });
    expect(() => compareImages(a, image(1, 1, () => [0, 0, 0, 0]))).toThrow();
  });

  it('notices transparency', () => {
    expect(hasTransparency(image(2, 2, () => [0, 0, 0, 255]))).toBe(false);
    expect(hasTransparency(image(2, 2, (x) => [0, 0, 0, x ? 254 : 255]))).toBe(true);
  });
});
