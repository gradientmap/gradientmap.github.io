/**
 * Shuffle for Sunset's own data: palette colours (scope "colours"), and point positions and spreads plus
 * Soft shape's outline (scope "shape"); "all" does both. Locked colours, points and the locked outline
 * are never changed (engine rule 3 and docs/sunset-spec.md section 5). Settings are shuffled by the shared shuffle in src/core.
 *
 * `amount` goes from a nudge (near 0: small moves around the current design) to wild (1: fresh values).
 */
import type { Ratio } from '../../core/design.ts';
import { generatePalette, lerpOklch, type Harmony } from '../../core/palette.ts';
import { colourLock, OUTLINE_LOCK, pointLock, SPREAD_MAX, SPREAD_MIN, type ShapeDot, type SunsetData, type SunsetPoint } from './design.ts';
import { ratioUnits } from './edit.ts';

export interface DataShuffleOptions {
  readonly scope: string;
  readonly locks: readonly string[];
  readonly random: () => number;
  readonly amount: number;
  readonly ratio: Ratio;
}

const HARMONIES: readonly Harmony[] = ['similar', 'opposite', 'triadic', 'random'];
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
      const harmony = HARMONIES[Math.floor(random() * HARMONIES.length)];
      const target = generatePalette({ colors: palette.map((c) => c.color), locked, harmony, random });
      palette = palette.map((c, i) => (locked[i] ? c : { ...c, color: lerpOklch(c.color, target[i], amount) }));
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

  let shape = data.shape;
  if ((scope === 'all' || scope === 'shape') && !locks.includes(OUTLINE_LOCK)) {
    const target = randomOutline(shape.dots, random, ratio);
    const round = (v: number) => Math.round(v * 1000) / 1000;
    shape = { ...shape, dots: shape.dots.map((d, i) => ({ ...d, x: round(lerp(d.x, target[i].x, amount)), y: round(lerp(d.y, target[i].y, amount)) })) };
  }

  return palette === data.palette && points === data.points && shape === data.shape ? data : { ...data, palette, points, shape };
}

/**
 * A fresh soft blob with as many dots as the current outline: dots round a centre at uneven distances.
 * It runs the same way round as the current outline and starts on the same side, so blending from one to
 * the other (a nudge) bends the shape instead of twisting it inside out.
 */
function randomOutline(dots: readonly ShapeDot[], random: () => number, ratio: Ratio): { x: number; y: number }[] {
  const [w, h] = ratioUnits(ratio);
  const n = dots.length;
  const cx = dots.reduce((s, d) => s + d.x, 0) / n;
  const cy = dots.reduce((s, d) => s + d.y, 0) / n;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = dots[i];
    const b = dots[(i + 1) % n];
    area += (a.x * w) * (b.y * h) - (b.x * w) * (a.y * h);
  }
  const turn = area >= 0 ? 1 : -1;
  const start = Math.atan2((dots[0].y - cy) * h, (dots[0].x - cx) * w);
  const centre = { x: lerp(0.32, 0.68, random()), y: lerp(0.3, 0.7, random()) };
  const size = lerp(0.2, 0.34, random());
  // A stretch in a random direction, so blobs are not all round.
  const long = lerp(1, 1.9, random());
  const tilt = random() * Math.PI;
  return dots.map((_, i) => {
    const angle = start + (turn * 2 * Math.PI * i) / n;
    const r = size * lerp(0.7, 1.25, random());
    const ux = Math.cos(angle) * r;
    const uy = Math.sin(angle) * r;
    // Stretch along the tilt direction.
    const along = ux * Math.cos(tilt) + uy * Math.sin(tilt);
    const sx = ux + (long - 1) * along * Math.cos(tilt);
    const sy = uy + (long - 1) * along * Math.sin(tilt);
    return { x: centre.x + sx / w, y: centre.y + sy / h };
  });
}
