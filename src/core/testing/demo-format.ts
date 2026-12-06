/**
 * A small made-up tool used only by the core tests. It has a three-version history so the upgrade
 * chain, settings clean-up, store, autosave and library can be tested without any real tool.
 *
 * Version 1: setting "grain", data.colors as hex strings.
 * Version 2: "grain" renamed to "grainAmount".
 * Version 3: data.colors (hex) replaced by data.palette (OKLCH).
 */
import { hexToOklch, isOklch, normalizeOklch, oklch, type Oklch } from '../color.ts';
import { defineDesignFormat, type Design } from '../design.ts';
import { choice, color, defineSettings, number, toggle } from '../settings.ts';

export const demoSettings = defineSettings({
  sections: [
    { id: 'shape', label: 'Shape' },
    { id: 'grain', label: 'Grain' },
  ],
  settings: [
    choice({
      id: 'shape',
      label: 'Shape',
      section: 'shape',
      default: 'linear',
      options: [
        { value: 'linear', label: 'Linear' },
        { value: 'radial', label: 'Radial' },
        { value: 'conic', label: 'Conic' },
      ],
    }),
    number({ id: 'angle', label: 'Angle', section: 'shape', default: 90, min: 0, max: 360, step: 1, unit: '°', when: { id: 'shape', is: ['linear', 'conic'] } }),
    color({ id: 'background', label: 'Background', section: 'shape', default: oklch(0.2, 0.05, 280) }),
    number({ id: 'grainAmount', label: 'Grain amount', section: 'grain', default: 0.2, min: 0, max: 1, step: 0.01, shuffle: { min: 0, max: 0.6 }, simpleMax: 0.5 }),
    number({ id: 'grainSize', label: 'Grain size', section: 'grain', default: 1, min: 0.5, max: 4, step: 0.1 }),
    toggle({ id: 'grainColor', label: 'Colour grain', section: 'grain', default: false, simpleOff: true }),
  ],
});

export interface DemoData {
  readonly palette: readonly Oklch[];
}

const DEFAULT_PALETTE = ['#ff7a59', '#ffd166', '#7b2cbf'].map((hex) => hexToOklch(hex)!);

export const demoFormat = defineDesignFormat({
  tool: 'demo',
  name: 'Demo',
  version: 3,
  settings: demoSettings,
  upgrades: {
    1: (doc) => {
      const { grain, ...settings } = (doc.settings ?? {}) as Record<string, unknown>;
      return { ...doc, settings: { ...settings, grainAmount: grain } };
    },
    2: (doc) => {
      const data = (doc.data ?? {}) as { colors?: unknown };
      const colors = Array.isArray(data.colors) ? data.colors : [];
      const palette = colors.map((hex) => (typeof hex === 'string' ? hexToOklch(hex) : null)).filter((c) => c !== null);
      return { ...doc, data: { palette } };
    },
  },
  defaultData: (): DemoData => ({ palette: DEFAULT_PALETTE }),
  normalizeData(raw): DemoData {
    const palette = (raw as { palette?: unknown } | null)?.palette;
    if (!Array.isArray(palette) || palette.length === 0 || !palette.every(isOklch)) return { palette: DEFAULT_PALETTE };
    return { palette: palette.slice(0, 8).map(normalizeOklch) };
  },
});

export type DemoDesign = Design<ReturnType<typeof demoSettings.defaults>, DemoData>;

/** A version 1 document exactly as it would have been stored by the first release. */
export const DEMO_V1_JSON = `{
  "tool": "demo",
  "version": 1,
  "seed": 1234,
  "ratio": { "w": 4, "h": 5 },
  "settings": { "shape": "radial", "angle": 45, "grain": 0.35, "grainSize": 2 },
  "data": { "colors": ["#112233", "#ffeeddcc"] }
}`;
