/**
 * Changes to Sunset's palette, points and gradient stops. Pure functions: each takes the data and returns
 * new data (or the same object when nothing changes, so the store makes no undo step). The interface calls
 * them through the store, so every change is undoable (engine rule 3).
 *
 * Points and stops both use palette colours by id. A palette colour stays while any point or stop uses it.
 */
import type { Oklch } from '../../core/color.ts';
import type { Ratio } from '../../core/design.ts';
import { sampleGradient } from '../../core/render/gradient.ts';
import {
  DEFAULT_LAYOUT,
  defaultData,
  defaultDots,
  MAX_COLOURS,
  MAX_POINTS,
  MAX_SHAPE_POINTS,
  MAX_STOPS,
  MIN_POINTS,
  MIN_SHAPE_POINTS,
  MIN_STOPS,
  OUTLINE_LOCK,
  resolvePoints,
  resolveStops,
  sortStops,
  SPREAD_MAX,
  SPREAD_MIN,
  stopsFromPalette,
  type PaletteColour,
  type SunsetData,
  type SunsetPoint,
  type SunsetStop,
} from './design.ts';
import { softCellsColorAt } from './freeform/points.ts';
import { insertIndex, SHAPE_MAX, SHAPE_MIN } from './types/softshape.ts';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Stop positions are kept to 0.01 % so typed and dragged values stay tidy. */
const tidy = (v: number) => Math.round(clamp(v, 0, 1) * 1e4) / 1e4;

/** Canvas size in distance units (the shorter side is 1). */
export const ratioUnits = (ratio: Ratio): [number, number] => {
  const short = Math.min(ratio.w, ratio.h);
  return [ratio.w / short, ratio.h / short];
};

/** A fresh id such as "p6": one more than the highest number in use, so ids are never reused. */
export function nextId(prefix: string, ids: readonly string[]): string {
  let top = 0;
  for (const id of ids) {
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    if (match) top = Math.max(top, Number(match[1]));
  }
  return `${prefix}${top + 1}`;
}

/** The spot furthest from every point (and not too near the edges), for a point added without a click. */
export function emptiestSpot(points: readonly Pick<SunsetPoint, 'x' | 'y'>[], ratio: Ratio): { x: number; y: number } {
  const [w, h] = ratioUnits(ratio);
  let best = { x: 0.5, y: 0.5 };
  let bestD = -1;
  const steps = 16;
  for (let j = 0; j <= steps; j++) {
    for (let i = 0; i <= steps; i++) {
      const x = 0.1 + (0.8 * i) / steps;
      const y = 0.1 + (0.8 * j) / steps;
      const d = Math.min(Infinity, ...points.map((p) => Math.hypot((p.x - x) * w, (p.y - y) * h)));
      if (d > bestD + 1e-9) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/** The colour the Freeform gradient already has at a spot. */
export function colourAt(data: SunsetData, spot: { x: number; y: number }, softness: number, ratio: Ratio): Oklch {
  return softCellsColorAt(spot, resolvePoints(data), softness, ratioUnits(ratio));
}

/** The colour the gradient bar has at a position (without stop opacity). */
export function colourOnBar(data: SunsetData, position: number): Oklch {
  const solid = resolveStops({ palette: data.palette, stops: data.stops.map((s) => ({ ...s, opacity: 1 })) });
  return sampleGradient(solid, position);
}

const labDistance = (a: Oklch, b: Oklch) => {
  const ha = (a.h * Math.PI) / 180;
  const hb = (b.h * Math.PI) / 180;
  return Math.hypot(a.l - b.l, a.c * Math.cos(ha) - b.c * Math.cos(hb), a.c * Math.sin(ha) - b.c * Math.sin(hb));
};

/** The palette colour closest to a colour. */
const nearestColour = (palette: readonly PaletteColour[], color: Oklch) =>
  palette.reduce((best, c) => (labDistance(c.color, color) < labDistance(best.color, color) ? c : best));

/** A palette colour for a new point or stop: a colour of its own while the palette has room, else the closest. */
function colourFor(palette: readonly PaletteColour[], color: Oklch): { palette: readonly PaletteColour[]; colorId: string } {
  if (palette.length < MAX_COLOURS) {
    const colorId = nextId('c', palette.map((c) => c.id));
    return { palette: [...palette, { id: colorId, color }], colorId };
  }
  return { palette, colorId: nearestColour(palette, color).id };
}

export const canAddPoint = (data: SunsetData) => data.points.length < MAX_POINTS;
export const canRemovePoint = (data: SunsetData) => data.points.length > MIN_POINTS;
export const canAddStop = (data: SunsetData) => data.stops.length < MAX_STOPS;
export const canRemoveStop = (data: SunsetData) => data.stops.length > MIN_STOPS;

/**
 * Adds a point at a spot with the given colour. It gets a palette colour of its own while the palette
 * has room; when it is full, the point uses the closest palette colour. Null when there are already 8 points.
 */
export function addPoint(data: SunsetData, spot: { x: number; y: number }, color: Oklch): { data: SunsetData; pointId: string } | null {
  if (!canAddPoint(data)) return null;
  const { palette, colorId } = colourFor(data.palette, color);
  const pointId = nextId('p', data.points.map((p) => p.id));
  const point: SunsetPoint = { id: pointId, x: clamp(spot.x, 0, 1), y: clamp(spot.y, 0, 1), spread: 1, colorId };
  return { data: { ...data, palette, points: [...data.points, point] }, pointId };
}

/** Removes the listed palette colours when no point or stop uses them any more (at least one colour stays). */
function dropUnused(data: SunsetData, only: readonly string[]): SunsetData {
  const used = new Set([...data.points.map((p) => p.colorId), ...data.stops.map((s) => s.colorId), data.shape.backgroundId]);
  const kept = data.palette.filter((c) => used.has(c.id) || !only.includes(c.id));
  const palette = kept.length > 0 ? kept : data.palette.slice(0, 1);
  return palette.length === data.palette.length ? data : { ...data, palette };
}

/** Removes a point, and its colour when nothing else uses it. Never goes below two points. */
export function removePoint(data: SunsetData, id: string): SunsetData {
  const point = data.points.find((p) => p.id === id);
  if (!point || !canRemovePoint(data)) return data;
  return dropUnused({ ...data, points: data.points.filter((p) => p.id !== id) }, [point.colorId]);
}

/** True when a palette colour can be removed: the palette always keeps at least one colour. */
export function canRemoveColour(data: SunsetData, colorId: string): boolean {
  return data.palette.length > 1 && data.palette.some((c) => c.id === colorId);
}

/**
 * Drops the items that use a colour, except as many as are needed to keep `min` items: those switch to
 * the replacement colour instead.
 */
function withoutColour<T extends { colorId: string }>(items: readonly T[], colorId: string, min: number, replacement: string): T[] {
  let keepUsing = Math.max(0, min - items.filter((i) => i.colorId !== colorId).length);
  const out: T[] = [];
  for (const item of items) {
    if (item.colorId !== colorId) out.push(item);
    else if (keepUsing > 0) {
      keepUsing--;
      out.push({ ...item, colorId: replacement });
    }
  }
  return out;
}

/**
 * Removes a palette colour together with the points and stops that use it. Where that would leave fewer
 * than two points or two stops, the remaining ones switch to the closest other colour instead.
 */
export function removeColour(data: SunsetData, colorId: string): SunsetData {
  const removed = data.palette.find((c) => c.id === colorId);
  if (!removed || !canRemoveColour(data, colorId)) return data;
  const palette = data.palette.filter((c) => c.id !== colorId);
  const replacement = nearestColour(palette, removed.color).id;
  return {
    palette,
    points: withoutColour(data.points, colorId, MIN_POINTS, replacement),
    stops: withoutColour(data.stops, colorId, MIN_STOPS, replacement),
    shape: data.shape.backgroundId === colorId ? { ...data.shape, backgroundId: replacement } : data.shape,
  };
}

/** Moves a point or changes its spread. Values are kept in range. */
export function updatePoint(data: SunsetData, id: string, change: Partial<Pick<SunsetPoint, 'x' | 'y' | 'spread'>>): SunsetData {
  let changed = false;
  const points = data.points.map((p) => {
    if (p.id !== id) return p;
    const next = {
      ...p,
      x: change.x === undefined ? p.x : clamp(change.x, 0, 1),
      y: change.y === undefined ? p.y : clamp(change.y, 0, 1),
      spread: change.spread === undefined ? p.spread : clamp(change.spread, SPREAD_MIN, SPREAD_MAX),
    };
    if (next.x === p.x && next.y === p.y && next.spread === p.spread) return p;
    changed = true;
    return next;
  });
  return changed ? { ...data, points } : data;
}

/** Changes one palette colour (every point and stop using it follows). */
export function setColour(data: SunsetData, colorId: string, color: Oklch): SunsetData {
  const current = data.palette.find((c) => c.id === colorId);
  if (!current || JSON.stringify(current.color) === JSON.stringify(color)) return data;
  return { ...data, palette: data.palette.map((c) => (c.id === colorId ? { ...c, color } : c)) };
}

/** Sets every free colour of the palette at once, in order (same length as the palette). */
export function setPaletteColours(data: SunsetData, colors: readonly Oklch[]): SunsetData {
  let changed = false;
  const palette = data.palette.map((c, i) => {
    const next = colors[i];
    if (!next || JSON.stringify(next) === JSON.stringify(c.color)) return c;
    changed = true;
    return { ...c, color: next };
  });
  return changed ? { ...data, palette } : data;
}

/** The middle of the widest gap between neighbouring stops (or an end, if that gap is wider). */
export function widestGap(stops: readonly Pick<SunsetStop, 'position'>[]): number {
  const sorted = [...stops.map((s) => s.position)].sort((a, b) => a - b);
  if (sorted.length === 0) return 0.5;
  let best = { size: sorted[0], at: 0 };
  const end = 1 - sorted[sorted.length - 1];
  if (end > best.size) best = { size: end, at: 1 };
  for (let i = 0; i + 1 < sorted.length; i++) {
    const size = sorted[i + 1] - sorted[i];
    if (size > best.size) best = { size, at: (sorted[i] + sorted[i + 1]) / 2 };
  }
  return tidy(best.at);
}

/**
 * Puts a whole new list of colours on the palette (from a picture or a saved palette). Locked colours stay
 * where they are; the free ones take the new colour at the same place in the list (so applying a palette
 * saved from this design gives the same colours back). Extra colours are added, each with a new point in
 * the emptiest spot and a new stop in the widest gap; free colours left over are removed, and their points
 * and stops take the remaining colours in turn.
 */
export function applyColours(data: SunsetData, incoming: readonly Oklch[], lockedIds: ReadonlySet<string>, ratio: Ratio): SunsetData {
  if (incoming.length === 0) return data;
  const palette: PaletteColour[] = [];
  const added: string[] = [];
  const slots = Math.min(MAX_COLOURS, Math.max(data.palette.length, incoming.length));
  for (let i = 0; i < slots; i++) {
    const entry = data.palette[i];
    if (entry && lockedIds.has(entry.id)) palette.push(entry);
    else if (entry && i < incoming.length) palette.push({ id: entry.id, color: incoming[i] });
    else if (!entry) {
      const id = nextId('c', [...data.palette.map((c) => c.id), ...palette.map((c) => c.id)]);
      palette.push({ id, color: incoming[i] });
      added.push(id);
    }
  }
  const ids = new Set(palette.map((c) => c.id));
  let points: SunsetPoint[] = data.points.map((p, i) => (ids.has(p.colorId) ? p : { ...p, colorId: palette[i % palette.length].id }));
  let stops: SunsetStop[] = data.stops.map((s, i) => (ids.has(s.colorId) ? s : { ...s, colorId: palette[i % palette.length].id }));
  for (const colorId of added) {
    if (points.length < MAX_POINTS) {
      const spot = emptiestSpot(points, ratio);
      points = [...points, { id: nextId('p', points.map((p) => p.id)), x: spot.x, y: spot.y, spread: 1, colorId }];
    }
    if (stops.length < MAX_STOPS) {
      stops = sortStops([...stops, { id: nextId('s', stops.map((s) => s.id)), position: widestGap(stops), colorId, opacity: 1 }]);
    }
  }
  const shape = ids.has(data.shape.backgroundId) ? data.shape : { ...data.shape, backgroundId: palette[0].id };
  return { palette, points, stops, shape };
}

// ---------- Gradient stops ----------

/**
 * Adds a stop at a position. Without a colour id it takes the colour the bar already has there, as a
 * palette colour of its own while the palette has room (else the closest palette colour). Null when
 * there are already 32 stops.
 */
export function addStop(data: SunsetData, position: number, colorId?: string): { data: SunsetData; stopId: string } | null {
  if (!canAddStop(data)) return null;
  const at = tidy(position);
  let palette = data.palette;
  let useId = colorId && palette.some((c) => c.id === colorId) ? colorId : undefined;
  if (!useId) ({ palette, colorId: useId } = colourFor(palette, colourOnBar(data, at)));
  // A new stop between two others takes their opacity, so a fade stays a fade.
  const before = [...data.stops].reverse().find((s) => s.position <= at);
  const after = data.stops.find((s) => s.position >= at);
  const opacity = before && after ? Math.round(((before.opacity + after.opacity) / 2) * 100) / 100 : (before ?? after)?.opacity ?? 1;
  const stopId = nextId('s', data.stops.map((s) => s.id));
  const stops = sortStops([...data.stops, { id: stopId, position: at, colorId: useId, opacity }]);
  return { data: { ...data, palette, stops }, stopId };
}

/** Changes one stop: its place on the bar, its opacity or the palette colour it uses. */
export function updateStop(data: SunsetData, id: string, change: Partial<Pick<SunsetStop, 'position' | 'opacity' | 'colorId'>>): SunsetData {
  let changed = false;
  const stops = data.stops.map((s) => {
    if (s.id !== id) return s;
    const next = {
      ...s,
      position: change.position === undefined ? s.position : tidy(change.position),
      opacity: change.opacity === undefined ? s.opacity : Math.round(clamp(change.opacity, 0, 1) * 1000) / 1000,
      colorId: change.colorId !== undefined && data.palette.some((c) => c.id === change.colorId) ? change.colorId : s.colorId,
    };
    if (next.position === s.position && next.opacity === s.opacity && next.colorId === s.colorId) return s;
    changed = true;
    return next;
  });
  if (!changed) return data;
  const previous = data.stops.find((s) => s.id === id)!.colorId;
  return dropUnused({ ...data, stops: sortStops(stops) }, [previous]);
}

/** Removes a stop, and its colour when nothing else uses it. Never goes below two stops. */
export function removeStop(data: SunsetData, id: string): SunsetData {
  const stop = data.stops.find((s) => s.id === id);
  if (!stop || !canRemoveStop(data)) return data;
  return dropUnused({ ...data, stops: data.stops.filter((s) => s.id !== id) }, [stop.colorId]);
}

/** Spreads the stops evenly from one end of the bar to the other, keeping their order. */
export function evenSpacing(data: SunsetData): SunsetData {
  const n = data.stops.length;
  const stops = data.stops.map((s, i) => ({ ...s, position: tidy(i / (n - 1)) }));
  return stops.every((s, i) => s.position === data.stops[i].position) ? data : { ...data, stops };
}

/** Flips the gradient end to end. */
export function reverseStops(data: SunsetData): SunsetData {
  const stops = sortStops(data.stops.map((s) => ({ ...s, position: tidy(1 - s.position) })).reverse());
  return { ...data, stops };
}

// ---------- Soft shape ----------

const clampShape = (v: number) => Math.round(clamp(v, SHAPE_MIN, SHAPE_MAX) * 1000) / 1000;

export const canAddShapeDot = (data: SunsetData) => data.shape.dots.length < MAX_SHAPE_POINTS;
export const canRemoveShapeDot = (data: SunsetData) => data.shape.dots.length > MIN_SHAPE_POINTS;

/** Moves one outline dot. It may go a little past the canvas edge. */
export function moveShapeDot(data: SunsetData, id: string, spot: { x: number; y: number }): SunsetData {
  let changed = false;
  const dots = data.shape.dots.map((d) => {
    if (d.id !== id) return d;
    const next = { ...d, x: clampShape(spot.x), y: clampShape(spot.y) };
    if (next.x === d.x && next.y === d.y) return d;
    changed = true;
    return next;
  });
  return changed ? { ...data, shape: { ...data.shape, dots } } : data;
}

/** Moves the whole outline. The move is cut short where a dot would leave the allowed area, so the shape keeps its form. */
export function moveShape(data: SunsetData, dx: number, dy: number): SunsetData {
  const xs = data.shape.dots.map((d) => d.x);
  const ys = data.shape.dots.map((d) => d.y);
  const mx = clamp(dx, SHAPE_MIN - Math.min(...xs), SHAPE_MAX - Math.max(...xs));
  const my = clamp(dy, SHAPE_MIN - Math.min(...ys), SHAPE_MAX - Math.max(...ys));
  if (Math.abs(mx) < 1e-6 && Math.abs(my) < 1e-6) return data;
  const dots = data.shape.dots.map((d) => ({ ...d, x: clampShape(d.x + mx), y: clampShape(d.y + my) }));
  return { ...data, shape: { ...data.shape, dots } };
}

/** Adds an outline dot at a spot, on the part of the outline nearest to it. Null when there are already 16. */
export function addShapeDot(data: SunsetData, spot: { x: number; y: number }, ratio: Ratio): { data: SunsetData; dotId: string } | null {
  if (!canAddShapeDot(data)) return null;
  const at = insertIndex(data.shape.dots, spot, ratio);
  const dotId = nextId('o', data.shape.dots.map((d) => d.id));
  const dots = [...data.shape.dots];
  dots.splice(at, 0, { id: dotId, x: clampShape(spot.x), y: clampShape(spot.y) });
  return { data: { ...data, shape: { ...data.shape, dots } }, dotId };
}

/** Removes an outline dot. Never goes below four. */
export function removeShapeDot(data: SunsetData, id: string): SunsetData {
  if (!canRemoveShapeDot(data) || !data.shape.dots.some((d) => d.id === id)) return data;
  return { ...data, shape: { ...data.shape, dots: data.shape.dots.filter((d) => d.id !== id) } };
}

/** Puts a palette colour behind the shape. The colour it replaces goes when nothing else uses it. */
export function setBackground(data: SunsetData, colorId: string): SunsetData {
  if (data.shape.backgroundId === colorId || !data.palette.some((c) => c.id === colorId)) return data;
  const previous = data.shape.backgroundId;
  return dropUnused({ ...data, shape: { ...data.shape, backgroundId: colorId } }, [previous]);
}

// ---------- Sections ----------

/**
 * Lock keys for a section's own items: palette colours for "colours"; points and Soft shape's outline for
 * "shape".
 */
export function sectionLockKeys(sectionId: string, data: SunsetData, keys: { colour: (id: string) => string; point: (id: string) => string }): string[] {
  if (sectionId === 'colours') return data.palette.map((c) => keys.colour(c.id));
  if (sectionId === 'shape') return [...data.points.map((p) => keys.point(p.id)), OUTLINE_LOCK];
  return [];
}

/**
 * The data after "Reset" on a section: colours go back to Sunset's palette with evenly spaced stops,
 * shape puts the points back in the starting layout.
 */
export function resetSectionData(sectionId: string, data: SunsetData, ratio: Ratio): SunsetData {
  const fresh = defaultData();
  if (sectionId === 'colours') {
    const recoloured = applyColours(data, fresh.palette.map((c) => c.color), new Set(), ratio);
    return { ...recoloured, stops: stopsFromPalette(recoloured.palette) };
  }
  if (sectionId === 'shape') {
    return {
      ...data,
      points: data.points.map((p, i) => {
        const place = DEFAULT_LAYOUT[i];
        return place ? { ...p, x: place.x, y: place.y, spread: 1 } : { ...p, spread: 1 };
      }),
      shape: { ...data.shape, dots: defaultDots() },
    };
  }
  return data;
}
