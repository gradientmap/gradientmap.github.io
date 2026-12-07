/**
 * Shuffle for Sunset's own data: palette colours (scope "colours") and point positions and spreads
 * (scope "shape"); "all" does both. Locked colours and points are never changed (engine rule 3 and
 * docs/sunset-spec.md section 5). Settings are shuffled by the shared shuffle in src/core.
 *
 * `amount` goes from a nudge (near 0: small moves around the current design) to wild (1: fresh values).
 * The colour mode (core/shuffle.ts) picks how the palette changes: new colours in a harmony and mood, the
 * same colours in a new order (a nudge swaps just two), or every hue turned together.
 */
import type { Ratio } from '../../core/design.ts';
import { generatePalette, lerpOklch, reorderPalette, shiftHues, type Harmony } from '../../core/palette.ts';
import { DEFAULT_COLOUR_SHUFFLE, type ColourShuffle, type DataShuffleOptions as CoreOptions } from '../../core/shuffle.ts';
import type { Oklch } from '../../core/color.ts';
import { colourLock, pointLock, SPREAD_MAX, SPREAD_MIN, type SunsetData, type SunsetPoint } from './design.ts';
import { ratioUnits } from './edit.ts';

/** The core options; the colour mode may be left out (new colours in any harmony). */
export type DataShuffleOptions = Omit<CoreOptions, 'colours'> & { readonly colours?: ColourShuffle };

const HARMONIES: readonly Harmony[] = ['similar', 'opposite', 'triadic', 'random'];

/** New palette colours for the free (unlocked) colours, in the chosen colour mode. */
function shuffleColours(colors: readonly Oklch[], locked: readonly boolean[], mode: ColourShuffle, random: () => number, amount: number): Oklch[] {
  const free = locked.map((l, i) => (l ? -1 : i)).filter((i) => i >= 0);
  switch (mode.mode) {
    case 'reorder': {
      if (free.length < 2) return [...colors];
      // A nudge swaps two colours; stronger shuffles mix the whole order.
      if (amount < 0.35) {
        const a = free[Math.floor(random() * free.length)];
        const others = free.filter((i) => i !== a);
        const b = others[Math.floor(random() * others.length)];
        const out = [...colors];
        [out[a], out[b]] = [out[b], out[a]];
        return out;
      }
      return reorderPalette(colors, locked, random);
    }
    case 'shift': {
      // At least 12° so something visibly changes; up to half the colour wheel when wild.
      const size = 12 + (180 - 12) * amount * random();
      return shiftHues(colors, locked, random() < 0.5 ? -size : size);
    }
    case 'new': {
      const harmony = mode.harmony === 'any' ? HARMONIES[Math.floor(random() * HARMONIES.length)] : mode.harmony;
      const target = generatePalette({ colors, locked, harmony, mood: mode.mood, random });
      return colors.map((c, i) => (locked[i] ? c : lerpOklch(c, target[i], amount)));
    }
  }
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** New spots for the free points, kept apart from each other and from the locked points. */
function scatter(points: readonly SunsetPoint[], free: ReadonlySet<string>, random: () => number, ratio: Ratio) {
  const [w, h] = ratioUnits(ratio);
  const placed = points.filter((p) => !free.has(p.id)).map((p) => ({ x: p.x, y: p.y }));
  const spots = new Map<string, { x: number; y: number }>();
  for (const p of points) {
    if (!free.has(p.id)) continue;
    let spot = { x: 0.5, y: 0.5 };
    for (let attempt = 0; attempt < 40; attempt++) {
      spot = { x: lerp(0.08, 0.92, random()), y: lerp(0.08, 0.92, random()) };
      if (placed.every((q) => Math.hypot((q.x - spot.x) * w, (q.y - spot.y) * h) > 0.3)) break;
    }
    placed.push(spot);
    spots.set(p.id, spot);
  }
  return spots;
}

export function shuffleSunsetData(data: SunsetData, options: DataShuffleOptions): SunsetData {
  const { scope, locks, random, ratio } = options;
  const amount = Math.min(1, Math.max(0, options.amount));
  if (amount === 0) return data;
  let { palette, points } = data;

  if (scope === 'all' || scope === 'colours') {
    const locked = palette.map((c) => locks.includes(colourLock(c.id)));
    if (locked.some((l) => !l)) {
      const next = shuffleColours(palette.map((c) => c.color), locked, options.colours ?? DEFAULT_COLOUR_SHUFFLE, random, amount);
      palette = palette.map((c, i) => (locked[i] ? c : { ...c, color: next[i] }));
    }
  }

  if (scope === 'all' || scope === 'shape') {
    const free = new Set(points.filter((p) => !locks.includes(pointLock(p.id))).map((p) => p.id));
    if (free.size > 0) {
      const spots = scatter(points, free, random, ratio);
      points = points.map((p) => {
        const spot = spots.get(p.id);
        if (!spot) return p;
        const spread = lerp(0.6, 1.8, random());
        return {
          ...p,
          x: lerp(p.x, spot.x, amount),
          y: lerp(p.y, spot.y, amount),
          spread: Math.min(SPREAD_MAX, Math.max(SPREAD_MIN, lerp(p.spread, spread, amount))),
        };
      });
    }
  }

  return palette === data.palette && points === data.points ? data : { ...data, palette, points };
}
