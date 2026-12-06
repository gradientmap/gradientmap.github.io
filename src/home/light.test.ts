import { describe, expect, it } from 'vitest';
import { fanAcross, fanAlong, fanAngle, fanPixels, FAN_HEIGHT, FAN_LENGTH, grainPixels, nearestAngle, spectrumTable } from './light.ts';

describe('homepage light', () => {
  it('points the fan away from the cursor', () => {
    expect(fanAngle(-10, 0)).toBeCloseTo(0); // cursor left of centre → light goes right
    expect(fanAngle(0, -10)).toBeCloseTo(90); // cursor above → light goes down (CSS angles turn clockwise)
    expect(Math.abs(fanAngle(10, 0))).toBeCloseTo(180);
    expect(fanAngle(0, 10)).toBeCloseTo(-90);
  });

  it('never turns the long way round', () => {
    expect(nearestAngle(170, -170)).toBe(190);
    expect(nearestAngle(-170, 170)).toBe(-190);
    expect(nearestAngle(725, 10)).toBe(730);
    expect(nearestAngle(18, 40)).toBe(40);
  });

  it('hides the fan behind the card and fades it out at the far end', () => {
    expect(fanAlong(0)).toBe(0);
    expect(fanAlong(0.15)).toBe(0);
    expect(fanAlong(0.5)).toBe(1);
    expect(fanAlong(1)).toBe(0);
    expect(fanAcross(0)).toBe(1);
    expect(fanAcross(1)).toBe(0);
    expect(fanAcross(-1.2)).toBe(0);
  });

  it('blends a spectrum from its first colour to its last', () => {
    const table = spectrumTable(['#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C']);
    expect([...table.slice(0, 3)]).toEqual([0x5b, 0x2a, 0x86]);
    expect([...table.slice(255 * 3, 256 * 3)]).toEqual([0xff, 0xc9, 0x3c]);
  });

  it('draws the same fan for the same seed, with grain, at the requested scale', () => {
    const a = fanPixels(['#2B2A8C', '#FFD3E2'], 1, 3);
    const b = fanPixels(['#2B2A8C', '#FFD3E2'], 1, 3);
    expect(a.width).toBe(FAN_LENGTH);
    expect(a.height).toBe(FAN_HEIGHT);
    expect(a.data).toEqual(b.data);
    expect(fanPixels(['#2B2A8C', '#FFD3E2'], 2, 3).width).toBe(FAN_LENGTH * 2);
    // Grain: neighbouring pixels in the bright part of the fan differ in strength.
    const row = Math.floor(FAN_HEIGHT / 2) * FAN_LENGTH;
    const alphas = new Set(Array.from({ length: 20 }, (_, i) => a.data[(row + 300 + i) * 4 + 3]));
    expect(alphas.size).toBeGreaterThan(3);
  });

  it('makes opaque grey grain', () => {
    const tile = grainPixels(8, 1);
    for (let i = 0; i < tile.length; i += 4) {
      expect(tile[i]).toBe(tile[i + 1]);
      expect(tile[i + 3]).toBe(255);
    }
  });
});
