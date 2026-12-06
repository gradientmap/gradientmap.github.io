import { describe, expect, it } from 'vitest';
import { angleFromPoint, awayAngle, grainPixels, nearestAngle, spectrumArc, SPECTRUM_ARC } from './light.ts';

describe('homepage light', () => {
  it('points the colour away from the cursor', () => {
    expect(awayAngle(-10, 0)).toBeCloseTo(0); // cursor left of centre → colour on the right edge
    expect(awayAngle(0, -10)).toBeCloseTo(90); // cursor above → colour at the bottom (CSS angles turn clockwise)
    expect(Math.abs(awayAngle(10, 0))).toBeCloseTo(180);
    expect(awayAngle(0, 10)).toBeCloseTo(-90);
  });

  it('measures the cursor in card pixels, so a wide card aims correctly', () => {
    // Top-left corner of a 340 × 220 card: the colour goes to the bottom-right corner.
    expect(angleFromPoint(0, 0, 340, 220)).toBeCloseTo((Math.atan2(110, 170) * 180) / Math.PI);
  });

  it('never turns the long way round', () => {
    expect(nearestAngle(170, -170)).toBe(190);
    expect(nearestAngle(-170, 170)).toBe(-190);
    expect(nearestAngle(725, 10)).toBe(730);
    expect(nearestAngle(18, 40)).toBe(40);
  });

  it('spreads the spectrum over the arc, fading in and out without turning grey', () => {
    const stops = spectrumArc(['#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C']).split(', ');
    expect(stops[0]).toBe('#5B2A8600 0deg');
    expect(stops[1]).toMatch(/^#5B2A86 /);
    expect(stops[5]).toMatch(/^#FFC93C /);
    expect(stops[6]).toBe(`#FFC93C00 ${SPECTRUM_ARC}deg`);
    expect(stops[7]).toBe(`transparent ${SPECTRUM_ARC}deg`);
    expect(spectrumArc([])).toContain('transparent');
  });

  it('makes opaque grey grain', () => {
    const tile = grainPixels(8, 1);
    for (let i = 0; i < tile.length; i += 4) {
      expect(tile[i]).toBe(tile[i + 1]);
      expect(tile[i + 3]).toBe(255);
    }
  });
});
