/**
 * Sunset's settings definition and design format (engine rules 1 and 2).
 *
 * A Sunset design holds one palette (up to 8 colours), the Freeform colour points and the gradient stops.
 * Points and stops each use one palette colour by its id, so changing a palette colour changes every point
 * and stop that uses it. The stops are one gradient shared by Classic (its colour stops) and by Blobs and
 * Flow (their gradient map), so switching between those types keeps the colours and changes the shape.
 * Locks for colours and points live in the store, under the keys from `colourLock` and `pointLock`.
 *
 * Version history:
 * - 1 (step 1.2): Freeform with Soft cells; settings softness and the starter effects; data palette and points.
 * - 2 (step 1.3): gradient type (Freeform, Classic, Blobs, Flow) with their settings, warp; data gains `stops`.
 * - 3 (step 1.3, part B): Soft shape; data gains `shape` (outline dots and the background colour).
 */
import { hexToOklch, isOklch, normalizeOklch, type Oklch } from '../../core/color.ts';
import { defineDesignFormat, type Design, type RawDesign } from '../../core/design.ts';
import { STARTER_EFFECTS } from '../../core/render/effects.ts';
import type { GradientStop } from '../../core/render/gradient.ts';
import type { Generator, Scene } from '../../core/render/types.ts';
import { warpSettings, withWarp } from '../../core/render/warp.ts';
import { choice, defineSettings, number, type AnySetting, type SettingsDefinition, type QualityLevel } from '../../core/settings.ts';
import { softCells } from './freeform/blend.ts';
import { MAX_POINTS, SPREAD_MAX, SPREAD_MIN, type FreeformPoint } from './freeform/points.ts';
import { blobsGenerator } from './types/blobs.ts';
import { CLASSIC_SHAPES, classicGenerator } from './types/classic.ts';
import { flowGenerator } from './types/flow.ts';
import { MAX_SHAPE_POINTS, MIN_SHAPE_POINTS, ribbon, SHAPE_MAX, SHAPE_MIN, softShapeGenerator, type Spot } from './types/softshape.ts';

export const SUNSET_SPECTRUM = ['#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C'] as const;

export const MAX_COLOURS = 8;
/** Freeform always keeps at least two points, so there is something to blend. */
export const MIN_POINTS = 2;
/** A gradient needs two stops; more than 32 would be impossible to handle on the bar. */
export const MIN_STOPS = 2;
export const MAX_STOPS = 32;
export { MAX_POINTS, SPREAD_MAX, SPREAD_MIN, MAX_SHAPE_POINTS, MIN_SHAPE_POINTS };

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

export interface SunsetStop {
  readonly id: string;
  /** 0–1 along the gradient. */
  readonly position: number;
  /** Id of the palette colour this stop uses. */
  readonly colorId: string;
  /** 0–1, multiplied with the palette colour's own alpha. */
  readonly opacity: number;
}

export interface ShapeDot {
  readonly id: string;
  /** 0–1 across the canvas; may lie a little outside it (-0.5 to 1.5). */
  readonly x: number;
  /** 0–1 down the canvas; may lie a little outside it. */
  readonly y: number;
}

/** Soft shape's own data: the outline and the background colour. */
export interface SunsetShape {
  /** 4 to 16 dots in order around the outline; a smooth closed curve runs through them. */
  readonly dots: readonly ShapeDot[];
  /** Id of the palette colour behind the shape. */
  readonly backgroundId: string;
}

export interface SunsetData {
  readonly palette: readonly PaletteColour[];
  readonly points: readonly SunsetPoint[];
  /** Sorted by position. */
  readonly stops: readonly SunsetStop[];
  readonly shape: SunsetShape;
}

/** Lock key for a palette colour: shuffle and "New palette" leave it alone. */
export const colourLock = (id: string) => `colour:${id}`;
/** Lock key for a point: shuffle leaves its position and spread alone. */
export const pointLock = (id: string) => `point:${id}`;
/** Lock key for Soft shape's outline: shuffle leaves the shape alone. */
export const OUTLINE_LOCK = 'outline';

// ---------- Types ----------

export const SUNSET_TYPES = [
  { value: 'freeform', label: 'Freeform' },
  { value: 'classic', label: 'Classic' },
  { value: 'blobs', label: 'Blobs' },
  { value: 'flow', label: 'Flow' },
  { value: 'softshape', label: 'Soft shape' },
] as const;

export type SunsetType = (typeof SUNSET_TYPES)[number]['value'];

/** Types that colour themselves with the gradient stops (Classic and Soft shape directly, Blobs and Flow as a map). */
export const usesStops = (type: string) => type === 'classic' || type === 'blobs' || type === 'flow' || type === 'softshape';
/** Types that run a value through the gradient map. */
export const usesMap = (type: string) => type === 'blobs' || type === 'flow';

// ---------- Settings ----------

const only = (...types: SunsetType[]) => ({ id: 'type', is: types });

const typeSettings = [
  choice({
    id: 'type',
    label: 'Gradient type',
    section: 'type',
    default: 'freeform',
    options: SUNSET_TYPES,
    shuffleAlone: true,
  }),
] as const;

const shapeSettings = [
  // Freeform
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
    when: only('freeform'),
  }),
  // Classic
  choice({ id: 'classicShape', label: 'Shape', section: 'shape', default: 'linear', options: CLASSIC_SHAPES, when: only('classic') }),
  number({
    id: 'classicAngle',
    label: 'Angle',
    section: 'shape',
    default: 180,
    min: 0,
    max: 360,
    step: 1,
    unit: '°',
    help: '0° runs bottom to top, 90° left to right, 180° top to bottom.',
    when: [only('classic'), { id: 'classicShape', is: ['linear', 'conic', 'diamond'] }],
  }),
  number({
    id: 'classicScale',
    label: 'Size',
    section: 'shape',
    default: 1,
    min: 0.1,
    max: 3,
    step: 0.01,
    shuffle: { min: 0.5, max: 1.6 },
    help: 'How far the gradient reaches. At 1 it just fills the canvas.',
    when: [only('classic'), { id: 'classicShape', is: ['linear', 'radial', 'diamond'] }],
  }),
  number({ id: 'classicCenterX', label: 'Centre across', section: 'shape', default: 0.5, min: 0, max: 1, step: 0.01, shuffle: { min: 0.2, max: 0.8 }, advanced: true, when: only('classic') }),
  number({ id: 'classicCenterY', label: 'Centre down', section: 'shape', default: 0.5, min: 0, max: 1, step: 0.01, shuffle: { min: 0.2, max: 0.8 }, advanced: true, when: only('classic') }),
  // Blobs
  number({ id: 'blobCount', label: 'Blobs', section: 'shape', default: 5, min: 2, max: 8, step: 1, when: only('blobs') }),
  number({ id: 'blobSize', label: 'Blob size', section: 'shape', default: 0.6, min: 0.15, max: 1.5, step: 0.01, shuffle: { min: 0.3, max: 1.2 }, when: only('blobs') }),
  number({
    id: 'blobSoftness',
    label: 'Softness',
    section: 'shape',
    default: 0.6,
    min: 0,
    max: 1,
    step: 0.01,
    help: 'Soft blobs melt into the background; low softness gives firm edges.',
    when: only('blobs'),
  }),
  number({ id: 'blobWarp', label: 'Edge warp', section: 'shape', default: 0.15, min: 0, max: 1, step: 0.01, shuffle: { min: 0, max: 0.7 }, when: only('blobs') }),
  // Flow
  number({ id: 'flowScale', label: 'Size', section: 'shape', default: 1, min: 0.2, max: 4, step: 0.05, shuffle: { min: 0.5, max: 2.5 }, when: only('flow') }),
  number({
    id: 'flowComplexity',
    label: 'Complexity',
    section: 'shape',
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.01,
    help: 'Low gives soft clouds; high folds the pattern into liquid swirls.',
    when: only('flow'),
  }),
  number({
    id: 'flowDetail',
    label: 'Detail',
    section: 'shape',
    default: 4,
    min: 1,
    max: 6,
    step: 1,
    shuffle: { min: 2, max: 5 },
    simpleMax: 3,
    help: 'Layers of finer texture.',
    when: only('flow'),
  }),
  number({ id: 'flowSharpness', label: 'Sharpness', section: 'shape', default: 0.3, min: 0, max: 1, step: 0.01, shuffle: { min: 0, max: 0.8 }, when: only('flow') }),
  number({ id: 'flowStretch', label: 'Stretch', section: 'shape', default: 0, min: 0, max: 1, step: 0.01, shuffle: { min: 0, max: 0.8 }, when: only('flow') }),
  number({
    id: 'flowAngle',
    label: 'Stretch direction',
    section: 'shape',
    default: 0,
    min: 0,
    max: 180,
    step: 1,
    unit: '°',
    help: '0° streaks run up and down, 90° left to right. The ramp follows this direction too.',
    when: only('flow'),
  }),
  number({
    id: 'flowRamp',
    label: 'Ramp',
    section: 'shape',
    default: 0,
    min: -1,
    max: 1,
    step: 0.01,
    shuffle: { min: -0.5, max: 0.5 },
    help: 'Pushes one side towards the start of the gradient and the other towards the end (flames at the bottom).',
    when: only('flow'),
  }),
  // Soft shape
  number({
    id: 'shapeBlur',
    label: 'Edge blur',
    section: 'shape',
    default: 0.45,
    min: 0,
    max: 1,
    step: 0.01,
    shuffle: { min: 0.15, max: 0.85 },
    help: 'How far the edge of the shape melts into the background.',
    when: only('softshape'),
  }),
  number({
    id: 'shapeFillAngle',
    label: 'Fill angle',
    section: 'shape',
    default: 180,
    min: 0,
    max: 360,
    step: 1,
    unit: '°',
    help: 'The direction the gradient runs across the shape: 180° from its top to its bottom, 90° from left to right.',
    when: only('softshape'),
  }),
  // Blobs and Flow
  number({
    id: 'pattern',
    label: 'Variation',
    section: 'shape',
    default: 1,
    min: 1,
    max: 999,
    step: 1,
    help: 'Picks another arrangement of the same pattern.',
    when: only('blobs', 'flow'),
  }),
  ...warpSettings('shape'),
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
    // The type is picked in the left panel; its section exists for shuffle, lock and reset.
    { id: 'type', label: 'Type' },
    // Colours, points and stops are tool data, not settings; the sections still name them for shuffle,
    // lock-all and reset.
    { id: 'colours', label: 'Colours' },
    { id: 'shape', label: 'Shape' },
    { id: 'effects', label: 'Effects' },
  ],
  settings: [...typeSettings, ...shapeSettings, ...effectSettings],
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

/** The ratio Soft shape's starting outline and presets are laid out for (the default ratio). */
export const SHAPE_LAYOUT_RATIO = { w: 4, h: 5 } as const;

/** The middle line of the starting shape: a soft S of two arcs, from the top right to the bottom left. */
export const S_SPINE: readonly Spot[] = [
  { x: 0.66, y: 0.27 },
  { x: 0.44, y: 0.2 },
  { x: 0.32, y: 0.37 },
  { x: 0.68, y: 0.6 },
  { x: 0.56, y: 0.77 },
  { x: 0.34, y: 0.7 },
];

/** The starting outline: a soft S-shaped ribbon. */
export function defaultDots(): ShapeDot[] {
  return ribbon(S_SPINE, 0.11, SHAPE_LAYOUT_RATIO).map((d, i) => ({ id: `o${i + 1}`, x: d.x, y: d.y }));
}

/** The darkest palette colour: the background a shape starts on. */
export function darkestColour(palette: readonly PaletteColour[]): PaletteColour {
  return palette.reduce((best, c) => (c.color.l < best.color.l ? c : best));
}

/** One stop per palette colour, evenly spaced, in palette order. */
export function stopsFromPalette(palette: readonly Pick<PaletteColour, 'id'>[]): SunsetStop[] {
  const n = palette.length;
  return palette.map((c, i) => ({ id: `s${i + 1}`, position: n > 1 ? Math.round((i / (n - 1)) * 1e4) / 1e4 : i, colorId: c.id, opacity: 1 }));
}

export function defaultData(): SunsetData {
  const palette = SUNSET_SPECTRUM.map((h, i) => ({ id: `c${i + 1}`, color: hexToOklch(h)! }));
  const stops = stopsFromPalette(palette);
  return {
    palette,
    points: DEFAULT_LAYOUT.map((p, i) => ({ id: `p${i + 1}`, x: p.x, y: p.y, spread: 1, colorId: palette[i].id })),
    stops: stops.length >= MIN_STOPS ? stops : [...stops, { ...stops[0], id: 's2', position: 1 }],
    shape: { dots: defaultDots(), backgroundId: darkestColour(palette).id },
  };
}

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Stops in position order; equal positions keep their order (two stops at one place make a hard edge). */
export const sortStops = (stops: readonly SunsetStop[]): SunsetStop[] => [...stops].sort((a, b) => a.position - b.position);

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

  let stops: SunsetStop[] = [];
  for (const item of Array.isArray(source.stops) ? source.stops : []) {
    if (stops.length >= MAX_STOPS || typeof item !== 'object' || item === null) continue;
    const { id, position, colorId, opacity } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id) || !finite(position) || stops.some((s) => s.id === id)) continue;
    const colour = palette.find((c) => c.id === colorId) ?? palette[stops.length % palette.length];
    stops.push({ id, position: clamp(position, 0, 1), colorId: colour.id, opacity: finite(opacity) ? clamp(opacity, 0, 1) : 1 });
  }
  // Too few stops for a gradient: start again from the palette.
  if (stops.length < MIN_STOPS) {
    stops = stopsFromPalette(palette);
    if (stops.length < MIN_STOPS) stops.push({ id: 's2', position: 1, colorId: palette[0].id, opacity: 1 });
  }

  const rawShape = typeof source.shape === 'object' && source.shape !== null ? (source.shape as Record<string, unknown>) : {};
  let dots: ShapeDot[] = [];
  for (const item of Array.isArray(rawShape.dots) ? rawShape.dots : []) {
    if (dots.length >= MAX_SHAPE_POINTS || typeof item !== 'object' || item === null) continue;
    const { id, x, y } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id) || !finite(x) || !finite(y) || dots.some((d) => d.id === id)) continue;
    dots.push({ id, x: clamp(x, SHAPE_MIN, SHAPE_MAX), y: clamp(y, SHAPE_MIN, SHAPE_MAX) });
  }
  // Too few dots for a closed curve: start again from the starting shape.
  if (dots.length < MIN_SHAPE_POINTS) dots = defaultDots();
  const background = palette.find((c) => c.id === rawShape.backgroundId) ?? darkestColour(palette);

  return { palette, points, stops: sortStops(stops), shape: { dots, backgroundId: background.id } };
}

/** Version 1 → 2: the new gradient stops start as one stop per palette colour, evenly spaced. */
function addStops(doc: RawDesign): RawDesign {
  const data = typeof doc.data === 'object' && doc.data !== null ? (doc.data as Record<string, unknown>) : {};
  const palette = Array.isArray(data.palette) ? data.palette.filter((c): c is { id: string } => typeof c === 'object' && c !== null && typeof (c as { id?: unknown }).id === 'string') : [];
  return { ...doc, data: { ...data, stops: stopsFromPalette(palette.slice(0, MAX_COLOURS)) } };
}

/**
 * Version 2 → 3: Soft shape's data starts as the starting S shape. Its background is left out here and
 * becomes the darkest palette colour when the data is checked (colours are only read there).
 */
function addShape(doc: RawDesign): RawDesign {
  const data = typeof doc.data === 'object' && doc.data !== null ? (doc.data as Record<string, unknown>) : {};
  return { ...doc, data: { ...data, shape: { dots: defaultDots() } } };
}

export const sunsetFormat = defineDesignFormat<SunsetValues, SunsetData>({
  tool: 'sunset',
  name: 'Sunset',
  version: 3,
  settings: sunsetSettings,
  upgrades: { 1: addStops, 2: addShape },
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

/** The stops with their palette colours and opacity, as the gradient engine wants them. */
export function resolveStops(data: Pick<SunsetData, 'palette' | 'stops'>): GradientStop[] {
  const byId = new Map(data.palette.map((c) => [c.id, c.color]));
  const fallback = data.palette[0]?.color ?? { l: 0.5, c: 0, h: 0, alpha: 1 };
  return data.stops.map((s) => {
    const color = byId.get(s.colorId) ?? fallback;
    return { position: s.position, color: { ...color, alpha: color.alpha * s.opacity } };
  });
}

/** What every Sunset generator draws from: points for Freeform, stops for the others, plus Soft shape's outline. */
export interface SunsetRenderData {
  readonly points: readonly FreeformPoint[];
  readonly stops: readonly GradientStop[];
  readonly outline: readonly Spot[];
  readonly background: Oklch;
}

/** Soft shape's background colour. */
export function shapeBackground(data: SunsetData): Oklch {
  return (data.palette.find((c) => c.id === data.shape.backgroundId) ?? data.palette[0]).color;
}

/** One generator per type, each drawn through the warp. */
const GENERATORS: Record<SunsetType, Generator> = {
  freeform: withWarp(softCells as Generator),
  classic: withWarp(classicGenerator as Generator),
  blobs: withWarp(blobsGenerator as Generator),
  flow: withWarp(flowGenerator as Generator),
  softshape: withWarp(softShapeGenerator as Generator),
};

export const generatorFor = (type: string): Generator => GENERATORS[type as SunsetType] ?? GENERATORS.freeform;

/** The scene the canvas draws (and exports), with the quality limits applied. */
export function sunsetScene(design: SunsetDesign, quality: QualityLevel): Scene {
  const settings = sunsetSettings.applyQuality(design.settings, quality);
  const data: SunsetRenderData = {
    points: resolvePoints(design.data),
    stops: resolveStops(design.data),
    outline: design.data.shape.dots,
    background: shapeBackground(design.data),
  };
  return {
    generator: generatorFor(settings.type),
    input: { settings, data, seed: design.seed },
    effects: STARTER_EFFECTS,
  };
}
