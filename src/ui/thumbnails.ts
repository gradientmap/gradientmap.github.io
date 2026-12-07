/**
 * Small pictures of designs (history strip, variations, library, compare, near-repeat checks), drawn by
 * one shared renderer on a canvas that is never shown. Drawing goes through the same render function as
 * the preview and exports (engine rule 7); only the size differs.
 *
 * Pictures are kept in memory only, never stored (engine rule 3: images never go into history). Jobs run
 * one at a time, so many thumbnails never fight over the graphics card.
 */
import { createRenderer, type PixelImage, type Renderer } from '../core/render/renderer.ts';
import type { Scene } from '../core/render/types.ts';

let renderer: Renderer | null = null;
let queue: Promise<unknown> = Promise.resolve();

function shared(): Renderer {
  renderer ??= createRenderer(document.createElement('canvas'));
  return renderer;
}

/** Draws a scene at a small size and returns its pixels. Calls wait their turn. */
export function renderThumbnail(scene: Scene, width: number, height: number, options: { dither?: boolean } = {}): Promise<PixelImage> {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const job = queue.then(() => shared().renderPixels(scene, w, h, { dither: options.dither ?? false }));
  queue = job.catch(() => undefined);
  return job;
}

/** A small store of drawn pictures, dropping the oldest when full. */
export class PictureCache<T> {
  private readonly items = new Map<string, T>();
  constructor(private readonly size: number) {}
  get(key: string): T | undefined {
    const value = this.items.get(key);
    if (value !== undefined) {
      this.items.delete(key);
      this.items.set(key, value);
    }
    return value;
  }
  set(key: string, value: T) {
    this.items.delete(key);
    this.items.set(key, value);
    while (this.items.size > this.size) this.items.delete(this.items.keys().next().value!);
  }
}
