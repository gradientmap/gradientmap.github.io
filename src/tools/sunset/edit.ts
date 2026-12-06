/**
 * Changes to Sunset's palette and points. Pure functions: each takes the data and returns new data (or
 * the same object when nothing changes, so the store makes no undo step). The interface calls them
 * through the store, so every change is undoable (engine rule 3).
 */
import type { Oklch } from '../../core/color.ts';
import type { Ratio } from '../../core/design.ts';
import {
  DEFAULT_LAYOUT,
  defaultData,
  MAX_COLOURS,
  MAX_POINTS,
  MIN_POINTS,
  resolvePoints,
  SPREAD_MAX,
  SPREAD_MIN,
  type PaletteColour,
  type SunsetData,
  type SunsetPoint,
} from './design.ts';
import { softCellsColorAt } from './freeform/points.ts';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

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

/** The colour the gradient already has at a spot. */
export function colourAt(data: SunsetData, spot: { x: number; y: number }, softness: number, ratio: Ratio): Oklch {
  return softCellsColorAt(spot, resolvePoints(data), softness, ratioUnits(ratio));
}

const labDistance = (a: Oklch, b: Oklch) => {
  const ha = (a.h * Math.PI) / 180;
  const hb = (b.h * Math.PI) / 180;
  return Math.hypot(a.l - b.l, a.c * Math.cos(ha) - b.c * Math.cos(hb), a.c * Math.sin(ha) - b.c * Math.sin(hb));
};

export const canAddPoint = (data: SunsetData) => data.points.length < MAX_POINTS;
export const canRemovePoint = (data: SunsetData) => data.points.length > MIN_POINTS;

/**
 * Adds a point at a spot with the given colour. It gets a palette colour of its own while the palette
 * has room; when it is full, the point uses the closest palette colour. Null when there are already 8 points.
 */
export function addPoint(data: SunsetData, spot: { x: number; y: number }, color: Oklch): { data: SunsetData; pointId: string } | null {
  if (!canAddPoint(data)) return null;
  let palette = data.palette;
  let colorId: string;
  if (palette.length < MAX_COLOURS) {
    colorId = nextId('c', palette.map((c) => c.id));
    palette = [...palette, { id: colorId, color }];
  } else {
    colorId = palette.reduce((best, c) => (labDistance(c.color, color) < labDistance(best.color, color) ? c : best)).id;
  }
  const pointId = nextId('p', data.points.map((p) => p.id));
  const point: SunsetPoint = { id: pointId, x: clamp(spot.x, 0, 1), y: clamp(spot.y, 0, 1), spread: 1, colorId };
  return { data: { palette, points: [...data.points, point] }, pointId };
}

/** Removes palette colours that no point uses any more (the palette always keeps at least one). */
function dropUnused(palette: readonly PaletteColour[], points: readonly SunsetPoint[], only: readonly string[]): readonly PaletteColour[] {
  const used = new Set(points.map((p) => p.colorId));
  const kept = palette.filter((c) => used.has(c.id) || !only.includes(c.id));
  return kept.length > 0 ? kept : palette.slice(0, 1);
}

/** Removes a point, and its colour when no other point uses it. Never goes below two points. */
export function removePoint(data: SunsetData, id: string): SunsetData {
  const point = data.points.find((p) => p.id === id);
  if (!point || !canRemovePoint(data)) return data;
  const points = data.points.filter((p) => p.id !== id);
  return { palette: dropUnused(data.palette, points, [point.colorId]), points };
}

/** True when a palette colour can be removed: at least one colour and two points must stay. */
export function canRemoveColour(data: SunsetData, colorId: string): boolean {
  if (data.palette.length <= 1 || !data.palette.some((c) => c.id === colorId)) return false;
  return data.points.filter((p) => p.colorId !== colorId).length >= MIN_POINTS;
}

/** Removes a palette colour together with the points that use it. */
export function removeColour(data: SunsetData, colorId: string): SunsetData {
  if (!canRemoveColour(data, colorId)) return data;
  return { palette: data.palette.filter((c) => c.id !== colorId), points: data.points.filter((p) => p.colorId !== colorId) };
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

/** Changes one palette colour (every point using it follows). */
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

/**
 * Puts a whole new list of colours on the palette (from a picture or a saved palette). Locked colours stay
 * where they are; the free ones take the new colour at the same place in the list (so applying a palette
 * saved from this design gives the same colours back). Extra colours are added, each with a new point in
 * the emptiest spot; free colours left over are removed and their points take the remaining colours in turn.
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
  for (const colorId of added) {
    if (points.length >= MAX_POINTS) break;
    const spot = emptiestSpot(points, ratio);
    points = [...points, { id: nextId('p', points.map((p) => p.id)), x: spot.x, y: spot.y, spread: 1, colorId }];
  }
  return { palette, points };
}

/** Lock keys for a section's own items: palette colours for "colours", points for "shape". */
export function sectionLockKeys(sectionId: string, data: SunsetData, keys: { colour: (id: string) => string; point: (id: string) => string }): string[] {
  if (sectionId === 'colours') return data.palette.map((c) => keys.colour(c.id));
  if (sectionId === 'shape') return data.points.map((p) => keys.point(p.id));
  return [];
}

/** The data after "Reset" on a section: colours go back to Sunset's palette, shape to the starting layout. */
export function resetSectionData(sectionId: string, data: SunsetData, ratio: Ratio): SunsetData {
  const fresh = defaultData();
  if (sectionId === 'colours') return applyColours(data, fresh.palette.map((c) => c.color), new Set(), ratio);
  if (sectionId === 'shape') {
    return {
      ...data,
      points: data.points.map((p, i) => {
        const place = DEFAULT_LAYOUT[i];
        return place ? { ...p, x: place.x, y: place.y, spread: 1 } : { ...p, spread: 1 };
      }),
    };
  }
  return data;
}

