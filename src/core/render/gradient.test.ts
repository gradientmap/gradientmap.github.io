import { describe, expect, it } from 'vitest';
import { hexToOklch, oklch, oklchToHex } from '../color.ts';
import { gradientLut, mixOklch, sampleGradient } from './gradient.ts';

const hex = (h: string) => hexToOklch(h)!;

describe('gradient map', () => {
  const stops = [
    { position: 0, color: hex('#5b2a86') },
    { position: 0.5, color: hex('#f25c54') },
    { position: 1, color: hex('#ffc93c') },
  ];

  it('hits each stop colour exactly', () => {
    expect(oklchToHex(sampleGradient(stops, 0))).toBe('#5b2a86');
    expect(oklchToHex(sampleGradient(stops, 0.5))).toBe('#f25c54');
    expect(oklchToHex(sampleGradient(stops, 1))).toBe('#ffc93c');
  });

  it('holds the end colours outside the stops and accepts stops in any order', () => {
    const inner = [stops[2], { ...stops[0], position: 0.2 }];
    expect(oklchToHex(sampleGradient(inner, 0))).toBe('#5b2a86');
    expect(oklchToHex(sampleGradient(inner, 1))).toBe('#ffc93c');
  });

  it('blends hue the short way round, and ignores the hue of greys', () => {
    expect(mixOklch(oklch(0.5, 0.1, 350), oklch(0.5, 0.1, 10), 0.5).h).toBeCloseTo(0, 9);
    expect(mixOklch(oklch(0.5, 0, 200), oklch(0.5, 0.1, 30), 0.5).h).toBeCloseTo(30, 9);
  });

  it('builds a lookup table of linear premultiplied colour', () => {
    const lut = gradientLut(
      [
        { position: 0, color: oklch(1, 0, 0, 0.5) },
        { position: 1, color: oklch(0, 0, 0, 1) },
      ],
      16,
    );
    expect(lut.width).toBe(16);
    expect(lut.data.length).toBe(64);
    expect(lut.data[0]).toBeCloseTo(0.5, 4); // white at half alpha is 0.5 premultiplied
    expect(lut.data[3]).toBeCloseTo(0.5, 6);
    expect(lut.data[60]).toBeCloseTo(0, 6);
    expect(lut.data[63]).toBeCloseTo(1, 6);
  });

  it('pulls colours a screen cannot show back into range', () => {
    const lut = gradientLut([{ position: 0, color: oklch(0.7, 0.4, 140) }], 4);
    for (const v of lut.data) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
