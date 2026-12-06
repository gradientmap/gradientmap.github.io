import { describe, expect, it } from 'vitest';
import { choice, defineSettings, number, toggle } from '../../core/settings.ts';
import { nextTheme, parseTheme } from '../theme.ts';
import { cardParents, choiceAsButtons, formatNumber, parseNumber, shortLabel, stepDecimals } from './format.ts';

describe('number formatting', () => {
  it('shows the step precision and the unit', () => {
    expect(stepDecimals(0.05)).toBe(2);
    expect(stepDecimals(1)).toBe(0);
    expect(formatNumber(0.8, { step: 0.05 })).toBe('0.80');
    expect(formatNumber(90, { step: 1, unit: '°' })).toBe('90°');
    expect(formatNumber(12, { step: 1, unit: 'px' })).toBe('12 px');
  });

  it('reads typed numbers with units, commas and stray text', () => {
    expect(parseNumber('45°')).toBe(45);
    expect(parseNumber(' 0,35 ')).toBe(0.35);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('-12 px')).toBe(-12);
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
});

describe('labels and layout choices', () => {
  it('shortens labels inside a card of the same name', () => {
    expect(shortLabel('Grain amount', 'Grain')).toBe('Amount');
    expect(shortLabel('Colour grain', 'Grain')).toBe('Colour grain');
    expect(shortLabel('Grain', 'Grain')).toBe('Grain');
    expect(shortLabel('Warp')).toBe('Warp');
  });

  it('shows short option lists as buttons and long ones as a dropdown', () => {
    const opts = (labels: string[]) => ({ options: labels.map((l) => ({ value: l.toLowerCase(), label: l })) });
    expect(choiceAsButtons(opts(['Flow', 'Linear']))).toBe(true);
    expect(choiceAsButtons(opts(['A', 'B', 'C', 'D', 'E']))).toBe(false);
    expect(choiceAsButtons(opts(['Very long option', 'Another long one']))).toBe(false);
  });

  it('turns toggles with dependent settings into cards', () => {
    const def = defineSettings({
      sections: [{ id: 'fx', label: 'Effects' }],
      settings: [
        toggle({ id: 'grain', label: 'Grain', section: 'fx', default: true }),
        number({ id: 'grainAmount', label: 'Grain amount', section: 'fx', default: 0.1, min: 0, max: 1, step: 0.01, when: { id: 'grain', is: [true] } }),
        toggle({ id: 'halftone', label: 'Halftone', section: 'fx', default: false }),
        choice({ id: 'mode', label: 'Mode', section: 'fx', default: 'a', options: [{ value: 'a', label: 'A' }] }),
        number({ id: 'modeSize', label: 'Size', section: 'fx', default: 1, min: 0, max: 2, step: 1, when: { id: 'mode', is: ['a'] } }),
      ],
    });
    expect([...cardParents(def.list)]).toEqual(['grain']);
  });
});

describe('theme choice', () => {
  it('cycles Auto, Light, Dark and treats anything else as Auto', () => {
    expect(nextTheme('auto')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('auto');
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme(null)).toBe('auto');
    expect(parseTheme('purple')).toBe('auto');
  });
});
