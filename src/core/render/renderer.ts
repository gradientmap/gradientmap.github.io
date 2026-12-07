/**
 * The renderer: one render function for any size (engine rules 7 and 8).
 *
 * The on-screen preview and every export go through the same `drawRegion` code; only the size changes.
 * Exports are drawn in tiles with pauses between them, and survive the graphics context being lost and
 * restored (which browsers do when the GPU resets, a tab sleeps, or too many pages use WebGL).
 */
import { CONTEXT_OPTIONS, createProgram, createTarget, deleteTarget, pickStorageFormat, uploadDataTexture, type Program, type StorageFormat, type Target } from './gl.ts';
import { gradientLut } from './gradient.ts';
import { effectShader, generatorShader, outputShader, VERTEX_SHADER } from './shader.ts';
import { planTiles, type Rect } from './tiles.ts';
import type { Effect, FrameInfo, Scene, Uniforms } from './types.ts';

/** Exported pixels: sRGB, alpha not premultiplied, rows from the top. Ready for ImageData. */
export interface PixelImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

export interface DrawOptions {
  /** Subtle dither against banding (engine rule 9). Default on. */
  readonly dither?: boolean;
}

export interface PixelOptions extends DrawOptions {
  /** Most pixels drawn in one piece. Default about one million. */
  readonly maxTilePixels?: number;
  readonly onProgress?: (done: number, total: number) => void;
  readonly signal?: AbortSignal;
}

export type ContextState = 'lost' | 'restored';

export interface Renderer {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  /** False while the graphics context is lost. */
  readonly ready: boolean;
  /** Largest picture side the renderer will draw (4096, or less on GPUs with smaller limits per tile). */
  readonly maxTextureSide: number;
  /** Whether in-between results use half floats (true on almost every device). */
  readonly linearStorage: boolean;
  /** Draws the scene onto the canvas at this pixel size. Returns false while the context is lost. */
  render(scene: Scene, width: number, height: number, options?: DrawOptions): boolean;
  /** Draws the scene at any size up to 4096 and returns its pixels, in tiles. */
  renderPixels(scene: Scene, width: number, height: number, options?: PixelOptions): Promise<PixelImage>;
  /** Called when the context is lost or restored. After 'restored', draw again. Returns an unsubscribe function. */
  onContextChange(listener: (state: ContextState) => void): () => void;
  /** Loses and restores the context on purpose, for testing. Returns false when the browser cannot. */
  simulateContextLoss(restoreAfterMs?: number): boolean;
  dispose(): void;
}

/** The largest export side the engine ever draws (Full quality). */
export const MAX_EXPORT_SIDE = 4096;
export const DEFAULT_LOOP = 8;
const DEFAULT_TILE_PIXELS = 1 << 20;
const RESTORE_TIMEOUT_MS = 15000;

export class ContextLostError extends Error {
  constructor() {
    super('The graphics context was lost and did not come back. Reload the page and try again.');
    this.name = 'ContextLostError';
  }
}

export function frameInfo(scene: Scene, width: number, height: number): FrameInfo {
  return { width, height, unit: Math.min(width, height), time: scene.time ?? 0, loop: scene.loop ?? DEFAULT_LOOP };
}

export function enabledEffects(scene: Scene): Effect[] {
  return (scene.effects ?? []).filter((e) => e.enabled(scene.input.settings));
}

/** Pixels the whole effects stack reads beyond each pixel. */
export function stackMargin(scene: Scene, frame: FrameInfo): number {
  return enabledEffects(scene).reduce((sum, e) => sum + Math.max(0, Math.ceil(e.margin?.(scene.input.settings, frame) ?? 0)), 0);
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): Renderer {
  const gl = canvas.getContext('webgl2', CONTEXT_OPTIONS) as WebGL2RenderingContext | null;
  if (!gl) throw new Error('WebGL2 is not available');
  const loseExtension = gl.getExtension('WEBGL_lose_context');

  let storage: StorageFormat;
  let programs = new Map<string, Program>();
  let ping: [Target | undefined, Target | undefined] = [undefined, undefined];
  let output: Target | undefined;
  let dataTextures = new Map<string, WebGLTexture>();
  let lutKey = '';
  let maxTextureSide = MAX_EXPORT_SIDE;
  let lost = false;
  const listeners = new Set<(state: ContextState) => void>();

  function setup() {
    storage = pickStorageFormat(gl!);
    programs = new Map();
    ping = [undefined, undefined];
    output = undefined;
    dataTextures = new Map();
    lutKey = '';
    const viewport = gl!.getParameter(gl!.MAX_VIEWPORT_DIMS) as Int32Array;
    maxTextureSide = Math.min(gl!.getParameter(gl!.MAX_TEXTURE_SIZE) as number, viewport[0], viewport[1], MAX_EXPORT_SIDE);
    gl!.disable(gl!.DITHER);
    gl!.disable(gl!.BLEND);
  }
  setup();

  const onLost = (event: Event) => {
    event.preventDefault(); // allows the browser to restore the context
    lost = true;
    listeners.forEach((l) => l('lost'));
  };
  const onRestored = () => {
    setup();
    lost = false;
    listeners.forEach((l) => l('restored'));
  };
  canvas.addEventListener('webglcontextlost', onLost as EventListener);
  canvas.addEventListener('webglcontextrestored', onRestored as EventListener);

  function program(key: string, fragment: () => string): Program {
    let p = programs.get(key);
    if (!p) {
      p = createProgram(gl!, VERTEX_SHADER, fragment());
      programs.set(key, p);
    }
    gl!.useProgram(p.program);
    return p;
  }

  function dataTexture(name: string): WebGLTexture {
    let t = dataTextures.get(name);
    if (!t) {
      t = gl!.createTexture()!;
      dataTextures.set(name, t);
    }
    return t;
  }

  function ensurePing(width: number, height: number) {
    for (let i = 0; i < 2; i++) {
      const t = ping[i];
      if (!t || t.width < width || t.height < height) {
        deleteTarget(gl!, t);
        ping[i] = createTarget(gl!, Math.max(width, t?.width ?? 0), Math.max(height, t?.height ?? 0), storage.internalFormat);
      }
    }
  }

  function ensureOutput(width: number, height: number): Target {
    if (!output || output.width < width || output.height < height) {
      deleteTarget(gl!, output);
      output = createTarget(gl!, Math.max(width, output?.width ?? 0), Math.max(height, output?.height ?? 0), gl!.RGBA8);
    }
    return output;
  }

  function draw(framebuffer: WebGLFramebuffer | null, width: number, height: number) {
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, framebuffer);
    gl!.viewport(0, 0, width, height);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function bindTexture(unit: number, texture: WebGLTexture) {
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
  }

  /**
   * Draws one area of the picture. `region` is in whole-picture pixels from the bottom left; `crop` is
   * where the kept part starts inside it, and `out` is where it goes (null framebuffer = the canvas).
   */
  function drawRegion(
    scene: Scene,
    frame: FrameInfo,
    region: Rect,
    crop: { x: number; y: number; width: number; height: number },
    out: { framebuffer: WebGLFramebuffer | null; premultiplied: boolean },
    options: DrawOptions,
  ) {
    ensurePing(region.width, region.height);
    const base: Uniforms = {
      u_fullSize: [frame.width, frame.height],
      u_regionOrigin: [region.x, region.y],
      u_unit: frame.unit,
      u_time: frame.time,
      u_loop: frame.loop,
      u_seed: scene.input.seed >>> 0,
      u_regionMax: [region.width - 1, region.height - 1],
    };
    const { generator, input } = scene;
    let [src, dst] = ping as [Target, Target];

    // 1. Generator.
    const gen = program(`gen:${generator.kind}:${generator.id}`, () => generatorShader(generator, storage.linear));
    gen.set(base);
    // Each texture's unit is made active before it is uploaded: uploading binds to the active unit, and
    // would otherwise replace the texture bound there for the previous name.
    let unit = 0;
    if (generator.kind === 'map') {
      const stops = generator.gradientMap(input);
      const key = JSON.stringify(stops);
      const texture = dataTexture('u_gradientMap');
      bindTexture(unit, texture);
      if (key !== lutKey) {
        uploadDataTexture(gl!, texture, gradientLut(stops));
        lutKey = key;
      }
      gen.set({ u_gradientMap: unit++ });
    }
    for (const [name, data] of Object.entries(generator.textures?.(input, frame) ?? {})) {
      const texture = dataTexture(`${generator.id}:${name}`);
      bindTexture(unit, texture);
      uploadDataTexture(gl!, texture, data);
      gen.set({ [name]: unit++ });
    }
    if (generator.uniforms) gen.set(generator.uniforms(input, frame));
    draw(dst.framebuffer, region.width, region.height);
    [src, dst] = [dst, src];

    // 2. Effects, each pass reading the previous result.
    for (const effect of enabledEffects(scene)) {
      for (const pass of effect.passes) {
        const p = program(`fx:${effect.id}:${pass.id}`, () => effectShader(pass, storage.linear));
        p.set(base);
        bindTexture(0, src.texture);
        p.set({ u_input: 0 });
        if (pass.uniforms) p.set(pass.uniforms(input.settings, frame));
        draw(dst.framebuffer, region.width, region.height);
        [src, dst] = [dst, src];
      }
    }

    // 3. Output: sRGB, dither, 8-bit.
    const o = program('output', () => outputShader(storage.linear));
    o.set(base);
    bindTexture(0, src.texture);
    o.set({ u_input: 0, u_crop: [crop.x, crop.y], u_dither: options.dither ?? scene.dither ?? true, u_premultiplied: out.premultiplied });
    draw(out.framebuffer, crop.width, crop.height);
  }

  /** Resolves once the context is usable. The 'lost' event can arrive a moment after the loss itself. */
  function waitForRestore(): Promise<void> {
    if (!lost && !gl!.isContextLost()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new ContextLostError());
      }, RESTORE_TIMEOUT_MS);
      const off = subscribe((state) => {
        if (state === 'restored') {
          clearTimeout(timer);
          off();
          resolve();
        }
      });
    });
  }

  function subscribe(listener: (state: ContextState) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function checkSize(width: number, height: number) {
    if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0)) {
      throw new Error(`Picture size must be whole positive numbers, got ${width} × ${height}`);
    }
    if (Math.max(width, height) > MAX_EXPORT_SIDE) throw new Error(`Pictures are limited to ${MAX_EXPORT_SIDE} px on the longest side`);
  }

  return {
    canvas,
    get ready() {
      return !lost && !gl.isContextLost();
    },
    get maxTextureSide() {
      return maxTextureSide;
    },
    get linearStorage() {
      return storage.linear;
    },

    render(scene, width, height, options = {}) {
      checkSize(width, height);
      if (lost || gl.isContextLost()) return false;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const frame = frameInfo(scene, width, height);
      const all = { x: 0, y: 0, width, height };
      drawRegion(scene, frame, all, all, { framebuffer: null, premultiplied: true }, options);
      return true;
    },

    async renderPixels(scene, width, height, options = {}) {
      checkSize(width, height);
      const frame = frameInfo(scene, width, height);
      const tiles = planTiles({
        width,
        height,
        margin: stackMargin(scene, frame),
        maxSide: maxTextureSide,
        maxPixels: options.maxTilePixels ?? DEFAULT_TILE_PIXELS,
      });
      const data = new Uint8ClampedArray(width * height * 4);
      let readback = new Uint8Array(0);

      for (let i = 0; i < tiles.length; i++) {
        const tile = tiles[i];
        for (;;) {
          options.signal?.throwIfAborted();
          await waitForRestore();
          const pad = tile.padded;
          // Convert from top-down to the GPU's bottom-up pixels.
          const region = { x: pad.x, y: height - (pad.y + pad.height), width: pad.width, height: pad.height };
          const crop = { x: tile.x - pad.x, y: pad.y + pad.height - (tile.y + tile.height), width: tile.width, height: tile.height };
          const target = ensureOutput(tile.width, tile.height);
          drawRegion(scene, frame, region, crop, { framebuffer: target.framebuffer, premultiplied: false }, options);
          const size = tile.width * tile.height * 4;
          if (readback.length < size) readback = new Uint8Array(size);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
          gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
          gl.readPixels(0, 0, tile.width, tile.height, gl.RGBA, gl.UNSIGNED_BYTE, readback);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (lost || gl.isContextLost()) {
            // The pixels are not valid: wait for the context to come back, then draw this tile again.
            await nextTask();
            continue;
          }
          const rowBytes = tile.width * 4;
          for (let r = 0; r < tile.height; r++) {
            const row = tile.y + tile.height - 1 - r;
            data.set(readback.subarray(r * rowBytes, (r + 1) * rowBytes), (row * width + tile.x) * 4);
          }
          break;
        }
        options.onProgress?.(i + 1, tiles.length);
        // Let the GPU and the page breathe between tiles.
        if (i < tiles.length - 1) await nextTask();
      }
      return { width, height, data };
    },

    onContextChange: subscribe,

    simulateContextLoss(restoreAfterMs = 500) {
      if (!loseExtension || lost) return false;
      loseExtension.loseContext();
      setTimeout(() => loseExtension.restoreContext(), restoreAfterMs);
      return true;
    },

    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost as EventListener);
      canvas.removeEventListener('webglcontextrestored', onRestored as EventListener);
      listeners.clear();
      if (!gl.isContextLost()) {
        programs.forEach((p) => gl.deleteProgram(p.program));
        deleteTarget(gl, ping[0]);
        deleteTarget(gl, ping[1]);
        deleteTarget(gl, output);
        dataTextures.forEach((t) => gl.deleteTexture(t));
      }
    },
  };
}
