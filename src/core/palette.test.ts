import { describe, expect, it } from 'vitest';
import { hexToOklch, inGamut, oklchToHex, type Oklch } from './color.ts';
import { fitHue, generatePalette, harmonyHues, lerpOklch, paletteFromPixels, reorderPalette, shiftHues, type Harmony } from './palette.ts';
import { mulberry32 } from './render/random.ts';

const hex = (h: string) => hexToOklch(h)!;
const PALETTE = ['#5b2a86', '#c2187a', '#f25c54', '#f7931e', '#ffc93c'].map(hex);
const NONE = PALETTE.map(() => false);
const hueGap = (a: number, b: number) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);

describe('palette generator', () => {
  it('keeps locked colours exactly and the number of colours', () => {
    const locked = [false, true, false, false, true];
    for (const harmony of ['similar', 'opposite', 'triadic', 'random'] as Harmony[]) {
      const out = generatePalette({ colors: PALETTE, locked, harmony, random: mulberry32(3) });
      expect(out).toHaveLength(PALETTE.length);
      expect(out[1]).toBe(PALETTE[1]);
      expect(out[4]).toBe(PALETTE[4]);
      out.forEach((c) => expect(inGamut(c, 1e-4)).toBe(true));
    }
  });

  it('gives the same palette for the same seed, and another for another seed', () => {
    const a = generatePalette({ colors: PALETTE, locked: NONE, harmony: 'similar', random: mulberry32(9) });
    expect(generatePalette({ colors: PALETTE, locked: NONE, harmony: 'similar', random: mulberry32(9) })).toEqual(a);
    expect(generatePalette({ colors: PALETTE, locked: NONE, harmony: 'similar', random: mulberry32(10) })).not.toEqual(a);
  });

  it('builds the harmony around the locked colour', () => {
    const locked = [true, false, false, false, false];
    const similar = generatePalette({ colors: PALETTE, locked, harmony: 'similar', mood: { temperature: 'any', tone: 'any', saturation: 'vivid' }, random: mulberry32(1) });
    similar.slice(1).forEach((c) => expect(hueGap(c.h, PALETTE[0].h)).toBeLessThan(50));
    const opposite = harmonyHues(40, 'opposite', 4, mulberry32(2));
    expect(hueGap(opposite[1], 220)).toBeLessThanOrEqual(16);
    const triadic = harmonyHues(40, 'triadic', 3, mulberry32(2));
    expect(hueGap(triadic[1], 160)).toBeLessThanOrEqual(10);
    expect(hueGap(triadic[2], 280)).toBeLessThanOrEqual(10);
  });

  it('follows the mood: warm or cool hues, dark or light, muted or vivid', () => {
    for (let seed = 1; seed < 20; seed++) {
      const warmDark = generatePalette({ colors: PALETTE, locked: NONE, harmony: 'random', mood: { temperature: 'warm', tone: 'dark', saturation: 'any' }, random: mulberry32(seed) });
      warmDark.forEach((c) => {
        expect(c.h >= 330 || c.h <= 100).toBe(true);
        expect(c.l).toBeLessThanOrEqual(0.56);
      });
      const coolLightMuted = generatePalette({ colors: PALETTE, locked: NONE, harmony: 'random', mood: { temperature: 'cool', tone: 'light', saturation: 'muted' }, random: mulberry32(seed) });
      coolLightMuted.forEach((c) => {
        expect(c.h).toBeGreaterThanOrEqual(150);
        expect(c.h).toBeLessThanOrEqual(295);
        expect(c.l).toBeGreaterThanOrEqual(0.69);
        expect(c.c).toBeLessThanOrEqual(0.076);
      });
    }
  });

  it('spreads lightness so the colours can be told apart', () => {
    const out = generatePalette({ colors: PALETTE, locked: NONE, harmony: 'similar', random: mulberry32(4) });
    const ls = out.map((c) => c.l).sort((a, b) => a - b);
    expect(ls.at(-1)! - ls[0]).toBeGreaterThan(0.35);
  });

  it('fits hues into a band without losing their order', () => {
    expect(fitHue(370, 'any')).toBe(10);
    const warm = [0, 90, 180, 270].map((h) => fitHue(h, 'warm'));
    warm.forEach((h) => expect(h >= 330 || h <= 100).toBe(true));
  });

  it('reorders free colours only, and always changes the order', () => {
    const locked = [true, false, false, false, false];
    for (let seed = 1; seed < 10; seed++) {
      const out = reorderPalette(PALETTE, locked, mulberry32(seed));
      expect(out[0]).toBe(PALETTE[0]);
      expect(out).not.toEqual(PALETTE);
      expect([...out].sort((a, b) => a.h - b.h)).toEqual([...PALETTE].sort((a, b) => a.h - b.h));
    }
  });

  it('shifts hues of free colours and leaves locked ones alone', () => {
    const out = shiftHues(PALETTE, [false, true, false, false, false], 30);
    expect(out[1]).toBe(PALETTE[1]);
    expect(hueGap(out[0].h, PALETTE[0].h + 30)).toBeLessThan(1e-6);
    out.forEach((c) => expect(inGamut(c, 1e-4)).toBe(true));
  });

  it('blends two colours the short way round the hue circle', () => {
    const red: Oklch = { l: 0.6, c: 0.2, h: 350, alpha: 1 };
    const orange: Oklch = { l: 0.7, c: 0.15, h: 30, alpha: 1 };
    const mid = lerpOklch(red, orange, 0.5);
    expect(hueGap(mid.h, 10)).toBeLessThan(1);
    expect(lerpOklch(red, orange, 0)).toEqual(lerpOklch(red, red, 1));
  });
});

describe('colours from a picture', () => {
  const pixels = (colours: [string, number][]) => {
    const out: number[] = [];
    for (const [h, n] of colours) {
      const v = parseInt(h.slice(1), 16);
      for (let i = 0; i < n; i++) out.push((v >> 16) & 255, (v >> 8) & 255, v & 255, 255);
    }
    return Uint8ClampedArray.from(out);
  };

  it('finds the main colours, dark to light, the same way every time', () => {
    // Three clear groups of colours, each with a little variation.
    const image = pixels([
      ['#1a1040', 40], ['#1c1244', 30], ['#e0457b', 50], ['#e2477e', 20], ['#ffd27a', 60], ['#fdd078', 25],
    ]);
    const a = paletteFromPixels(image, 3, mulberry32(1));
    expect(a.map(oklchToHex)).toEqual(paletteFromPixels(image, 3, mulberry32(1)).map(oklchToHex));
    expect(a).toHaveLength(3);
    expect(a[0].l).toBeLessThan(a[1].l);
    expect(a[1].l).toBeLessThan(a[2].l);
    expect(oklchToHex(a[0]).slice(0, 3)).toBe('#1b');
    expect(oklchToHex(a[2]).slice(0, 3)).toBe('#fe');
  });

  it('ignores see-through pixels and never returns more colours than the picture has', () => {
    const image = Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 255, 0, 255, 0, 0, 255]);
    const out = paletteFromPixels(image, 5, mulberry32(1));
    expect(out).toHaveLength(1);
    expect(oklchToHex(out[0])).toBe('#ff0000');
    expect(paletteFromPixels(new Uint8ClampedArray(8), 3, mulberry32(1))).toEqual([]);
  });
});
