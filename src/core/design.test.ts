import { describe, expect, it } from 'vitest';
import { hexToOklch, oklchToHex } from './color.ts';
import { defineDesignFormat, DesignFormatError } from './design.ts';
import { DEMO_V1_JSON, demoFormat, demoSettings } from './testing/demo-format.ts';

function reasonOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return error instanceof DesignFormatError ? error.reason : 'other error';
  }
  return 'no error';
}

describe('design format', () => {
  it('creates a design with defaults at the current version', () => {
    const design = demoFormat.create({ seed: 42 });
    expect(design).toMatchObject({ tool: 'demo', version: 3, seed: 42, ratio: { w: 1, h: 1 } });
    expect(design.settings).toEqual(demoSettings.defaults());
    expect(design.data.palette).toHaveLength(3);
    const random = demoFormat.create();
    expect(Number.isInteger(random.seed) && random.seed >= 0 && random.seed <= 0xffffffff).toBe(true);
  });

  it('upgrades a version 1 design step by step to the current version', () => {
    const design = demoFormat.parse(JSON.parse(DEMO_V1_JSON));
    expect(design.version).toBe(3);
    expect(design.seed).toBe(1234);
    expect(design.ratio).toEqual({ w: 4, h: 5 });
    expect(design.settings).toMatchObject({ shape: 'radial', angle: 45, grainAmount: 0.35, grainSize: 2 });
    expect(design.settings).not.toHaveProperty('grain');
    expect(design.settings.background).toEqual(demoSettings.get('background')!.default);
    expect(design.data.palette.map(oklchToHex)).toEqual(['#112233', '#ffeeddcc']);
  });

  it('does not change the stored document while upgrading', () => {
    const stored = JSON.parse(DEMO_V1_JSON);
    const copy = structuredClone(stored);
    demoFormat.parse(stored);
    expect(stored).toEqual(copy);
  });

  it('reads a current design back unchanged', () => {
    const design = { ...demoFormat.create({ seed: 7, ratio: { w: 16, h: 9 } }), data: { palette: [hexToOklch('#abcdef')!] } };
    expect(demoFormat.parse(JSON.parse(JSON.stringify(design)))).toEqual(design);
  });

  it('refuses designs it cannot open, with a reason', () => {
    expect(reasonOf(() => demoFormat.parse('hello'))).toBe('not-a-design');
    expect(reasonOf(() => demoFormat.parse([1, 2]))).toBe('not-a-design');
    expect(reasonOf(() => demoFormat.parse({ tool: 'other', version: 1 }))).toBe('other-tool');
    expect(reasonOf(() => demoFormat.parse({ tool: 'demo', version: 4 }))).toBe('newer-version');
    expect(reasonOf(() => demoFormat.parse({ tool: 'demo', version: 0 }))).toBe('damaged');
    expect(reasonOf(() => demoFormat.parse({ tool: 'demo', version: '2' }))).toBe('damaged');
    expect(() => demoFormat.parse({ tool: 'demo', version: 9 })).toThrow(/newer version of Demo/);
  });

  it('repairs broken seed, ratio and data', () => {
    const design = demoFormat.parse({ tool: 'demo', version: 3, seed: -1, ratio: { w: 0, h: 5 }, data: { palette: 'x' } });
    expect(design.seed).toBe(0xffffffff);
    expect(design.ratio).toEqual({ w: 1, h: 1 });
    expect(design.data).toEqual(demoFormat.create().data);
    expect(design.settings).toEqual(demoSettings.defaults());
  });

  it('insists on an upgrade step for every older version', () => {
    const base = { tool: 't', name: 'T', settings: demoSettings, defaultData: () => null, normalizeData: () => null };
    expect(() => defineDesignFormat({ ...base, version: 3, upgrades: { 1: (d) => d } })).toThrow(/from version 2 to 3/);
    expect(() => defineDesignFormat({ ...base, version: 0, upgrades: {} })).toThrow(/version/);
  });

  it('reports a failing upgrade step as a damaged design', () => {
    const broken = defineDesignFormat({
      tool: 't',
      name: 'T',
      version: 2,
      settings: demoSettings,
      upgrades: { 1: () => { throw new Error('boom'); } },
      defaultData: () => null,
      normalizeData: () => null,
    });
    expect(reasonOf(() => broken.parse({ tool: 't', version: 1 }))).toBe('damaged');
  });
});
