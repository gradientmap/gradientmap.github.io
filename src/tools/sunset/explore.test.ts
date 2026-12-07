/**
 * Sunset's exploring tools (step 1.5): shuffle with colour modes and scopes respecting every lock, the
 * library's presets, and links that keep opening older designs.
 */
import { describe, expect, it } from 'vitest';
import { createLibrary } from '../../core/library.ts';
import { designToHash, hashToDesign } from '../../core/link.ts';
import { ANY_MOOD } from '../../core/palette.ts';
import { mulberry32 } from '../../core/render/random.ts';
import { shuffleDesign, type ColourShuffle } from '../../core/shuffle.ts';
import { memoryStorage } from '../../core/storage.ts';
import { settingLock } from '../../core/store.ts';
import type { Design } from '../../core/design.ts';
import { colourLock, defaultData, pointLock, sunsetFormat, sunsetSettings } from './design.ts';
import { liveLocks } from './edit.ts';
import { SUNSET_PRESETS } from './presets.ts';
import { shuffleSunsetData } from './shuffle.ts';

const RATIO = { w: 4, h: 5 };
const data = defaultData();
const modes: ColourShuffle[] = [
  { mode: 'new', harmony: 'any', mood: ANY_MOOD },
  { mode: 'new', harmony: 'triadic', mood: { temperature: 'cool', tone: 'dark', saturation: 'vivid' } },
  { mode: 'reorder', harmony: 'any', mood: ANY_MOOD },
  { mode: 'shift', harmony: 'any', mood: ANY_MOOD },
];
const key = (c: { l: number; c: number; h: number }) => `${c.l.toFixed(6)}/${c.c.toFixed(6)}/${c.h.toFixed(3)}`;

/** Sunset's scopes, as the app declares them. */
const SCOPES = [
  { id: 'all', label: 'Everything' },
  { id: 'colours', label: 'Colours', sections: ['colours'] },
  { id: 'composition', label: 'Composition', sections: ['shape'] },
  { id: 'effects', label: 'Effects', sections: ['effects', 'adjust'] },
  { id: 'type', label: 'Type', sections: ['type'] },
];

describe('Sunset colour modes', () => {
  it('never change locked colours, in any mode or intensity', () => {
    const locks = [colourLock('c1'), colourLock('c4')];
    for (const colours of modes) {
      for (const amount of [0.1, 0.5, 1]) {
        for (let seed = 1; seed <= 20; seed++) {
          const out = shuffleSunsetData(data, { scope: 'colours', locks, random: mulberry32(seed), amount, ratio: RATIO, colours });
          expect(out.palette[0]).toEqual(data.palette[0]);
          expect(out.palette[3]).toEqual(data.palette[3]);
          expect(out.palette.some((c, i) => key(c.color) !== key(data.palette[i].color))).toBe(true);
        }
      }
    }
  });

  it('reorder keeps the same colours; a nudge swaps just two', () => {
    const reorder = modes[2];
    const before = data.palette.map((c) => key(c.color)).sort();
    const wild = shuffleSunsetData(data, { scope: 'colours', locks: [], random: mulberry32(3), amount: 1, ratio: RATIO, colours: reorder });
    expect(wild.palette.map((c) => key(c.color)).sort()).toEqual(before);
    const nudge = shuffleSunsetData(data, { scope: 'colours', locks: [], random: mulberry32(3), amount: 0.1, ratio: RATIO, colours: reorder });
    expect(nudge.palette.filter((c, i) => key(c.color) !== key(data.palette[i].color))).toHaveLength(2);
  });

  it('shift hues keeps each colour’s lightness', () => {
    const out = shuffleSunsetData(data, { scope: 'colours', locks: [], random: mulberry32(9), amount: 0.6, ratio: RATIO, colours: modes[3] });
    out.palette.forEach((c, i) => expect(Math.abs(c.color.l - data.palette[i].color.l)).toBeLessThan(0.08));
  });

  it('a dark mood gives dark colours at full intensity', () => {
    const out = shuffleSunsetData(data, { scope: 'colours', locks: [], random: mulberry32(5), amount: 1, ratio: RATIO, colours: modes[1] });
    out.palette.forEach((c) => expect(c.color.l).toBeLessThan(0.6));
  });
});

describe('Sunset shuffle scopes', () => {
  const design = sunsetFormat.create({ seed: 11 });

  it('respect locked settings, colours and points in every scope (engine rule 12)', () => {
    const locks = [settingLock('softness'), settingLock('grain'), settingLock('warpAmount'), colourLock('c2'), pointLock('p3')];
    for (const scope of SCOPES) {
      for (let seed = 1; seed <= 25; seed++) {
        const out = shuffleDesign(sunsetSettings, design, { scope, locks, random: mulberry32(seed), amount: 1, data: shuffleSunsetData, colours: modes[seed % modes.length] });
        expect(out.settings.softness).toBe(design.settings.softness);
        expect(out.settings.grain).toBe(design.settings.grain);
        expect(out.settings.warpAmount).toBe(design.settings.warpAmount);
        expect(out.data.palette[1]).toEqual(design.data.palette[1]);
        expect(out.data.points[2]).toEqual(design.data.points[2]);
      }
    }
  });

  it('"Everything" keeps the type; the Type scope changes only the type', () => {
    for (let seed = 1; seed <= 25; seed++) {
      expect(shuffleDesign(sunsetSettings, design, { scope: SCOPES[0], locks: [], random: mulberry32(seed), amount: 1, data: shuffleSunsetData }).settings.type).toBe('freeform');
    }
    const typed = shuffleDesign(sunsetSettings, design, { scope: SCOPES[4], locks: [], random: mulberry32(2), amount: 1, data: shuffleSunsetData });
    expect(typed.settings.type).not.toBe('freeform');
    expect({ ...typed.settings, type: 'freeform' }).toEqual(design.settings);
    expect(typed.data).toBe(design.data);
  });

  it('Effects changes no colours or points', () => {
    const out = shuffleDesign(sunsetSettings, design, { scope: SCOPES[3], locks: [], random: mulberry32(6), amount: 1, data: shuffleSunsetData });
    expect(out.data).toBe(design.data);
    expect(out.settings.softness).toBe(design.settings.softness);
  });
});

describe('Sunset library and links', () => {
  it('shows every built-in preset as a read-only library item', async () => {
    const library = createLibrary({ storage: memoryStorage(), format: sunsetFormat, presets: SUNSET_PRESETS });
    expect(library.presets.length).toBe(SUNSET_PRESETS.length);
    expect(library.presets.every((p) => p.builtIn)).toBe(true);
    await expect(library.rename(library.presets[0].id, 'Mine')).rejects.toThrow();
    const copy = await library.duplicate(library.presets[0].id);
    expect(copy.builtIn).toBe(false);
    expect(copy.design).toEqual(library.presets[0].design);
  });

  it('round-trips every preset through a link', async () => {
    for (const preset of SUNSET_PRESETS) {
      expect(await hashToDesign(await designToHash(preset.design), sunsetFormat)).toEqual(preset.design);
    }
  });

  it('opens a link made from a version 1 design, upgraded (upgrade test)', async () => {
    const v1 = {
      tool: 'sunset',
      version: 1,
      seed: 1234,
      ratio: { w: 9, h: 16 },
      settings: { softness: 0.3, grain: true, grainAmount: 0.4 },
      data: {
        palette: [
          { id: 'c1', color: { l: 0.3, c: 0.12, h: 300, alpha: 1 } },
          { id: 'c2', color: { l: 0.8, c: 0.15, h: 70, alpha: 1 } },
        ],
        points: [
          { id: 'p1', x: 0.2, y: 0.1, spread: 1, colorId: 'c1' },
          { id: 'p2', x: 0.8, y: 0.9, spread: 2.5, colorId: 'c2' },
        ],
      },
    };
    const opened = await hashToDesign(await designToHash(v1 as unknown as Design), sunsetFormat);
    expect(opened.version).toBe(sunsetFormat.version);
    expect(opened.settings.softness).toBe(0.3);
    expect(opened.settings.halftone).toBe(false);
    expect(opened.data.stops.map((s) => s.colorId)).toEqual(['c1', 'c2']);
  });

  it('drops locks of colours and points that are gone after opening another design', () => {
    const locks = [settingLock('softness'), colourLock('c1'), colourLock('c9'), pointLock('p2'), pointLock('p9')];
    expect(liveLocks(locks, data)).toEqual([settingLock('softness'), colourLock('c1'), pointLock('p2')]);
  });
});
