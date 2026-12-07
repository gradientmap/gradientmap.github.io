/**
 * Engine tests that need a real GPU, so they run in the browser instead of Vitest (Node has no WebGL).
 * Open dev/engine.html on the dev server to run them. They cover engine rule 12's determinism and
 * preview-versus-export tests, tiled exports and lost-context recovery.
 */
import { createProgram, createTarget } from '../render/gl.ts';
import { compareImages, downscale } from '../render/image.ts';
import { NOISE_GLSL, pcg4 } from '../render/noise.ts';
import { VERTEX_SHADER } from '../render/shader.ts';
import { runSpeedTest } from '../render/quality.ts';
import { createRenderer, type PixelImage, type Renderer } from '../render/renderer.ts';
import type { Scene } from '../render/types.ts';
import { TEST_GENERATORS, testFlow, testLinear, testScene, type TestValues } from './scenes.ts';

export interface SelfTestResult {
  readonly name: string;
  readonly passed: boolean;
  readonly detail: string;
}

type Check = (r: Renderer) => Promise<{ passed: boolean; detail: string }>;

const EVERYTHING_ON: Partial<TestValues> = { grain: true, grainAmount: 0.3, vignette: true, blur: true, blurAmount: 0.3 };
/** Every effect at once, halftone in print look (the heaviest), plus adjustments. */
const ALL_EFFECTS: Partial<TestValues> = {
  ...EVERYTHING_ON,
  blurAmount: 0.1,
  halftone: true,
  halftoneMode: 'print',
  halftoneSize: 2,
  iridescence: true,
  adjustHue: 25,
  adjustContrast: 0.2,
  grainScope: 'background',
};

const same = (a: PixelImage, b: PixelImage) => compareImages(a, b).max === 0;
const fmt = (d: { max: number; mean: number }) => `largest difference ${d.max}/255, average ${d.mean.toFixed(3)}/255`;

function freshRenderer(): Renderer {
  const canvas = document.createElement('canvas');
  return createRenderer(canvas);
}

/** Runs the shader's PCG hash on a grid of inputs and reads the raw 32-bit results back. */
function gpuHashes(size: number, seed: number): Uint32Array {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2')!;
  try {
    const program = createProgram(
      gl,
      VERTEX_SHADER,
      `#version 300 es
precision highp float;
precision highp int;
${NOISE_GLSL}
uniform uint u_seed;
out uvec4 result;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) - 8;
  result = pd_pcg4(uvec4(pd_cell(ivec3(p, 3)), u_seed));
}
`,
    );
    const target = createTarget(gl, size, size, gl.RGBA32UI);
    gl.useProgram(program.program);
    program.set({ u_seed: seed });
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, size, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = new Uint32Array(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out);
    return out;
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

const cell = (c: number) => (c + 0x40000000) >>> 0;

const checks: [string, Check][] = [
  [
    'The shader hash gives exactly the same numbers as the TypeScript copy (same image on every device)',
    async () => {
      const size = 16;
      const seed = 2654435769;
      const gpu = gpuHashes(size, seed);
      let mismatches = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const cpu = pcg4(cell(x - 8), cell(y - 8), cell(3), seed);
          for (let k = 0; k < 4; k++) if (gpu[(y * size + x) * 4 + k] !== cpu[k]) mismatches++;
        }
      }
      return { passed: mismatches === 0, detail: `${size * size * 4} values, ${mismatches} different (negative cells included)` };
    },
  ],
  [
    'Every test generator and effect compiles and draws',
    async (r) => {
      let n = 0;
      for (const g of TEST_GENERATORS) {
        await r.renderPixels(testScene(g, 1, EVERYTHING_ON), 64, 48);
        for (const halftoneMode of ['dark', 'light', 'print'])
          for (const halftoneShape of ['round', 'square', 'line']) {
            await r.renderPixels(testScene(g, 1, { ...ALL_EFFECTS, halftoneMode, halftoneShape, grainScope: n % 2 ? 'image' : 'background' }), 64, 48);
            n++;
          }
      }
      return { passed: true, detail: `${TEST_GENERATORS.length} generators with every effect, ${n} halftone combinations` };
    },
  ],
  [
    'Same seed and settings give identical pixels (also in a second, fresh context)',
    async (r) => {
      const scene = testScene(testFlow, 42, EVERYTHING_ON);
      const a = await r.renderPixels(scene, 320, 400);
      const b = await r.renderPixels(scene, 320, 400);
      const other = freshRenderer();
      const c = await other.renderPixels(scene, 320, 400);
      other.dispose();
      return { passed: same(a, b) && same(a, c), detail: `repeat: ${fmt(compareImages(a, b))}; fresh context: ${fmt(compareImages(a, c))}` };
    },
  ],
  [
    'A different seed gives a different picture',
    async (r) => {
      const a = await r.renderPixels(testScene(testFlow, 1), 160, 200);
      const b = await r.renderPixels(testScene(testFlow, 2), 160, 200);
      const d = compareImages(a, b);
      return { passed: d.mean > 2, detail: fmt(d) };
    },
  ],
  [
    'A tiled export matches drawing in one piece (blur crosses the joins)',
    async (r) => {
      const scene = testScene(testLinear, 7, EVERYTHING_ON);
      const whole = await r.renderPixels(scene, 600, 750, { maxTilePixels: 1 << 22 });
      let tiles = 0;
      const tiled = await r.renderPixels(scene, 600, 750, { maxTilePixels: 60000, onProgress: (_, total) => (tiles = total) });
      const d = compareImages(whole, tiled);
      return { passed: d.max === 0 && tiles > 3, detail: `${tiles} tiles; ${fmt(d)}` };
    },
  ],
  [
    'A tiled export matches drawing in one piece with every effect on (halftone, iridescence)',
    async (r) => {
      const scene = testScene(testFlow, 8, ALL_EFFECTS);
      const whole = await r.renderPixels(scene, 600, 750, { maxTilePixels: 1 << 22 });
      let tiles = 0;
      const tiled = await r.renderPixels(scene, 600, 750, { maxTilePixels: 60000, onProgress: (_, total) => (tiles = total) });
      const d = compareImages(whole, tiled);
      return { passed: d.max === 0 && tiles > 3, detail: `${tiles} tiles; ${fmt(d)}` };
    },
  ],
  [
    'Halftone and iridescence: preview matches a scaled-down export (1024×1280 shrunk 4× vs 256×320)',
    async (r) => {
      const results: string[] = [];
      let passed = true;
      for (const settings of [
        { iridescence: true, iridescenceStrength: 0.8 },
        { halftone: true, halftoneSize: 4, halftoneMode: 'light' },
      ] as Partial<TestValues>[]) {
        const scene = testScene(testLinear, 99, { ...settings, grain: false });
        const preview = await r.renderPixels(scene, 256, 320);
        const big = downscale(await r.renderPixels(scene, 1024, 1280), 4);
        const d = compareImages(preview, big);
        // Dots have soft edges one pixel wide at every size, so small previews differ a little at edges.
        if (d.mean > 3 || d.max > 60) passed = false;
        results.push(`${settings.halftone ? 'halftone' : 'iridescence'}: ${fmt(d)}`);
      }
      return { passed, detail: results.join('; ') };
    },
  ],
  [
    'Preview matches a scaled-down export (1024×1280 shrunk 4× vs 256×320, blur and vignette on)',
    async (r) => {
      const results: string[] = [];
      let passed = true;
      for (const g of TEST_GENERATORS) {
        const scene = testScene(g, 99, { ...EVERYTHING_ON, grain: false });
        const preview = await r.renderPixels(scene, 256, 320);
        const big = downscale(await r.renderPixels(scene, 1024, 1280), 4);
        const d = compareImages(preview, big);
        if (d.mean > 0.75 || d.max > 6) passed = false;
        results.push(`${g.id}: ${fmt(d)}`);
      }
      return { passed, detail: results.join('; ') };
    },
  ],
  [
    'Grain looks equally strong in the preview and a scaled-down export',
    async (r) => {
      // Grain is random per pixel, so it cannot match pixel for pixel; its strength must match.
      const strength = async (width: number, height: number, factor: number) => {
        const shrink = async (p: Promise<PixelImage>) => downscale(await p, factor);
        const withGrain = await shrink(r.renderPixels(testScene(testLinear, 11, { grain: true, grainAmount: 0.3 }), width, height));
        const without = await shrink(r.renderPixels(testScene(testLinear, 11, { grain: false }), width, height));
        let sum = 0;
        for (let i = 0; i < withGrain.data.length; i += 4) sum += (withGrain.data[i] - without.data[i]) ** 2;
        return Math.sqrt(sum / (withGrain.data.length / 4));
      };
      const preview = await strength(256, 320, 1);
      const exported = await strength(1024, 1280, 4);
      const ratio = exported / preview;
      return { passed: ratio > 0.8 && ratio < 1.25, detail: `grain strength ${preview.toFixed(2)} vs ${exported.toFixed(2)} (ratio ${ratio.toFixed(2)})` };
    },
  ],
  [
    'Recovers from a lost graphics context, even in the middle of an export',
    async (r) => {
      const scene = testScene(testFlow, 5, EVERYTHING_ON);
      const before = await r.renderPixels(scene, 400, 500);
      let lostSeen = false;
      const off = r.onContextChange((s) => {
        if (s === 'lost') lostSeen = true;
      });
      if (!r.simulateContextLoss(300)) {
        off();
        return { passed: true, detail: 'skipped: this browser cannot simulate a lost context' };
      }
      const after = await r.renderPixels(scene, 400, 500, { maxTilePixels: 40000 });
      off();
      return { passed: lostSeen && same(before, after), detail: `context lost: ${lostSeen}; ${fmt(compareImages(before, after))}` };
    },
  ],
];

export async function runSelfTests(onResult: (result: SelfTestResult) => void): Promise<SelfTestResult[]> {
  const renderer = freshRenderer();
  const results: SelfTestResult[] = [];
  for (const [name, check] of checks) {
    let result: SelfTestResult;
    try {
      result = { name, ...(await check(renderer)) };
    } catch (error) {
      result = { name, passed: false, detail: error instanceof Error ? error.message : String(error) };
    }
    results.push(result);
    onResult(result);
  }
  renderer.dispose();
  return results;
}

/** Information rather than pass/fail: the speed test and how long a full-size export takes. */
export async function measure(onLine: (line: string) => void): Promise<void> {
  const speed = await runSpeedTest();
  onLine(`Speed test: score ${speed.score}${speed.software ? ' (software renderer)' : ''} → ${speed.level === 'full' ? 'Full' : 'Simple'}`);
  const renderer = freshRenderer();
  const scene: Scene = testScene(testFlow, 3, ALL_EFFECTS);
  const start = performance.now();
  let tiles = 0;
  await renderer.renderPixels(scene, 4096, 4096, { onProgress: (_, total) => (tiles = total) });
  onLine(`4096×4096 export with every effect: ${Math.round(performance.now() - start)} ms in ${tiles} tiles (half floats: ${renderer.linearStorage})`);
  renderer.dispose();
}
