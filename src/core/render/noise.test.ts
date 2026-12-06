import { describe, expect, it } from 'vitest';
import { hash01, loopNoise, noise3, noise4, pcg3, pcg4 } from './noise.ts';

describe('integer hash noise', () => {
  it('pins the PCG hash (the browser self-test checks the shader gives the same numbers)', () => {
    expect(pcg3(1, 2, 3)).toEqual([4204755366, 1223881804, 1500469937]);
    expect(pcg4(1, 2, 3, 4)).toEqual([908250390, 4044648920, 3775961919, 45698095]);
    expect(hash01(-5, 7, 99)).toBe(0.28691792488098145);
  });

  it('hash values stay in 0–1 and depend on the seed', () => {
    for (let i = -50; i < 50; i++) {
      const v = hash01(i, i * 3, 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(hash01(3, 4, 1)).not.toBe(hash01(3, 4, 2));
  });

  it('noise is the same for the same input and seed', () => {
    expect(noise3(0.3, 1.7, 2.2, 5)).toBe(noise3(0.3, 1.7, 2.2, 5));
    expect(noise3(0.3, 1.7, 2.2, 5)).not.toBe(noise3(0.3, 1.7, 2.2, 6));
  });

  it('noise is zero on whole-number points and stays within about -1 to 1', () => {
    expect(noise3(2, -3, 4, 1)).toBeCloseTo(0, 12);
    let max = 0;
    for (let i = 0; i < 3000; i++) max = Math.max(max, Math.abs(noise4(i * 0.137, i * 0.071, i * 0.043, -i * 0.029, 9)));
    expect(max).toBeLessThan(1.5);
    expect(max).toBeGreaterThan(0.2);
  });

  it('noise is smooth across cell borders, including negative cells', () => {
    for (const x of [-1, 0, 1, 7]) {
      const a = noise3(x - 1e-6, 0.4, 0.6, 3);
      const b = noise3(x + 1e-6, 0.4, 0.6, 3);
      expect(Math.abs(a - b)).toBeLessThan(1e-4);
    }
  });

  it('loop noise ends exactly where it starts and moves smoothly', () => {
    const loop = 6;
    for (const [x, y] of [
      [0.2, 0.9],
      [-3.1, 5.5],
    ]) {
      expect(loopNoise(x, y, loop, loop, 0.7, 4)).toBeCloseTo(loopNoise(x, y, 0, loop, 0.7, 4), 12);
      expect(loopNoise(x, y, 2.5 * loop, loop, 0.7, 4)).toBeCloseTo(loopNoise(x, y, 0.5 * loop, loop, 0.7, 4), 12);
      let largestStep = 0;
      for (let t = 0; t < loop; t += 0.01) {
        largestStep = Math.max(largestStep, Math.abs(loopNoise(x, y, t + 0.01, loop, 0.7, 4) - loopNoise(x, y, t, loop, 0.7, 4)));
      }
      expect(largestStep).toBeLessThan(0.02);
    }
  });
});
