/**
 * Temporary demo design for the Sunset page (step 0.4). It drives the engine's two test patterns so the
 * interface kit can be tried with a real store: undo, reset, lock and shuffle all change the picture.
 * Step 1.1 replaces this with Sunset's real settings and format.
 *
 * It is stored under its own tool id ("sunset-demo"), so its autosave never mixes with real Sunset designs.
 */
import { hexToOklch, type Oklch } from '../../core/color.ts';
import { defineDesignFormat } from '../../core/design.ts';
import { STARTER_EFFECTS } from '../../core/render/effects.ts';
import type { Scene } from '../../core/render/types.ts';
import {
  choice,
  color,
  defineSettings,
  number,
  type AnySetting,
  type QualityLevel,
  type SettingValues,
  type SettingsDefinition,
} from '../../core/settings.ts';
import { testFlow, testLinear, type TestValues } from '../../core/testing/scenes.ts';

export const SUNSET_SPECTRUM = ['#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C'] as const;

const hex = (h: string) => hexToOklch(h)!;

const colourSettings = SUNSET_SPECTRUM.map((h, i) =>
  color({ id: `color${i + 1}`, label: `Colour ${i + 1}`, section: 'colours', default: hex(h) }),
);

const shapeSettings = [
  choice({
    id: 'pattern',
    label: 'Pattern',
    section: 'shape',
    default: 'flow',
    options: [
      { value: 'flow', label: 'Flow' },
      { value: 'linear', label: 'Linear' },
    ],
  }),
  number({ id: 'scale', label: 'Scale', section: 'shape', default: 1.4, min: 0.2, max: 6, step: 0.1, shuffle: { min: 0.6, max: 4 }, when: { id: 'pattern', is: ['flow'] } }),
  number({ id: 'angle', label: 'Direction', section: 'shape', default: 90, min: 0, max: 360, step: 1, unit: '°', when: { id: 'pattern', is: ['linear'] } }),
  number({ id: 'warp', label: 'Warp', section: 'shape', default: 0.8, min: 0, max: 3, step: 0.05, shuffle: { min: 0, max: 2 } }),
] as const;

// The starter effects declare their own settings; the demo decides the order shown (grain first, as in the
// mockup) and which ones wait behind "More settings". The render order stays the engine's stack order.
const ADVANCED = new Set(['grainColor', 'vignetteSize']);
const effectSettings: AnySetting[] = [...STARTER_EFFECTS].reverse().flatMap((e) => e.settings('effects')).map((s) =>
  ADVANCED.has(s.id) ? { ...s, advanced: true } : s,
);

export const demoSettings: SettingsDefinition = defineSettings({
  sections: [
    { id: 'colours', label: 'Colours' },
    { id: 'shape', label: 'Shape' },
    { id: 'effects', label: 'Effects' },
  ],
  settings: [...colourSettings, ...shapeSettings, ...effectSettings],
});

type DemoData = Record<string, never>;

export const demoFormat = defineDesignFormat<SettingValues, DemoData>({
  tool: 'sunset-demo',
  name: 'Sunset (demo)',
  version: 1,
  settings: demoSettings,
  upgrades: {},
  defaultData: () => ({}),
  normalizeData: () => ({}),
  defaultRatio: { w: 4, h: 5 },
});

const POSITIONS = [0, 0.35, 0.6, 0.8, 1];

export function demoColours(values: SettingValues): Oklch[] {
  return SUNSET_SPECTRUM.map((_, i) => values[`color${i + 1}`] as Oklch);
}

/** The scene the canvas draws, with the quality limits applied. */
export function demoScene(values: SettingValues, seed: number, quality: QualityLevel): Scene {
  const settings = demoSettings.applyQuality(values, quality) as TestValues;
  const stops = demoColours(values).map((c, i) => ({ position: POSITIONS[i], color: c }));
  return {
    generator: (values.pattern === 'linear' ? testLinear : testFlow) as Scene['generator'],
    input: { settings, data: { stops }, seed },
    effects: STARTER_EFFECTS,
  };
}
