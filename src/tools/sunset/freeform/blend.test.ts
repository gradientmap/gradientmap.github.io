import { describe, expect, it } from 'vitest';
import { hexToOklch } from '../../../core/color.ts';
import { BLEND_METHODS } from './blend.ts';
import { cellsWeights, idwWeights, invert, pointUniforms, softCellsColorAt, surfaceMatrix, surfaceWeights, toUnits, unitSize, type FreeformPoint } from './points.ts';

type P = readonly [number, number, number];
const SOFTNESS = [0, 0.25, 0.5, 1];
const methods: Record<string, (q: readonly [number, number], pts: readonly P[], softness: number) => number[]> = {
  cells: cellsWeights,
  idw: idwWeights,
  surface: (q, pts, softness) => surfaceWeights(q, pts, surfaceMatrix(pts, softness)),
};

const layout: P[] = [
  [0.2, 0.3, 1],
  [0.8, 0.25, 1.5],
  [0.5, 0.6, 0.7],
  [0.15, 0.85, 1],
  [0.85, 0.9, 2],
];

describe('Freeform blending weights', () => {
  for (const [name, weights] of Object.entries(methods)) {
    it(`${name}: weights are positive and add up to 1 everywhere`, () => {
      for (const softness of SOFTNESS) {
        for (let y = 0; y <= 1; y += 0.125) {
          for (let x = 0; x <= 1; x += 0.125) {
            const w = weights([x, y], layout, softness);
            expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
            w.forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
          }
        }
      }
    });

    it(`${name}: two equal points share the midpoint at any ratio (circles stay circles)`, () => {
      for (const size of [unitSize({ width: 1000, height: 1000, unit: 1000 }), unitSize({ width: 900, height: 1600, unit: 900 })]) {
        const a = toUnits({ x: 0.3, y: 0.3 }, size);
        const b = toUnits({ x: 0.7, y: 0.6 }, size);
        const pts: P[] = [[...a, 1], [...b, 1]];
        const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const w = weights(mid, pts, 0.5);
        expect(w[0]).toBeCloseTo(0.5, 5);
      }
    });

    it(`${name}: turning the layout by 90° gives the same weights (no stretching)`, () => {
      const turn = ([x, y, s]: P): P => [-y, x, s];
      const q: [number, number] = [0.4, 0.55];
      const before = weights(q, layout, 0.5);
      const after = weights([-q[1], q[0]], layout.map(turn), 0.5);
      before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 5));
    });

    it(`${name}: a larger spread gives a point more of the picture`, () => {
      const q: [number, number] = [0.62, 0.5];
      const small = weights(q, [[0.3, 0.5, 1], [0.9, 0.5, 1]], 0.5)[0];
      const large = weights(q, [[0.3, 0.5, 1.8], [0.9, 0.5, 1]], 0.5)[0];
      // The smooth surface only honours spread when softness is above 0; at 0.5 it must.
      expect(large).toBeGreaterThan(small);
    });
  }

  it('each point keeps (almost) its own colour where it sits, with no softness', () => {
    for (const [name, weights] of Object.entries(methods)) {
      layout.forEach(([x, y], i) => {
        const w = weights([x, y], layout, 0);
        expect(w[i], `${name} point ${i}`).toBeGreaterThan(0.9);
      });
    }
  });

  it('smooth surface copes with points in a line and with a single point', () => {
    const line: P[] = [[0.1, 0.5, 1], [0.5, 0.5, 1], [0.9, 0.5, 1]];
    const w = surfaceWeights([0.3, 0.2], line, surfaceMatrix(line, 0.3));
    expect(w.every(Number.isFinite)).toBe(true);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(surfaceWeights([0.3, 0.2], [[0.5, 0.5, 1]], surfaceMatrix([[0.5, 0.5, 1]], 0))[0]).toBeCloseTo(1, 6);
  });

  it('inverts a matrix and refuses a singular one', () => {
    const inv = invert(Float64Array.from([4, 7, 2, 6]), 2)!;
    expect(Array.from(inv).map((v) => +v.toFixed(6))).toEqual([0.6, -0.7, -0.2, 0.4]);
    expect(invert(Float64Array.from([1, 2, 2, 4]), 2)).toBeNull();
  });
});

describe('Freeform uniforms and shaders', () => {
  it('packs points, spreads and colours, and the palette range', () => {
    const points: FreeformPoint[] = [
      { id: 'a', x: 0.1, y: 0.2, spread: 9, color: hexToOklch('#ff0000')! },
      { id: 'b', x: 0.7, y: 0.9, spread: 0.5, color: hexToOklch('#202020')! },
    ];
    const u = pointUniforms(points);
    expect(u.u_count).toBe(2);
    expect(Array.from(u.u_points.slice(0, 8)).map((v) => +v.toFixed(4))).toEqual([0.1, 0.2, 3, 0, 0.7, 0.9, 0.5, 0]);
    expect(u.u_colorRange[0]).toBeCloseTo(points[1].color.l, 5);
    expect(u.u_colorRange[1]).toBeCloseTo(points[0].color.l, 5);
    expect(u.u_colorRange[2]).toBeCloseTo(points[0].color.c, 5);
  });

  it('every method is a direct-colour generator without sine hashes (engine rule 6)', () => {
    for (const m of BLEND_METHODS) {
      expect(m.kind).toBe('direct');
      expect(m.glsl).toContain('vec4 pd_generate(vec2 uv)');
      expect(m.glsl).not.toMatch(/fract\s*\(\s*sin/);
    }
  });
});

describe('Soft cells colour on the CPU', () => {
  const size: [number, number] = [1, 1.25];
  const points: FreeformPoint[] = [
    { id: 'a', x: 0.2, y: 0.2, spread: 1, color: hexToOklch('#c2187a')! },
    { id: 'b', x: 0.8, y: 0.8, spread: 1, color: hexToOklch('#ffc93c')! },
  ];

  it('gives a point its own colour where it sits, with no softness', () => {
    const at = softCellsColorAt(points[0], points, 0, size);
    expect(at.l).toBeCloseTo(points[0].color.l, 3);
    expect(at.c).toBeCloseTo(points[0].color.c, 3);
  });

  it('blends between points, staying inside the palette’s lightness', () => {
    const mid = softCellsColorAt({ x: 0.5, y: 0.5 }, points, 0.5, size);
    expect(mid.l).toBeGreaterThan(points[0].color.l);
    expect(mid.l).toBeLessThan(points[1].color.l);
  });
});
