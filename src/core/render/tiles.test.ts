import { describe, expect, it } from 'vitest';
import { planTiles, sizeForRatio, type TilePlanOptions } from './tiles.ts';

function checkPlan(options: TilePlanOptions) {
  const tiles = planTiles(options);
  const covered = new Uint8Array(options.width * options.height);
  const m = Math.ceil(options.margin);
  for (const t of tiles) {
    for (let y = t.y; y < t.y + t.height; y++) for (let x = t.x; x < t.x + t.width; x++) covered[y * options.width + x]++;
    const p = t.padded;
    expect(p.width).toBeLessThanOrEqual(options.maxSide);
    expect(p.height).toBeLessThanOrEqual(options.maxSide);
    // The margin is there on every side that is not the picture's edge, and never past the edge.
    expect(t.x - p.x).toBe(Math.min(m, t.x));
    expect(t.y - p.y).toBe(Math.min(m, t.y));
    expect(p.x + p.width - (t.x + t.width)).toBe(Math.min(m, options.width - t.x - t.width));
    expect(p.y + p.height - (t.y + t.height)).toBe(Math.min(m, options.height - t.y - t.height));
  }
  expect(covered.every((c) => c === 1)).toBe(true);
  return tiles;
}

describe('tiled exports', () => {
  it('draws a small picture in one piece', () => {
    expect(checkPlan({ width: 800, height: 1000, margin: 0, maxSide: 4096, maxPixels: 1 << 20 })).toHaveLength(1);
  });

  it('splits a 4096 picture into full-width strips within the pixel budget', () => {
    const tiles = checkPlan({ width: 3277, height: 4096, margin: 20, maxSide: 4096, maxPixels: 1 << 20 });
    expect(tiles.length).toBeGreaterThan(10);
    expect(tiles.every((t) => t.width === 3277)).toBe(true);
    expect(tiles.every((t) => t.padded.width * t.padded.height <= 1 << 20)).toBe(true);
  });

  it('uses a grid when the picture is wider than the GPU allows or the margin is large', () => {
    const wide = checkPlan({ width: 4096, height: 2304, margin: 30, maxSide: 2048, maxPixels: 1 << 20 });
    expect(wide.some((t) => t.x > 0)).toBe(true);
    checkPlan({ width: 1000, height: 1200, margin: 150, maxSide: 4096, maxPixels: 200000 });
  });

  it('handles odd sizes', () => {
    checkPlan({ width: 1, height: 1, margin: 5, maxSide: 4096, maxPixels: 1 << 20 });
    checkPlan({ width: 997, height: 13, margin: 3, maxSide: 4096, maxPixels: 5000 });
  });

  it('works out pixel sizes from a ratio', () => {
    expect(sizeForRatio({ w: 4, h: 5 }, 1080)).toEqual({ width: 864, height: 1080 });
    expect(sizeForRatio({ w: 16, h: 9 }, 1920)).toEqual({ width: 1920, height: 1080 });
    expect(sizeForRatio({ w: 9, h: 16 }, 4096)).toEqual({ width: 2304, height: 4096 });
    expect(sizeForRatio({ w: 1, h: 1 }, 2048)).toEqual({ width: 2048, height: 2048 });
  });
});
