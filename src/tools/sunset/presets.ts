/**
 * Sunset's built-in presets (docs/sunset-spec.md section 1). A preset is a whole saved design, kept in the
 * library as a read-only item; picking one opens it as one undo step and keeps the current ratio.
 *
 * Positions are 0–1 across and down the canvas, colours are hex (stored as OKLCH), and every preset has a
 * fixed seed, so it looks the same on every device.
 */
import { hexToOklch } from '../../core/color.ts';
import type { Preset } from '../../core/library.ts';
import { normalizeData, S_SPINE, SHAPE_LAYOUT_RATIO, sunsetFormat, type SunsetDesign, type SunsetType, type SunsetValues } from './design.ts';
import { ribbon } from './types/softshape.ts';

interface PresetSpec {
  readonly id: string;
  readonly name: string;
  readonly type: SunsetType;
  readonly seed: number;
  /** Palette colours, hex. */
  readonly colours: readonly string[];
  /** Freeform points: place and the index of the palette colour. Defaults to one point per colour. */
  readonly points?: readonly (readonly [x: number, y: number, colour: number, spread?: number])[];
  /** Gradient stops: position and the index of the palette colour. Defaults to one even stop per colour. */
  readonly stops?: readonly (readonly [position: number, colour: number, opacity?: number])[];
  /** Soft shape: a ribbon along a middle line (laid out for 4:5) and the palette index of the background. */
  readonly shape?: { readonly spine: readonly (readonly [x: number, y: number])[]; readonly width: number; readonly background: number };
  readonly settings?: Partial<SunsetValues>;
}

const SPOTS: readonly (readonly [number, number])[] = [
  [0.2, 0.15],
  [0.8, 0.28],
  [0.4, 0.52],
  [0.18, 0.84],
  [0.78, 0.82],
  [0.6, 0.12],
  [0.85, 0.6],
  [0.12, 0.45],
];

function build(spec: PresetSpec): Preset<SunsetDesign> {
  const base = sunsetFormat.create({ seed: spec.seed });
  const palette = spec.colours.map((hex, i) => ({ id: `c${i + 1}`, color: hexToOklch(hex)! }));
  const points = (spec.points ?? palette.map((_, i) => [...SPOTS[i % SPOTS.length], i] as const)).map(([x, y, c, spread], i) => ({
    id: `p${i + 1}`,
    x,
    y,
    spread: spread ?? 1,
    colorId: palette[c].id,
  }));
  const n = palette.length;
  const stops = (spec.stops ?? palette.map((_, i) => [n > 1 ? i / (n - 1) : 0, i] as const)).map(([position, c, opacity], i) => ({
    id: `s${i + 1}`,
    position,
    colorId: palette[c].id,
    opacity: opacity ?? 1,
  }));
  const shape = spec.shape
    ? {
        dots: ribbon(spec.shape.spine.map(([x, y]) => ({ x, y })), spec.shape.width, SHAPE_LAYOUT_RATIO).map((d, i) => ({ id: `o${i + 1}`, ...d })),
        backgroundId: palette[spec.shape.background].id,
      }
    : undefined;
  const design: SunsetDesign = {
    ...base,
    settings: sunsetFormat.settings.normalize({ ...base.settings, type: spec.type, ...spec.settings }),
    data: normalizeData({ palette, points, stops, shape }),
  };
  return { id: `preset-${spec.type}-${spec.id}`, name: spec.name, design };
}

const SPECS: readonly PresetSpec[] = [
  // ---- Freeform ----
  {
    id: 'dusk',
    name: 'Dusk',
    type: 'freeform',
    seed: 101,
    colours: ['#1B1446', '#4B2A7B', '#B8336A', '#F26B4F', '#FFB86B'],
    points: [
      [0.2, 0.1, 0, 1.4],
      [0.82, 0.25, 1, 1.2],
      [0.35, 0.55, 2],
      [0.2, 0.88, 3],
      [0.78, 0.84, 4, 1.1],
    ],
    settings: { softness: 0.6, grain: true, grainAmount: 0.1 },
  },
  {
    id: 'peach-glow',
    name: 'Peach glow',
    type: 'freeform',
    seed: 102,
    colours: ['#FFE3D3', '#FFB59E', '#FF8C7A', '#FFD6A5', '#F7A1C4'],
    settings: { softness: 0.85, grain: true, grainAmount: 0.08 },
  },
  {
    id: 'neon-night',
    name: 'Neon night',
    type: 'freeform',
    seed: 103,
    colours: ['#0B0B1E', '#2D00F7', '#F20089', '#00F5D4', '#8900F2'],
    points: [
      [0.5, 0.5, 0, 1.8],
      [0.15, 0.2, 1],
      [0.85, 0.35, 2],
      [0.25, 0.85, 3, 0.8],
      [0.8, 0.88, 4],
    ],
    settings: { softness: 0.35, grain: true, grainAmount: 0.14 },
  },
  {
    id: 'pastel',
    name: 'Pastel',
    type: 'freeform',
    seed: 104,
    colours: ['#CDEAF7', '#F9D5E5', '#FFF1C9', '#D7C9F2', '#C6F1D6'],
    settings: { softness: 0.75, grain: true, grainAmount: 0.06 },
  },
  // ---- Classic ----
  {
    id: 'plain-linear',
    name: 'Plain linear',
    type: 'classic',
    seed: 201,
    colours: ['#3A1C71', '#D76D77', '#FFAF7B'],
    settings: { classicShape: 'linear', classicAngle: 180, classicScale: 1, grain: true, grainAmount: 0.06 },
  },
  {
    id: 'soft-radial',
    name: 'Soft radial',
    type: 'classic',
    seed: 202,
    colours: ['#FFF3D6', '#FFB38A', '#E85D75', '#3B1D4A'],
    stops: [
      [0, 0],
      [0.28, 1],
      [0.62, 2],
      [1, 3],
    ],
    settings: { classicShape: 'radial', classicCenterX: 0.5, classicCenterY: 0.42, classicScale: 0.95, grain: true, grainAmount: 0.08 },
  },
  {
    id: 'conic-sweep',
    name: 'Conic sweep',
    type: 'classic',
    seed: 203,
    colours: ['#FF5F6D', '#FFC371', '#47CF73', '#3FA7F5', '#A35CFF'],
    // The sweep ends on the colour it starts with, so there is no seam.
    stops: [
      [0, 0],
      [0.2, 1],
      [0.42, 2],
      [0.62, 3],
      [0.82, 4],
      [1, 0],
    ],
    settings: { classicShape: 'conic', classicAngle: 0, grain: true, grainAmount: 0.06 },
  },
  // ---- Blobs ----
  {
    id: 'soft-glow',
    name: 'Soft glow',
    type: 'blobs',
    seed: 301,
    colours: ['#1A1033', '#5B2A86', '#E8456B', '#FFC93C'],
    stops: [
      [0, 0],
      [0.45, 1],
      [0.75, 2],
      [1, 3],
    ],
    settings: { blobCount: 3, blobSize: 1, blobSoftness: 0.95, blobWarp: 0.05, pattern: 4, grain: true, grainAmount: 0.1 },
  },
  {
    id: 'organic',
    name: 'Organic',
    type: 'blobs',
    seed: 302,
    colours: ['#0F2027', '#2C5364', '#F2994A', '#F2C94C', '#EB5757'],
    stops: [
      [0, 0],
      [0.38, 1],
      [0.55, 4],
      [0.8, 2],
      [1, 3],
    ],
    settings: { blobCount: 6, blobSize: 0.6, blobSoftness: 0.3, blobWarp: 0.55, pattern: 7, grain: true, grainAmount: 0.1 },
  },
  // ---- Flow ----
  {
    id: 'liquid',
    name: 'Liquid',
    type: 'flow',
    seed: 401,
    colours: ['#12081F', '#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C'],
    stops: [
      [0, 0],
      [0.14, 1],
      [0.36, 2],
      [0.56, 3],
      [0.68, 4],
      [0.9, 5],
    ],
    settings: { flowScale: 1.2, flowComplexity: 0.7, flowDetail: 4, flowSharpness: 0.35, pattern: 2, grain: true, grainAmount: 0.1 },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    type: 'flow',
    seed: 402,
    colours: ['#040A18', '#0A2E44', '#1FD6A8', '#9BFFCF', '#6C3CC9', '#E26CFF'],
    stops: [
      [0, 0],
      [0.4, 1],
      [0.5, 2],
      [0.53, 3],
      [0.62, 1],
      [0.85, 4],
      [1, 5],
    ],
    settings: { flowScale: 1.4, flowComplexity: 0.45, flowDetail: 4, flowSharpness: 0.55, flowStretch: 0.75, flowAngle: 8, grain: true, grainAmount: 0.08 },
  },
  {
    id: 'holographic',
    name: 'Holographic',
    type: 'flow',
    seed: 403,
    colours: ['#FF4D6D', '#FF9F43', '#FFE66D', '#4DFFB4', '#4DC9FF', '#9B5DFF', '#FF4DD8'],
    settings: { flowScale: 1.6, flowComplexity: 0.85, flowDetail: 3, flowSharpness: 0.2, grain: true, grainAmount: 0.06 },
  },
  {
    id: 'flames',
    name: 'Flames',
    type: 'flow',
    seed: 404,
    colours: ['#03090C', '#0B2E33', '#12575A', '#FF7A1A', '#FF3D1F', '#FFD27A'],
    stops: [
      [0, 0],
      [0.35, 1],
      [0.5, 2],
      [0.72, 3],
      [0.85, 4],
      [1, 5],
    ],
    settings: { flowScale: 0.9, flowComplexity: 0.55, flowDetail: 4, flowSharpness: 0.5, flowStretch: 0.85, flowAngle: 180, flowRamp: 0.65, grain: true, grainAmount: 0.15 },
  },
  // ---- Soft shape ----
  {
    id: 's-curve',
    name: 'S-curve',
    type: 'softshape',
    seed: 501,
    colours: ['#3A1C78', '#FF4F8B', '#FF7A59', '#FFB26B'],
    stops: [
      [0, 1],
      [0.5, 2],
      [1, 3],
    ],
    shape: { spine: S_SPINE.map((p) => [p.x, p.y] as const), width: 0.11, background: 0 },
    settings: { shapeBlur: 0.45, shapeFillAngle: 200, grain: true, grainAmount: 0.1, grainSize: 0.8 },
  },
  {
    id: 'pill',
    name: 'Pill',
    type: 'softshape',
    seed: 502,
    colours: ['#F3E8DC', '#4F5BFF', '#A77BFF', '#FF8FB8'],
    stops: [
      [0, 1],
      [0.55, 2],
      [1, 3],
    ],
    shape: {
      spine: [
        [0.3, 0.64],
        [0.5, 0.5],
        [0.7, 0.36],
      ],
      width: 0.17,
      background: 0,
    },
    settings: { shapeBlur: 0.3, shapeFillAngle: 120, grain: true, grainAmount: 0.08 },
  },
  {
    id: 'wave',
    name: 'Wave',
    type: 'softshape',
    seed: 503,
    colours: ['#0A1A3A', '#00C2C7', '#4F7CFF', '#C77DFF'],
    stops: [
      [0, 1],
      [0.5, 2],
      [1, 3],
    ],
    // The ribbon runs off both sides of the canvas, so only its wavy edges show.
    shape: {
      spine: [
        [-0.2, 0.6],
        [0.15, 0.48],
        [0.5, 0.62],
        [0.85, 0.48],
        [1.2, 0.6],
      ],
      width: 0.15,
      background: 0,
    },
    settings: { shapeBlur: 0.5, shapeFillAngle: 90, grain: true, grainAmount: 0.1 },
  },
];

export const SUNSET_PRESETS: readonly Preset<SunsetDesign>[] = SPECS.map(build);

/** The presets of one type, in the order the type picker lists them. */
export const presetsFor = (type: string) => SUNSET_PRESETS.filter((p) => p.design.settings.type === type);
