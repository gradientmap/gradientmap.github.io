import { describe, expect, it } from 'vitest';
import { TEST_GENERATORS, testFlow, testScene, testSettings } from '../testing/scenes.ts';
import { STARTER_EFFECTS } from './effects.ts';
import { checkWebGL2, WEBGL2_MISSING_MESSAGE } from './gl.ts';
import { frameInfo, stackMargin } from './renderer.ts';
import { effectShader, generatorShader, outputShader, VERTEX_SHADER } from './shader.ts';

// Compiling and running shaders needs a GPU: that is checked by the browser self-test (dev/engine.html).
const allShaders = (linear: boolean) => [
  ...TEST_GENERATORS.map((g) => generatorShader(g, linear)),
  ...STARTER_EFFECTS.flatMap((e) => e.passes.map((p) => effectShader(p, linear))),
  outputShader(linear),
];

const sources = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('shaders', () => {
  it('are WebGL2 shaders at high precision', () => {
    for (const linear of [true, false]) {
      for (const source of allShaders(linear)) {
        expect(source.startsWith('#version 300 es\n')).toBe(true);
        expect(source).toContain('precision highp float;');
        expect(source).toContain('precision highp int;');
        expect(source).toContain('void main()');
      }
    }
    expect(VERTEX_SHADER.startsWith('#version 300 es\n')).toBe(true);
  });

  it('never use fract(sin(...)) hashes anywhere in the code (engine rule 6)', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    const offenders = Object.entries(sources)
      .filter(([, s]) => /fract\s*\(\s*sin\s*\(/.test(s))
      .map(([f]) => f);
    expect(offenders).toEqual([]);
  });

  it('gradient-map generators get the lookup table, direct ones do not', () => {
    for (const g of TEST_GENERATORS) expect(generatorShader(g, true).includes('u_gradientMap')).toBe(g.kind === 'map');
  });
});

describe('effects stack', () => {
  it('effect settings join a tool settings definition', () => {
    expect(testSettings.get('grainAmount')?.kind).toBe('number');
    expect(testSettings.get('blur')?.kind).toBe('toggle');
  });

  it('only switched-on effects count, and margins grow with the picture size', () => {
    const off = testScene(testFlow, 1, { grain: false, blur: false });
    expect(stackMargin(off, frameInfo(off, 1000, 1000))).toBe(0);
    const blurred = testScene(testFlow, 1, { blur: true, blurAmount: 0.5 });
    const small = stackMargin(blurred, frameInfo(blurred, 500, 600));
    const big = stackMargin(blurred, frameInfo(blurred, 4000, 4800));
    expect(small).toBeGreaterThan(0);
    expect(Math.abs(big - small * 8)).toBeLessThanOrEqual(16);
  });
});

describe('WebGL2 check', () => {
  it('explains clearly when WebGL2 is missing', () => {
    const noGl = { getContext: () => null } as unknown as HTMLCanvasElement;
    expect(checkWebGL2(() => noGl)).toEqual({ ok: false, message: WEBGL2_MISSING_MESSAGE });
    const broken = {
      getContext: () => {
        throw new Error('no');
      },
    } as unknown as HTMLCanvasElement;
    expect(checkWebGL2(() => broken).ok).toBe(false);
  });
});
