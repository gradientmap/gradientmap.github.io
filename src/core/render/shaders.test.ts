import { describe, expect, it } from 'vitest';
import { TEST_GENERATORS, testFlow, testScene, testSettings, type TestValues } from '../testing/scenes.ts';
import { EFFECTS } from './effects.ts';
import { checkWebGL2, WEBGL2_MISSING_MESSAGE } from './gl.ts';
import { frameInfo, stackMargin } from './renderer.ts';
import { effectShader, generatorShader, outputShader, VERTEX_SHADER } from './shader.ts';

// Compiling and running shaders needs a GPU: that is checked by the browser self-test (dev/engine.html).
const allShaders = (linear: boolean) => [
  ...TEST_GENERATORS.map((g) => generatorShader(g, linear)),
  ...EFFECTS.flatMap((e) => e.passes.map((p) => effectShader(p, linear))),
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

describe('effects', () => {
  const enabled = (settings: Partial<TestValues>) => {
    const scene = testScene(testFlow, 1, settings);
    return (scene.effects ?? []).filter((e) => e.enabled(scene.input.settings)).map((e) => e.id);
  };

  it('draw in stack order: colour, blur, background grain, halftone, vignette, grain', () => {
    expect(EFFECTS.map((e) => e.id)).toEqual(['adjust', 'iridescence', 'blur', 'grain-background', 'halftone', 'vignette', 'grain']);
  });

  it('are off by default except grain, and adjustments only run when moved', () => {
    expect(enabled({})).toEqual(['grain']);
    expect(enabled({ adjustHue: 20 })).toEqual(['adjust', 'grain']);
    expect(enabled({ iridescence: true, iridescenceStrength: 0 })).toEqual(['grain']);
  });

  it('grain covering the background is drawn under the halftone, and only once', () => {
    expect(enabled({ halftone: true, grainScope: 'background' })).toEqual(['grain-background', 'halftone']);
    expect(enabled({ halftone: true, grainScope: 'image' })).toEqual(['halftone', 'grain']);
  });

  it('halftone and iridescence read neighbours, with margins that grow with the picture', () => {
    for (const settings of [{ halftone: true, grain: false }, { iridescence: true, grain: false }] as Partial<TestValues>[]) {
      const scene = testScene(testFlow, 1, settings);
      const small = stackMargin(scene, frameInfo(scene, 500, 600));
      const big = stackMargin(scene, frameInfo(scene, 4000, 4800));
      expect(small).toBeGreaterThan(0);
      expect(big).toBeGreaterThan(small * 6);
    }
  });

  it('never use GPU derivatives, which differ between GPUs and across tile joins (engine rule 6)', () => {
    const derivative = new RegExp(String.raw`\b(fwidth|dFdx|dFdy)\s*\(`);
    for (const e of EFFECTS) for (const p of e.passes) expect(p.glsl).not.toMatch(derivative);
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
