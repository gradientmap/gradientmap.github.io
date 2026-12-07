import { describe, expect, it } from 'vitest';
import { labDistance, nearestDistance, pickFresh, repeatThreshold, toLab, type Thumb } from './repeats.ts';

/** A flat 4 × 4 thumbnail of one colour. */
const flat = (r: number, g: number, b: number, a = 255): Thumb => ({
  width: 4,
  height: 4,
  data: Array.from({ length: 16 }, () => [r, g, b, a]).flat(),
});

describe('near-repeat avoidance', () => {
  it('measures nothing between a picture and itself, and more for pictures that look more different', () => {
    const red = toLab(flat(220, 40, 60));
    expect(labDistance(red, red)).toBe(0);
    const nearlyRed = labDistance(red, toLab(flat(222, 42, 60)));
    const blue = labDistance(red, toLab(flat(40, 60, 220)));
    expect(nearlyRed).toBeGreaterThan(0);
    expect(nearlyRed).toBeLessThan(0.01);
    expect(blue).toBeGreaterThan(0.2);
  });

  it('treats see-through areas as dark', () => {
    expect(labDistance(toLab(flat(255, 255, 255, 0)), toLab(flat(0, 0, 0)))).toBeLessThan(1e-6);
  });

  it('asks for bigger differences at Wild than at Nudge', () => {
    expect(repeatThreshold(1)).toBeGreaterThan(repeatThreshold(0.05) * 3);
  });

  it('picks the first result far enough from every recent one, else the most different', () => {
    const recent = [toLab(flat(220, 40, 60)), toLab(flat(40, 60, 220))];
    const repeat = toLab(flat(221, 41, 60));
    const fresh = toLab(flat(40, 200, 80));
    expect(pickFresh([repeat, fresh], recent, 0.05)).toBe(1);
    const closeA = toLab(flat(225, 45, 60));
    const closeB = toLab(flat(235, 60, 60));
    expect(pickFresh([closeA, closeB], recent, 0.5)).toBe(1);
    expect(pickFresh([], recent, 0.05)).toBe(-1);
    expect(nearestDistance(fresh, [])).toBe(Infinity);
  });
});
