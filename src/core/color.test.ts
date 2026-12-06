import { describe, expect, it } from 'vitest';
import { hexToOklch, inGamut, isOklch, normalizeOklch, oklch, oklchToHex, toGamut } from './color.ts';

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

describe('colour', () => {
  it('matches known OKLCH values', () => {
    const white = hexToOklch('#ffffff')!;
    expect(white.l).toBeCloseTo(1, 6);
    expect(white.c).toBeCloseTo(0, 6);
    const red = hexToOklch('#ff0000')!;
    expect(red.l).toBeCloseTo(0.628, 3);
    expect(red.c).toBeCloseTo(0.2577, 3);
    expect(red.h).toBeCloseTo(29.23, 1);
    const black = hexToOklch('#000000')!;
    expect(black).toEqual({ l: 0, c: 0, h: 0, alpha: 1 });
  });

  it('round-trips every hex colour exactly (sampled across the whole cube)', () => {
    const values = [...Array.from({ length: 52 }, (_, i) => i * 5), 254, 255, 1, 2, 3, 127, 128];
    for (const r of values) {
      for (const g of values) {
        for (const b of values) {
          const hex = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
          expect(oklchToHex(hexToOklch(hex)!)).toBe(hex);
        }
      }
    }
  });

  it('round-trips every grey and every alpha value', () => {
    for (let v = 0; v < 256; v++) {
      const grey = `#${hex2(v).repeat(3)}`;
      expect(oklchToHex(hexToOklch(grey)!)).toBe(grey);
      const alpha = `#3a7bd5${hex2(v)}`;
      expect(oklchToHex(hexToOklch(alpha)!)).toBe(v === 255 ? '#3a7bd5' : alpha);
    }
  });

  it('reads short and upper-case hex and rejects anything else', () => {
    expect(oklchToHex(hexToOklch('F80')!)).toBe('#ff8800');
    expect(oklchToHex(hexToOklch('#F808')!)).toBe('#ff880088');
    expect(oklchToHex(hexToOklch(' #ABCDEF ')!)).toBe('#abcdef');
    for (const bad of ['', '#', '#12', '#12345', '#ggg', 'red', '#1234567']) expect(hexToOklch(bad)).toBeNull();
  });

  it('pulls out-of-range colours back to a colour the screen can show', () => {
    const vivid = oklch(0.7, 0.4, 150);
    expect(inGamut(vivid)).toBe(false);
    const mapped = toGamut(vivid);
    expect(inGamut(mapped)).toBe(true);
    expect(mapped.l).toBe(0.7);
    expect(mapped.h).toBe(150);
    expect(mapped.c).toBeGreaterThan(0.1);
    expect(mapped.c).toBeLessThan(0.4);
    expect(oklchToHex(vivid)).toMatch(/^#[0-9a-f]{6}$/);
    const ok = oklch(0.5, 0.05, 30);
    expect(toGamut(ok)).toBe(ok);
  });

  it('checks and cleans stored colours', () => {
    expect(isOklch(oklch(0.5, 0.1, 20))).toBe(true);
    expect(isOklch({ l: 0.5, c: 0.1, h: 20 })).toBe(false);
    expect(isOklch({ l: NaN, c: 0, h: 0, alpha: 1 })).toBe(false);
    expect(normalizeOklch(oklch(1.2, -0.1, -30, 2))).toEqual({ l: 1, c: 0, h: 330, alpha: 1 });
  });
});
