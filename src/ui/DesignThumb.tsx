/**
 * A small picture of a design, drawn on demand by the shared thumbnail renderer and kept in memory only.
 * It fits the design's ratio inside the given box. Used by the history strip, variations and the library.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { Ratio } from '../core/design.ts';
import { useEditor, type AnyDesign } from './editor.tsx';
import { PictureCache, renderThumbnail } from './thumbnails.ts';

const pictures = new PictureCache<ImageData>(400);

/** The largest size with the ratio that fits the box. */
export function fitRatio(ratio: Ratio, box: { width: number; height: number }) {
  const scale = Math.min(box.width / ratio.w, box.height / ratio.h);
  return { width: Math.max(1, Math.round(ratio.w * scale)), height: Math.max(1, Math.round(ratio.h * scale)) };
}

export function DesignThumb({
  design,
  width,
  height,
  className,
  label,
}: {
  design: AnyDesign;
  /** The box the picture fits in, in CSS pixels. */
  width: number;
  height: number;
  className?: string;
  /** Describes the picture; leave out when the surrounding button already names it. */
  label?: string;
}) {
  const { scene, quality } = useEditor();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = fitRatio(design.ratio, { width, height });
  const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  const px = { width: Math.round(size.width * dpr), height: Math.round(size.height * dpr) };
  const key = useMemo(() => `${quality}|${px.width}x${px.height}|${JSON.stringify(design)}`, [design, quality, px.width, px.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const paint = (image: ImageData) => {
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d')?.putImageData(image, 0, 0);
    };
    const cached = pictures.get(key);
    if (cached) paint(cached);
    else
      renderThumbnail(scene(design), px.width, px.height, { dither: true })
        .then((pixels) => {
          const image = new ImageData(pixels.data, pixels.width, pixels.height);
          pictures.set(key, image);
          if (!cancelled) paint(image);
        })
        .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // The key holds everything the picture depends on.
  }, [key]);

  return (
    <canvas
      ref={canvasRef}
      className={`pd-thumb${className ? ` ${className}` : ''}`}
      style={{ width: size.width, height: size.height }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}
