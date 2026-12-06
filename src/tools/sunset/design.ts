/**
 * Sunset's settings definition and design format (engine rules 1 and 2).
 *
 * A Sunset design holds one palette (up to 8 colours) and the Freeform colour points. Each point uses
 * one palette colour by its id, so changing a palette colour changes every point that uses it; a new
 * design starts with one point per colour. Locks for colours and points live in the store, under the keys
 * from `colourLock` and `pointLock`, never in the design itself.
 *
 * Version history:
 * - 1 (step 1.2): Freeform with Soft cells; settings softness and the starter effects; data palette and points.
 */
import { hexToOklch, isOklch, normalizeOklch, type Oklch } from '../../core/color.ts';
import { defineDesignFormat, type Design } from '../../core/design.ts';
import { STARTER_EFFECTS } from '../../core/render/effects.ts';
import type { Scene } from '../../core/render/types.ts';
import { defineSettings, number, type AnySetting, type QualityLevel, type SettingsDefinition } from '../../core/settings.ts';
import { softCells } from './freeform/blend.ts';
import { MAX_POINTS, SPREAD_MAX, SPREAD_MIN, type FreeformPoint } from './freeform/points.ts';

export const SUNSET_SPECTRUM = ['#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C'] as const;

export const MAX_COLOURS = 8;
/** Freeform always keeps at least two points, so there is something to blend. */
export const MIN_POINTS = 2;
export { MAX_POINTS, SPREAD_MAX, SPREAD_MIN };

export interface PaletteColour {
  readonly id: string;
  readonly color: Oklch;
}

export interface SunsetPoint {
  readonly id: string;
  /** 0–1 across the canvas. */
  readonly x: number;
  /** 0–1 down the canvas. */
  readonly y: number;
  /** How far the colour reaches: 1 is normal, 0.25 small, 3 large. */
  readonly spread: number;
  /** Id of the palette colour this point uses. */
  readonly colorId: string;
}

export interface SunsetData {
  readonly palette: readonly PaletteColour[];
  readonly points: readonly SunsetPoint[];
}

/** Lock key for a palette colour: shuffle and "New palette" leave it alone. */
export const colourLock = (id: string) => `colour:${id}`;
/** Lock key for a point: shuffle leaves its position and spread alone. */
export const pointLock = (id: string) => `point:${id}`;

// ---------- Settings ----------

const shapeSettings = [
  number({
    id: 'softness',
    label: 'Softness',
    section: 'shape',
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.01,
    shuffle: { min: 0.15, max: 0.9 },
    help: 'How gently neighbouring colours run into each other.',
  }),
] as const;

// The starter effects declare their own settings. Grain shows first, as in the mockup; the render order
// stays the engine's stack order. A few finer settings wait behind "More settings".
const ADVANCED = new Set(['grainColor', 'vignetteSize']);
const effectSettings: AnySetting[] = [...STARTER_EFFECTS]
  .reverse()
  .flatMap((e) => e.settings('effects'))
  .map((s) => (ADVANCED.has(s.id) ? { ...s, advanced: true } : s));

export const sunsetSettings = defineSettings({
  sections: [
    // Colours and the points' positions are tool data, not settings; the sections still name them for
    // shuffle, lock-all and reset.
    { id: 'colours', label: 'Colours' },
    { id: 'shape', label: 'Shape' },
    { id: 'effects', label: 'Effects' },
  ],
  settings: [...shapeSettings, ...effectSettings],
});

export type SunsetValues = typeof sunsetSettings extends SettingsDefinition<infer V> ? V : never;

// ---------- Data ----------

/** Where a new design's points sit: a sunset from dark violet at the top to warm yellow at the bottom. */
export const DEFAULT_LAYOUT: readonly { readonly x: number; readonly y: number }[] = [
  { x: 0.22, y: 0.14 },
  { x: 0.8, y: 0.3 },
  { x: 0.38, y: 0.5 },
  { x: 0.2, y: 0.82 },
  { x: 0.76, y: 0.86 },
];

export function defaultData(): SunsetData {
  const palette = SUNSET_SPECTRUM.map((h, i) => ({ id: `c${i + 1}`, color: hexToOklch(h)! }));
  return {
    palette,
    points: DEFAULT_LAYOUT.map((p, i) => ({ id: `p${i + 1}`, x: p.x, y: p.y, spread: 1, colorId: palette[i].id })),
  };
}

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Checks stored data and repairs what it can: broken items are dropped, numbers kept in range. */
export function normalizeData(raw: unknown): SunsetData {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const palette: PaletteColour[] = [];
  for (const item of Array.isArray(source.palette) ? source.palette : []) {
    if (palette.length >= MAX_COLOURS || typeof item !== 'object' || item === null) continue;
    const { id, color } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id) || !isOklch(color) || palette.some((c) => c.id === id)) continue;
    palette.push({ id, color: normalizeOklch(color) });
  }
  if (palette.length === 0) return defaultData();

  const points: SunsetPoint[] = [];
  for (const item of Array.isArray(source.points) ? source.points : []) {
    if (points.length >= MAX_POINTS || typeof item !== 'object' || item === null) continue;
    const { id, x, y, spread, colorId } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id) || !finite(x) || !finite(y) || points.some((p) => p.id === id)) continue;
    const colour = palette.find((c) => c.id === colorId) ?? palette[points.length % palette.length];
    points.push({ id, x: clamp(x, 0, 1), y: clamp(y, 0, 1), spread: finite(spread) ? clamp(spread, SPREAD_MIN, SPREAD_MAX) : 1, colorId: colour.id });
  }
  // Too few points to blend: give every colour a point at the default places.
  while (points.length < MIN_POINTS) {
    const i = points.length;
    const place = DEFAULT_LAYOUT[i % DEFAULT_LAYOUT.length];
    let n = i + 1;
    while (points.some((p) => p.id === `p${n}`)) n++;
    points.push({ id: `p${n}`, x: place.x, y: place.y, spread: 1, colorId: palette[i % palette.length].id });
  }
  return { palette, points };
}

export const sunsetFormat = defineDesignFormat<SunsetValues, SunsetData>({
  tool: 'sunset',
  name: 'Sunset',
  version: 1,
  settings: sunsetSettings,
  upgrades: {},
  defaultData,
  normalizeData,
  defaultRatio: { w: 4, h: 5 },
});

export type SunsetDesign = Design<SunsetValues, SunsetData>;

// ---------- Rendering ----------

/** The points with their palette colours, as the blending shader wants them. */
export function resolvePoints(data: SunsetData): FreeformPoint[] {
  const byId = new Map(data.palette.map((c) => [c.id, c.color]));
  const fallback = data.palette[0]?.color ?? { l: 0.5, c: 0, h: 0, alpha: 1 };
  return data.points.map((p) => ({ id: p.id, x: p.x, y: p.y, spread: p.spread, color: byId.get(p.colorId) ?? fallback }));
}

/** The scene the canvas draws (and exports), with the quality limits applied. */
export function sunsetScene(design: SunsetDesign, quality: QualityLevel): Scene {
  const settings = sunsetSettings.applyQuality(design.settings, quality);
  return {
    generator: softCells as Scene['generator'],
    input: { settings, data: { points: resolvePoints(design.data) }, seed: design.seed },
    effects: STARTER_EFFECTS,
  };
}
