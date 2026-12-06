/**
 * Classic: linear, radial, conic or diamond gradients through the design's gradient stops (direct colour).
 *
 * Geometry is measured in distance units (the shorter side is 1), so radial gradients stay round at every
 * ratio. Angles follow CSS: 0° points up, 90° right, 180° down; a linear gradient at 180° runs from the
 * first stop at the top to the last at the bottom.
 *
 * - Linear: at size 1 the gradient spans the canvas exactly along its direction, centred on the centre.
 * - Radial and diamond: at size 1 the last stop sits half the canvas diagonal from the centre.
 * - Conic: the first stop starts at the angle and the colours sweep clockwise round the centre.
 *
 * On the canvas, Classic has two handles: the centre, and a knob at the end of the gradient (linear),
 * on its edge (radial, diamond) or on the starting ray (conic). The knob sets angle and size together.
 */
import type { Ratio } from '../../../core/design.ts';
import { gradientLut, GRADIENT_LUT_SIZE, type GradientStop } from '../../../core/render/gradient.ts';
import { defineGenerator, type DataTexture } from '../../../core/render/types.ts';
import type { SettingValues } from '../../../core/settings.ts';

export const CLASSIC_SHAPES = [
  { value: 'linear', label: 'Linear' },
  { value: 'radial', label: 'Radial' },
  { value: 'conic', label: 'Conic' },
  { value: 'diamond', label: 'Diamond' },
] as const;

export type ClassicShape = (typeof CLASSIC_SHAPES)[number]['value'];

export interface ClassicValues extends SettingValues {
  readonly classicShape: string;
  readonly classicAngle: number;
  readonly classicScale: number;
  readonly classicCenterX: number;
  readonly classicCenterY: number;
}

export interface ClassicData {
  readonly stops: readonly GradientStop[];
}

const SHAPE_INDEX: Record<string, number> = { linear: 0, radial: 1, conic: 2, diamond: 3 };
/** Conic gradients have no size; their knob sits at this distance from the centre. */
const CONIC_KNOB = 0.3;
const SCALE_MIN = 0.1;
const SCALE_MAX = 3;

/** Canvas size in distance units (the shorter side is 1). */
function units(size: { w: number; h: number }): [number, number] {
  const short = Math.min(size.w, size.h);
  return [size.w / short, size.h / short];
}

/** The direction of an angle in canvas orientation (y goes down). */
export function angleDirection(degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;
  return [Math.sin(a), -Math.cos(a)];
}

/**
 * How far t runs from 0 to 1, in distance units: the whole length of a linear gradient, or the radius
 * of a radial or diamond one.
 */
export function classicReach(shape: string, degrees: number, scale: number, size: { w: number; h: number }): number {
  const [w, h] = units(size);
  if (shape === 'linear') {
    const [dx, dy] = angleDirection(degrees);
    return Math.max(1e-4, (Math.abs(w * dx) + Math.abs(h * dy)) * scale);
  }
  return Math.max(1e-4, 0.5 * Math.hypot(w, h) * scale);
}

/** Where the knob sits for these settings (0–1 across and down the canvas; may lie outside it). */
export function classicKnob(values: Pick<ClassicValues, 'classicShape' | 'classicAngle' | 'classicScale' | 'classicCenterX' | 'classicCenterY'>, ratio: Ratio) {
  const [w, h] = units(ratio);
  const [dx, dy] = angleDirection(values.classicAngle);
  const shape = values.classicShape;
  const reach = classicReach(shape, values.classicAngle, values.classicScale, ratio);
  const length = shape === 'linear' ? reach / 2 : shape === 'conic' ? CONIC_KNOB : reach;
  return { x: values.classicCenterX + (dx * length) / w, y: values.classicCenterY + (dy * length) / h };
}

/** Angle (and size, where the shape has one) from a knob dragged to a spot. */
export function classicFromKnob(
  values: Pick<ClassicValues, 'classicShape' | 'classicAngle' | 'classicScale' | 'classicCenterX' | 'classicCenterY'>,
  spot: { x: number; y: number },
  ratio: Ratio,
): { classicAngle: number; classicScale: number } {
  const [w, h] = units(ratio);
  const vx = (spot.x - values.classicCenterX) * w;
  const vy = (spot.y - values.classicCenterY) * h;
  const length = Math.hypot(vx, vy);
  if (length < 1e-4) return { classicAngle: values.classicAngle, classicScale: values.classicScale };
  let angle = (Math.atan2(vx, -vy) * 180) / Math.PI;
  angle = Math.round((((angle % 360) + 360) % 360) * 10) / 10;
  if (angle >= 360) angle = 0;
  const shape = values.classicShape;
  if (shape === 'conic') return { classicAngle: angle, classicScale: values.classicScale };
  const atOne = classicReach(shape, angle, 1, ratio);
  const scale = shape === 'linear' ? (2 * length) / atOne : length / atOne;
  return { classicAngle: angle, classicScale: Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, scale)) * 100) / 100 };
}

/** The value t (0–1 along the stops) Classic draws at a spot. CPU copy of the shader, for tests and picking colours. */
export function classicT(values: ClassicValues, spot: { x: number; y: number }, ratio: Ratio): number {
  const [w, h] = units(ratio);
  const dx = (spot.x - values.classicCenterX) * w;
  const dy = (spot.y - values.classicCenterY) * h;
  const [ax, ay] = angleDirection(values.classicAngle);
  const reach = classicReach(values.classicShape, values.classicAngle, values.classicScale, ratio);
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  switch (values.classicShape) {
    case 'radial':
      return clamp01(Math.hypot(dx, dy) / reach);
    case 'conic': {
      const turn = (Math.atan2(dx, -dy) - Math.atan2(ax, -ay)) / (2 * Math.PI);
      return turn - Math.floor(turn);
    }
    case 'diamond':
      return clamp01((Math.abs(dx * -ay + dy * ax) + Math.abs(dx * ax + dy * ay)) / reach);
    default:
      return clamp01((dx * ax + dy * ay) / reach + 0.5);
  }
}

// The lookup table only changes when the stops do; dragging the centre must not rebuild it every frame.
let lutCache: { key: string; lut: DataTexture } | null = null;
function stopsLut(stops: readonly GradientStop[]): DataTexture {
  const key = JSON.stringify(stops);
  if (lutCache?.key !== key) lutCache = { key, lut: gradientLut(stops) };
  return lutCache.lut;
}

export const classicGenerator = defineGenerator<ClassicValues, ClassicData>({
  id: 'sunset-classic',
  label: 'Classic',
  kind: 'direct',
  settings: ['classicShape', 'classicAngle', 'classicScale', 'classicCenterX', 'classicCenterY'],
  glsl: /* glsl */ `
uniform sampler2D u_classicStops; // ${GRADIENT_LUT_SIZE} entries, linear premultiplied
uniform int u_shape;              // 0 linear, 1 radial, 2 conic, 3 diamond
uniform vec2 u_center;            // 0–1
uniform vec2 u_dir;               // direction of the angle (y down)
uniform float u_reach;            // distance units

vec4 classic_stops(float t) {
  float x = clamp(t, 0.0, 1.0) * float(${GRADIENT_LUT_SIZE - 1});
  int i = int(floor(x));
  int j = min(i + 1, ${GRADIENT_LUT_SIZE - 1});
  return mix(texelFetch(u_classicStops, ivec2(i, 0), 0), texelFetch(u_classicStops, ivec2(j, 0), 0), x - float(i));
}

vec4 pd_generate(vec2 uv) {
  vec2 d = pd_units(uv) - pd_units(u_center);
  float t;
  if (u_shape == 1) {
    t = length(d) / u_reach;
  } else if (u_shape == 2) {
    float turn = (atan(d.x, -d.y) - atan(u_dir.x, -u_dir.y)) / 6.283185307179586;
    t = turn - floor(turn);
  } else if (u_shape == 3) {
    vec2 across = vec2(-u_dir.y, u_dir.x);
    t = (abs(dot(d, across)) + abs(dot(d, u_dir))) / u_reach;
  } else {
    t = dot(d, u_dir) / u_reach + 0.5;
  }
  vec4 c = classic_stops(t);
  return vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
}
`,
  textures: ({ data }) => ({ u_classicStops: stopsLut(data.stops) }),
  uniforms: ({ settings }, frame) => ({
    u_shape: SHAPE_INDEX[settings.classicShape] ?? 0,
    u_center: [settings.classicCenterX, settings.classicCenterY],
    u_dir: angleDirection(settings.classicAngle),
    u_reach: classicReach(settings.classicShape, settings.classicAngle, settings.classicScale, { w: frame.width, h: frame.height }),
  }),
});
