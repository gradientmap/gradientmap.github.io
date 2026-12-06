import { describe, expect, it } from 'vitest';
import { oklch } from './color.ts';
import { choice, defineSettings, number, toggle } from './settings.ts';
import { demoSettings } from './testing/demo-format.ts';

describe('settings definition', () => {
  it('fills in shared defaults for each setting', () => {
    const amount = demoSettings.get('grainAmount')!;
    expect(amount).toMatchObject({ kind: 'number', lockable: true, animatable: false, shuffle: { min: 0, max: 0.6 } });
    expect(demoSettings.get('grainSize')).toMatchObject({ shuffle: { min: 0.5, max: 4 } });
    expect(demoSettings.get('shape')).toMatchObject({ shuffle: ['linear', 'radial', 'conic'] });
    expect(demoSettings.inSection('grain').map((s) => s.id)).toEqual(['grainAmount', 'grainSize', 'grainColor']);
  });

  it('gives every default', () => {
    expect(demoSettings.defaults()).toEqual({
      shape: 'linear',
      angle: 90,
      background: oklch(0.2, 0.05, 280),
      grainAmount: 0.2,
      grainSize: 1,
      grainColor: false,
    });
    expect(demoSettings.defaults()).not.toBe(demoSettings.defaults());
  });

  it('cleans stored values: clamps, replaces broken values, drops unknown ids', () => {
    const values = demoSettings.normalize({
      shape: 'spiral',
      angle: 500,
      background: { l: 2, c: 0.1, h: 400, alpha: 1 },
      grainAmount: '0.5',
      grainSize: -3,
      grainColor: true,
      removedLongAgo: 7,
    });
    expect(values).toEqual({
      shape: 'linear',
      angle: 360,
      background: { l: 1, c: 0.1, h: 40, alpha: 1 },
      grainAmount: 0.2,
      grainSize: 0.5,
      grainColor: true,
    });
    expect(demoSettings.normalize(null)).toEqual(demoSettings.defaults());
    expect(demoSettings.normalizeValue('grainAmount', Infinity)).toBe(0.2);
  });

  it('applies quality limits only in Simple quality', () => {
    const values = { ...demoSettings.defaults(), grainAmount: 0.9, grainColor: true };
    expect(demoSettings.applyQuality(values, 'full')).toBe(values);
    expect(demoSettings.applyQuality(values, 'simple')).toMatchObject({ grainAmount: 0.5, grainColor: false });
  });

  it('knows which settings to show', () => {
    const values = demoSettings.defaults();
    expect(demoSettings.isVisible('angle', values)).toBe(true);
    expect(demoSettings.isVisible('angle', { ...values, shape: 'radial' })).toBe(false);
    expect(demoSettings.isVisible('grainSize', values)).toBe(true);
  });

  it('spots values that are still at their default', () => {
    expect(demoSettings.isDefault('background', oklch(0.2, 0.05, 280))).toBe(true);
    expect(demoSettings.isDefault('background', oklch(0.2, 0.05, 281))).toBe(false);
    expect(demoSettings.isDefault('grainAmount', 0.2)).toBe(true);
  });

  it('rejects mistakes in a definition', () => {
    const sections = [{ id: 'a', label: 'A' }];
    const make = (settings: Parameters<typeof defineSettings>[0]['settings']) => () => defineSettings({ sections, settings });
    expect(make([number({ id: 'x', label: 'X', section: 'a', default: 0, min: 0, max: 1, step: 0.1 }), toggle({ id: 'x', label: 'X', section: 'a', default: true })])).toThrow(/twice/);
    expect(make([number({ id: 'x', label: 'X', section: 'a', default: 2, min: 0, max: 1, step: 0.1 })])).toThrow(/outside its range/);
    expect(make([number({ id: 'x', label: 'X', section: 'b', default: 0, min: 0, max: 1, step: 0.1 })])).toThrow(/unknown section/);
    expect(make([number({ id: 'x', label: 'X', section: 'a', default: 0, min: 0, max: 1, step: 0.1, shuffle: { min: 0, max: 2 } })])).toThrow(/shuffle range/);
    expect(make([toggle({ id: 'Bad-id', label: 'X', section: 'a', default: true })])).toThrow(/camelCase/);
    expect(make([choice({ id: 'c', label: 'C', section: 'a', default: 'p', options: [{ value: 'p', label: 'P' }], shuffle: ['q' as 'p'] })])).toThrow(/not an option/);
    expect(make([toggle({ id: 't', label: 'T', section: 'a', default: true, when: { id: 'missing', is: [true] } })])).toThrow(/unknown setting/);
  });
});
