import { describe, expect, it } from 'vitest';
import { hexToOklch, inGamut, type Oklch } from './color.ts';
import { mulberry32 } from './render/random.ts';
import { choice, color, defineSettings, number, toggle } from './settings.ts';
import { canShuffle, shuffleValues, snapToStep } from './shuffle.ts';
import { settingLock } from './store.ts';

const settings = defineSettings({
  sections: [
    { id: 'shape', label: 'Shape' },
    { id: 'look', label: 'Look' },
  ],
  settings: [
    number({ id: 'size', label: 'Size', section: 'shape', default: 0.5, min: 0, max: 1, step: 0.01, shuffle: { min: 0.2, max: 0.6 } }),
    number({ id: 'angle', label: 'Angle', section: 'shape', default: 90, min: 0, max: 360, step: 15 }),
    number({ id: 'fixed', label: 'Fixed', section: 'shape', default: 3, min: 0, max: 10, step: 1, shuffle: false }),
    choice({
      id: 'mode',
      label: 'Mode',
      section: 'look',
      default: 'a',
      options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
        { value: 'c', label: 'C' },
      ],
    }),
    toggle({ id: 'grain', label: 'Grain', section: 'look', default: false }),
    color({ id: 'tint', label: 'Tint', section: 'look', default: hexToOklch('#c8325e')! }),
  ],
});

const many = (fn: (seed: number) => void) => {
  for (let seed = 1; seed <= 200; seed++) fn(seed);
};

describe('shuffleValues', () => {
  it('never changes locked settings', () => {
    const locks = ['size', 'mode', 'grain', 'tint'].map(settingLock);
    const start = settings.defaults();
    many((seed) => {
      const out = shuffleValues(settings, start, { locks, random: mulberry32(seed) });
      expect(out.size).toBe(start.size);
      expect(out.mode).toBe(start.mode);
      expect(out.grain).toBe(start.grain);
      expect(out.tint).toEqual(start.tint);
    });
  });

  it('keeps numbers inside the shuffle range and on the step grid', () => {
    many((seed) => {
      const out = shuffleValues(settings, settings.defaults(), { locks: [], random: mulberry32(seed) });
      expect(out.size).toBeGreaterThanOrEqual(0.2);
      expect(out.size).toBeLessThanOrEqual(0.6);
      expect(out.angle % 15).toBe(0);
      expect(out.fixed).toBe(3);
    });
  });

  it('changes only the settings asked for', () => {
    const start = settings.defaults();
    many((seed) => {
      const out = shuffleValues(settings, start, { ids: settings.inSection('shape').map((s) => s.id), locks: [], random: mulberry32(seed) });
      expect(out.mode).toBe(start.mode);
      expect(out.grain).toBe(start.grain);
      expect(out.tint).toEqual(start.tint);
    });
  });

  it('gives the same result for the same random sequence', () => {
    const a = shuffleValues(settings, settings.defaults(), { locks: [], random: mulberry32(42) });
    const b = shuffleValues(settings, settings.defaults(), { locks: [], random: mulberry32(42) });
    expect(a).toEqual(b);
  });

  it('nudges stay close to the current value', () => {
    many((seed) => {
      const out = shuffleValues(settings, settings.defaults(), { locks: [], random: mulberry32(seed), amount: 0.1 });
      expect(Math.abs(out.size - 0.5)).toBeLessThanOrEqual(0.031);
    });
  });

  it('does nothing at amount 0', () => {
    const start = settings.defaults();
    expect(shuffleValues(settings, start, { locks: [], random: mulberry32(7), amount: 0 })).toEqual(start);
  });

  it('picks new choices and colours a screen can show', () => {
    const seen = new Set<string>();
    many((seed) => {
      const out = shuffleValues(settings, settings.defaults(), { locks: [], random: mulberry32(seed) });
      seen.add(out.mode);
      expect(out.mode).not.toBe('a');
      expect(inGamut(out.tint as Oklch, 1e-4)).toBe(true);
    });
    expect(seen).toEqual(new Set(['b', 'c']));
  });
});

describe('canShuffle', () => {
  it('is false when everything is locked or not shuffleable', () => {
    expect(canShuffle(settings, ['fixed'], [])).toBe(false);
    expect(canShuffle(settings, ['size', 'fixed'], [settingLock('size')])).toBe(false);
    expect(canShuffle(settings, ['size', 'fixed'], [])).toBe(true);
  });
});

describe('snapToStep', () => {
  it('snaps from the minimum and avoids floating-point noise', () => {
    expect(snapToStep(0.123456, 0, 1, 0.01)).toBe(0.12);
    expect(snapToStep(7, 1, 10, 2)).toBe(7);
    expect(snapToStep(12, 0, 10, 1)).toBe(10);
  });
});
