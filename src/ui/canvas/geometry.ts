/**
 * Maths for on-canvas handles, kept free of React so it can be tested in Node. Positions are 0–1 across
 * the canvas (top left origin); distances in "units" are measured so the shorter side is 1 (engine rule 2).
 */

export interface Spot {
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** A pointer position as 0–1 inside the box, kept on the canvas. */
export function spotInBox(clientX: number, clientY: number, box: Box): Spot {
  return { x: clamp01((clientX - box.left) / box.width), y: clamp01((clientY - box.top) / box.height) };
}

/** Arrow keys move a handle by 1% of the canvas, or 5% with Shift. Null for any other key. */
export function nudgeSpot(spot: Spot, key: string, big: boolean): Spot | null {
  const step = big ? 0.05 : 0.01;
  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const move = moves[key];
  if (!move) return null;
  // Round to the step grid so repeated presses land on tidy percentages.
  const snap = (v: number) => Math.round(v * 1000) / 1000;
  return { x: clamp01(snap(spot.x + move[0])), y: clamp01(snap(spot.y + move[1])) };
}

/**
 * Spread from the distance between the handle's centre and the ring knob being dragged. `ringUnit` is the
 * ring radius at spread 1, in units (shorter side = 1); `shortSide` is the canvas's shorter side in pixels.
 */
export function spreadFromDistance(distancePx: number, shortSide: number, ringUnit: number, min: number, max: number): number {
  const spread = distancePx / Math.max(1e-6, shortSide * ringUnit);
  return Math.min(max, Math.max(min, Math.round(spread * 100) / 100));
}

/**
 * Spots a double tap or double click: two presses within `ms` milliseconds and `px` pixels of each other.
 * Works the same for mouse, pen and touch (phones do not always send "dblclick" for a double tap).
 */
export function createDoubleTap(ms = 400, px = 24) {
  let last: { time: number; x: number; y: number } | null = null;
  return {
    /** Records a press; true when it completes a double tap. */
    press(time: number, x: number, y: number): boolean {
      const double = last !== null && time - last.time <= ms && Math.hypot(x - last.x, y - last.y) <= px;
      last = double ? null : { time, x, y };
      return double;
    },
    reset() {
      last = null;
    },
  };
}

/** True when a spot lies inside a closed polygon (even-odd rule, so a shape that crosses itself has holes). */
export function insidePolygon(polygon: readonly Spot[], spot: Spot): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > spot.y !== b.y > spot.y && spot.x < ((b.x - a.x) * (spot.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
