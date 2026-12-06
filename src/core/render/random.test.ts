import { describe, expect, it } from 'vitest';
import { createRandom, deriveSeed, hashString, mulberry32 } from './random.ts';

describe('seeded random', () => {
  it('gives the known mulberry32 sequence (changing it would change every saved design)', () => {
    const next = mulberry32(42);
    expect([next(), next(), next()]).toEqual([0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);
  });

  it('pins seed derivation and string hashing', () => {
    expect(hashString('blobs')).toBe(3674891675);
    expect(deriveSeed(12345, 'blobs')).toBe(1599339166);
    expect(createRandom(7).seed()).toBe(50271532);
  });

  it('repeats exactly for the same seed and differs for another', () => {
    const run = (seed: number) => {
      const r = createRandom(seed);
      return Array.from({ length: 50 }, () => r.next());
    };
    expect(run(1)).toEqual(run(1));
    expect(run(1)).not.toEqual(run(2));
  });

  it('stays in range', () => {
    const r = createRandom(3);
    for (let i = 0; i < 2000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(2, 5);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it('spreads values evenly', () => {
    const r = createRandom(11);
    const buckets: number[] = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) buckets[Math.floor(r.next() * 10)]++;
    for (const b of buckets) expect(b).toBeGreaterThan(1800);
  });

  it('keeps purposes independent', () => {
    expect(deriveSeed(5, 'blobs')).not.toBe(deriveSeed(5, 'shuffle'));
    expect(deriveSeed(5, 'blobs')).not.toBe(deriveSeed(6, 'blobs'));
  });

  it('pick refuses an empty list', () => {
    expect(() => createRandom(1).pick([])).toThrow();
    expect(createRandom(1).pick(['a'])).toBe('a');
  });
});
