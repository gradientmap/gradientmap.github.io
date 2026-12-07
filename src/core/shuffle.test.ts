import { describe, expect, it } from 'vitest';
import { hexToOklch, inGamut, type Oklch } from './color.ts';
import { mulberry32 } from './render/random.ts';
import { choice, color, defineSettings, number, toggle } from './settings.ts';
import { canShuffle, defaultScopes, intensityName, scopeSettingIds, sectionScope, shuffleDesign, shuffleValues, snapToStep, type DataShuffle } from './shuffle.ts';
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

describe('shuffleDesign (scopes and locks)', () => {
  const sectioned = defineSettings({
    sections: [
      { id: 'type', label: 'Type' },
      { id: 'shape', label: 'Shape' },
      { id: 'look', label: 'Look' },
    ],
    settings: [
      choice({
        id: 'kind',
        label: 'Kind',
        section: 'type',
        default: 'a',
        options: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
        shuffleAlone: true,
      }),
      number({ id: 'size', label: 'Size', section: 'shape', default: 0.5, min: 0, max: 1, step: 0.01 }),
      number({ id: 'angle', label: 'Angle', section: 'shape', default: 90, min: 0, max: 360, step: 1 }),
      number({ id: 'glow', label: 'Glow', section: 'look', default: 0.2, min: 0, max: 1, step: 0.01 }),
      color({ id: 'tint', label: 'Tint', section: 'look', default: hexToOklch('#c8325e')! }),
    ],
  });
  const design = { tool: 'demo', version: 1, seed: 99, ratio: { w: 1, h: 1 }, settings: sectioned.defaults(), data: { items: [1, 2, 3] } };
  const everything = defaultScopes(sectioned)[0];
  const shape = sectionScope(sectioned, 'shape');
  const mix = { id: 'mix', label: 'Mix', sections: ['shape', 'look'] };
  const seen: string[] = [];
  /** Adds 1 to every unlocked item for "all" or "shape", and notes the scopes it was called with. */
  const data: DataShuffle<{ items: number[] }> = (d, o) => {
    seen.push(o.scope);
    if (o.scope !== 'all' && o.scope !== 'shape') return d;
    return { items: d.items.map((v, i) => (o.locks.includes(`item:${i}`) ? v : v + 1)) };
  };

  it('lists scopes and the settings each one covers; Everything leaves out shuffle-alone settings', () => {
    expect(defaultScopes(sectioned).map((s) => s.id)).toEqual(['all', 'type', 'shape', 'look']);
    expect(scopeSettingIds(sectioned, everything)).toEqual(['size', 'angle', 'glow', 'tint']);
    expect(scopeSettingIds(sectioned, { id: 'x', label: 'X', sections: ['type', 'look'] })).toEqual(['kind', 'glow', 'tint']);
  });

  it('never changes locked settings or locked items, in any scope and at any intensity', () => {
    const locks = [settingLock('size'), settingLock('tint'), 'item:1'];
    for (const scope of [...defaultScopes(sectioned), mix]) {
      for (const amount of [0.05, 0.5, 1]) {
        many((seed) => {
          const out = shuffleDesign(sectioned, design, { scope, locks, random: mulberry32(seed), amount, data });
          expect(out.settings.size).toBe(design.settings.size);
          expect(out.settings.tint).toEqual(design.settings.tint);
          expect(out.data.items[1]).toBe(2);
        });
      }
    }
  });

  it('keeps to its scope: a section shuffle leaves other sections, the type and the seed alone', () => {
    const out = shuffleDesign(sectioned, design, { scope: shape, locks: [], random: mulberry32(3), amount: 1, data });
    expect(out.seed).toBe(design.seed);
    expect(out.settings.kind).toBe('a');
    expect(out.settings.glow).toBe(design.settings.glow);
    expect(out.settings.size).not.toBe(design.settings.size);
    expect(out.data.items).toEqual([2, 3, 4]);
  });

  it('Everything picks a new seed and keeps the type; the data hook sees each section of a scope', () => {
    seen.length = 0;
    const out = shuffleDesign(sectioned, design, { scope: everything, locks: [], random: mulberry32(4), amount: 1, data });
    expect(out.seed).not.toBe(design.seed);
    expect(out.settings.kind).toBe('a');
    shuffleDesign(sectioned, design, { scope: mix, locks: [], random: mulberry32(4), amount: 1, data });
    expect(seen).toEqual(['all', 'shape', 'look']);
  });

  it('gives the same design for the same random numbers', () => {
    const a = shuffleDesign(sectioned, design, { scope: everything, locks: [], random: mulberry32(8), amount: 0.6, data });
    const b = shuffleDesign(sectioned, design, { scope: everything, locks: [], random: mulberry32(8), amount: 0.6, data });
    expect(a).toEqual(b);
  });

  it('names intensities', () => {
    expect([0.05, 0.5, 1].map(intensityName)).toEqual(['Nudge', 'Medium', 'Wild']);
  });
});
