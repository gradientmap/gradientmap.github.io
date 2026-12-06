import { describe, expect, it } from 'vitest';
import { createDoubleTap, insidePolygon, nudgeSpot, spotInBox, spreadFromDistance } from './geometry.ts';

describe('on-canvas handle maths', () => {
  const box = { left: 100, top: 50, width: 400, height: 500 };

  it('turns a pointer position into 0–1 on the canvas, kept inside', () => {
    expect(spotInBox(300, 300, box)).toEqual({ x: 0.5, y: 0.5 });
    expect(spotInBox(0, 900, box)).toEqual({ x: 0, y: 1 });
  });

  it('moves with the arrow keys by 1%, or 5% with Shift, and ignores other keys', () => {
    expect(nudgeSpot({ x: 0.5, y: 0.5 }, 'ArrowRight', false)).toEqual({ x: 0.51, y: 0.5 });
    expect(nudgeSpot({ x: 0.5, y: 0.5 }, 'ArrowUp', true)).toEqual({ x: 0.5, y: 0.45 });
    expect(nudgeSpot({ x: 0.995, y: 0 }, 'ArrowRight', false)).toEqual({ x: 1, y: 0 });
    expect(nudgeSpot({ x: 0.5, y: 0.5 }, 'a', false)).toBeNull();
  });

  it('works out spread from the ring knob distance, in range', () => {
    // Shorter side 400 px, ring 0.2 units at spread 1 → 80 px.
    expect(spreadFromDistance(80, 400, 0.2, 0.25, 3)).toBe(1);
    expect(spreadFromDistance(160, 400, 0.2, 0.25, 3)).toBe(2);
    expect(spreadFromDistance(2, 400, 0.2, 0.25, 3)).toBe(0.25);
    expect(spreadFromDistance(9999, 400, 0.2, 0.25, 3)).toBe(3);
  });

  it('spots a double tap: quick and close together', () => {
    const tap = createDoubleTap(400, 24);
    expect(tap.press(1000, 10, 10)).toBe(false);
    expect(tap.press(1300, 20, 15)).toBe(true);
    // A third tap starts over.
    expect(tap.press(1400, 20, 15)).toBe(false);
    expect(tap.press(2000, 20, 15)).toBe(false);
    expect(tap.press(2100, 90, 15)).toBe(false);
  });

  it('tells inside from outside a closed outline, with holes where it crosses itself', () => {
    const square = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0.2, y: 0.8 },
    ];
    expect(insidePolygon(square, { x: 0.5, y: 0.5 })).toBe(true);
    expect(insidePolygon(square, { x: 0.9, y: 0.5 })).toBe(false);
    const bowtie = [square[0], square[2], square[1], square[3]];
    // The crossed outline has a left and a right lobe; above the crossing is outside.
    expect(insidePolygon(bowtie, { x: 0.3, y: 0.5 })).toBe(true);
    expect(insidePolygon(bowtie, { x: 0.5, y: 0.3 })).toBe(false);
  });
});
