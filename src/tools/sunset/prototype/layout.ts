/**
 * Test palettes and point layouts for the temporary Freeform prototype page (step 1.1).
 * Layouts come from a seed, so "Shuffle points" gives the same layout for the same seed on every device.
 */
import { hexToOklch } from '../../../core/color.ts';
import { createRandom } from '../../../core/render/random.ts';
import type { FreeformPoint } from '../freeform/points.ts';

export interface TestPalette {
  readonly name: string;
  readonly colors: readonly string[];
}

export const TEST_PALETTES: readonly TestPalette[] = [
  { name: 'Dusk', colors: ['#2b1055', '#7597de', '#d16ba5', '#ff9a8b', '#fcd581', '#5f0f40'] },
  { name: 'Peach glow', colors: ['#ffb38a', '#ff7b89', '#ffe3c2', '#c86b98', '#f9c784', '#ff9e6d'] },
  { name: 'Neon night', colors: ['#0d0221', '#ff2a6d', '#05d9e8', '#7b2ff7', '#f5f749', '#01012b'] },
  { name: 'Pastel', colors: ['#cdb4db', '#ffc8dd', '#bde0fe', '#a2d2ff', '#fdffb6', '#caffbf'] },
  // Nearly opposite hues side by side: the hardest case for seams.
  { name: 'Opposites', colors: ['#ff3d00', '#00b8d4', '#7c4dff', '#c6ff00', '#ff4081', '#1de9b6'] },
];

/** Five points spread over the canvas, coloured from the palette. */
export function seededPoints(seed: number, palette: TestPalette, count = 5): FreeformPoint[] {
  const random = createRandom(seed);
  const points: FreeformPoint[] = [];
  for (let i = 0; i < count; i++) {
    // Keep a little distance between points, giving up after a few tries.
    let x = 0.5;
    let y = 0.5;
    for (let attempt = 0; attempt < 30; attempt++) {
      x = random.range(0.1, 0.9);
      y = random.range(0.1, 0.9);
      if (points.every((p) => Math.hypot(p.x - x, p.y - y) > 0.28)) break;
    }
    points.push({ id: `p${i}`, x, y, color: hexToOklch(palette.colors[i % palette.colors.length])!, spread: 1 });
  }
  return points;
}

export function recolor(points: readonly FreeformPoint[], palette: TestPalette): FreeformPoint[] {
  return points.map((p, i) => ({ ...p, color: hexToOklch(palette.colors[i % palette.colors.length])! }));
}
