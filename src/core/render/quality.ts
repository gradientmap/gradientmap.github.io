/**
 * Quality limits (engine rule 10). A speed test of about one second runs on the first visit and the result
 * is stored on this device. Simple or Full changes preview resolution, the largest export and which heavy
 * effects run; it never changes the layout. The user can override it and run the test again.
 */
import type { QualityLevel } from '../settings.ts';
import { CONTEXT_OPTIONS, createProgram, createTarget } from './gl.ts';
import { header, VERTEX_SHADER } from './shader.ts';

export type { QualityLevel };

export interface QualityLimits {
  readonly level: QualityLevel;
  /** Largest export, longest side in pixels. */
  readonly maxExportSide: number;
  /** Highest device pixel ratio the preview uses. */
  readonly previewPixelRatio: number;
  /** Longest side of the preview canvas in pixels. */
  readonly previewMaxSide: number;
  /** Pixels drawn in one piece during export. */
  readonly tilePixels: number;
}

export function qualityLimits(level: QualityLevel): QualityLimits {
  return level === 'full'
    ? { level, maxExportSide: 4096, previewPixelRatio: 2, previewMaxSide: 2048, tilePixels: 1 << 20 }
    : { level, maxExportSide: 2048, previewPixelRatio: 1, previewMaxSide: 1024, tilePixels: 1 << 18 };
}

/** Keeps an export size within the level's limit. */
export function clampExportSide(side: number, level: QualityLevel): number {
  return Math.max(1, Math.min(Math.round(side), qualityLimits(level).maxExportSide));
}

/**
 * Speed test score, in millions of test-pattern pixels per second, at which a device gets Full quality.
 * The test pattern is about as heavy as the Flow type. A typical integrated laptop GPU scores roughly 80–350
 * depending on its power state and exports 4096 × 4096 in about 1.5 s; software rendering (no GPU) scores far below 40.
 * Tune with real devices (see docs/development.md).
 */
export const FULL_QUALITY_SCORE = 40;

export function levelForScore(score: number, softwareRenderer = false): QualityLevel {
  return !softwareRenderer && score >= FULL_QUALITY_SCORE ? 'full' : 'simple';
}

export interface QualityRecord {
  readonly version: 1;
  /** What the speed test chose. */
  readonly measured: QualityLevel;
  readonly score: number;
  readonly software: boolean;
  /** The user's choice, which wins over the test. null means automatic. */
  readonly override: QualityLevel | null;
}

export function effectiveLevel(record: QualityRecord): QualityLevel {
  return record.override ?? record.measured;
}

export interface QualityStore {
  load(): QualityRecord | null;
  save(record: QualityRecord): void;
}

/** Device-wide, shared by every tool. localStorage keeps it on this device only (privacy rule 6). */
export const QUALITY_KEY = 'procedural-designs:quality';

const isLevel = (v: unknown): v is QualityLevel => v === 'simple' || v === 'full';

export function parseQualityRecord(raw: unknown): QualityRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || !isLevel(r.measured) || typeof r.score !== 'number' || !Number.isFinite(r.score)) return null;
  return {
    version: 1,
    measured: r.measured,
    score: r.score,
    software: r.software === true,
    override: isLevel(r.override) ? r.override : null,
  };
}

export function localQualityStore(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): QualityStore {
  return {
    load() {
      try {
        const text = storage.getItem(QUALITY_KEY);
        return text ? parseQualityRecord(JSON.parse(text)) : null;
      } catch {
        return null;
      }
    },
    save(record) {
      try {
        storage.setItem(QUALITY_KEY, JSON.stringify(record));
      } catch {
        // Storage full or blocked: the test simply runs again next time.
      }
    },
  };
}

export interface SpeedResult {
  readonly score: number;
  readonly software: boolean;
  readonly level: QualityLevel;
}

const BENCH_SIZE = 512;

/** A test pattern about as heavy as Flow: five octaves of domain-warped gradient noise. */
const BENCH_GLSL = /* glsl */ `
void main() {
  vec2 q = gl_FragCoord.xy / 96.0;
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * pd_noise3(vec3(q, float(i) * 1.7), u_seed);
    q = q * 2.03 + vec2(v * 1.3, -v);
    a *= 0.5;
  }
  vec3 lab = vec3(0.6 + 0.3 * v, 0.1 * cos(v * 6.0), 0.1 * sin(v * 6.0));
  pd_out = vec4(pd_srgbEncode(pd_oklabToLinearInGamut(lab)), 1.0);
}
`;

const now = () => performance.now();
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Runs the speed test for about `durationMs` of GPU time. Pauses between batches keep the page responsive.
 * A software renderer (no real GPU) always gets Simple.
 */
export async function runSpeedTest(options: { durationMs?: number; createCanvas?: () => HTMLCanvasElement } = {}): Promise<SpeedResult> {
  const durationMs = options.durationMs ?? 1000;
  const createCanvas = options.createCanvas ?? (() => document.createElement('canvas'));
  const canvas = createCanvas();
  canvas.width = canvas.height = 1;

  let gl = canvas.getContext('webgl2', { ...CONTEXT_OPTIONS, failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
  let software = false;
  if (!gl) {
    const fallback = createCanvas();
    fallback.width = fallback.height = 1;
    gl = fallback.getContext('webgl2', CONTEXT_OPTIONS) as WebGL2RenderingContext | null;
    if (!gl) return { score: 0, software: true, level: 'simple' };
    software = true;
  }

  try {
    const program = createProgram(gl, VERTEX_SHADER, `${header(true)}${BENCH_GLSL}`);
    const target = createTarget(gl, BENCH_SIZE, BENCH_SIZE, gl.RGBA8);
    gl.useProgram(program.program);
    program.set({ u_seed: 12345 });
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, BENCH_SIZE, BENCH_SIZE);
    const pixel = new Uint8Array(4);
    const sync = () => gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, pixel);

    // Warm up for a quarter of the time: the first draw includes shader compilation, and an idle GPU
    // starts at a low clock speed and needs a moment to speed up.
    const warmUntil = now() + durationMs * 0.25;
    while (now() < warmUntil) {
      const start = now();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      sync();
      if (now() - start > 200) break; // very slow device: no point warming up further
      await nextTask();
    }

    // Batches grow until each takes at least ~12 ms, so timer precision does not matter. The score is the
    // best batch rather than the average: other work on the device can only make a batch slower, never faster.
    let gpuTime = 0;
    let batch = 1;
    let best = 0;
    let drawn = 0;
    while (gpuTime < durationMs * 0.75) {
      const start = now();
      for (let i = 0; i < batch; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
      sync();
      const took = Math.max(now() - start, 0.001);
      gpuTime += took;
      drawn += batch;
      if (gl.isContextLost()) break;
      if (took >= 8 || batch >= 64) best = Math.max(best, batch / took);
      if (took < 12 && batch < 64) batch *= 2;
      if (took > 1500) break; // very slow device: one batch is enough to know
      await nextTask();
    }
    const perMs = best > 0 ? best : drawn / Math.max(gpuTime, 0.001);
    const score = (perMs * BENCH_SIZE * BENCH_SIZE) / 1000;
    return { score: Math.round(score), software, level: levelForScore(score, software) };
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Returns the stored result, or runs the speed test and stores it (first visit on this device). */
export async function ensureQuality(store: QualityStore, test: () => Promise<SpeedResult> = () => runSpeedTest()): Promise<QualityRecord> {
  const stored = store.load();
  if (stored) return stored;
  return retest(store, test);
}

/** Runs the speed test again, keeping the user's override. */
export async function retest(store: QualityStore, test: () => Promise<SpeedResult> = () => runSpeedTest()): Promise<QualityRecord> {
  const result = await test();
  const record: QualityRecord = {
    version: 1,
    measured: result.level,
    score: result.score,
    software: result.software,
    override: store.load()?.override ?? null,
  };
  store.save(record);
  return record;
}

/** Sets or clears (null) the user's override. */
export function setOverride(store: QualityStore, record: QualityRecord, override: QualityLevel | null): QualityRecord {
  const next = { ...record, override };
  store.save(next);
  return next;
}
