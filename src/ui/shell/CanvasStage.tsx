/**
 * The canvas on its neutral stage. The frame keeps the design's ratio and fits the space available;
 * the preview is drawn by the shared renderer at the screen's resolution, within the quality limits.
 * "Compare with starred" lays the starred design over the frame (Compare.tsx).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Ratio } from '../../core/design.ts';
import { qualityLimits, type QualityLevel } from '../../core/render/quality.ts';
import { createRenderer, type Renderer } from '../../core/render/renderer.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import type { Scene } from '../../core/render/types.ts';
import { notify } from '../toast.tsx';
import { CompareLayer } from './Compare.tsx';

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

export function CanvasStage({ ratio, caption, children }: { ratio: Ratio; caption?: ReactNode; children: ReactNode }) {
  const [areaRef, area] = useSize<HTMLDivElement>();
  const scale = Math.min(area.width / ratio.w, area.height / ratio.h);
  const width = Math.max(0, Math.floor(ratio.w * scale));
  const height = Math.max(0, Math.floor(ratio.h * scale));
  return (
    <div className="pd-stage">
      <div className="pd-stage-area" ref={areaRef}>
        <div className="pd-frame" style={{ width, height }}>
          {children}
          <CompareLayer />
        </div>
      </div>
      {caption && <p className="pd-stage-caption">{caption}</p>}
    </div>
  );
}

/** Draws a scene into the frame. `onRenderer` hands the renderer to the tool for exports. */
export function PreviewCanvas({
  scene,
  ratio,
  quality,
  label,
  onRenderer,
}: {
  scene: Scene;
  ratio: Ratio;
  quality: QualityLevel;
  /** Describes the picture for screen readers. */
  label: string;
  onRenderer?: (renderer: Renderer | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const [wrapRef, size] = useSize<HTMLDivElement>();
  const [redraw, setRedraw] = useState(0);
  const limits = qualityLimits(quality);

  useEffect(() => {
    const renderer = createRenderer(canvasRef.current!);
    rendererRef.current = renderer;
    onRenderer?.(renderer);
    const off = renderer.onContextChange((state) => {
      notify(state === 'lost' ? 'The graphics card reset. Restoring the preview…' : 'Preview restored.');
      if (state === 'restored') setRedraw((n) => n + 1);
    });
    return () => {
      off();
      onRenderer?.(null);
      renderer.dispose();
      rendererRef.current = null;
    };
    // The renderer lives as long as the canvas; onRenderer is read once.
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || size.width === 0 || size.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, limits.previewPixelRatio);
    const longest = Math.min(limits.previewMaxSide, Math.round(Math.max(size.width, size.height) * dpr));
    const { width, height } = sizeForRatio(ratio, longest);
    const frame = requestAnimationFrame(() => renderer.render(scene, width, height));
    return () => cancelAnimationFrame(frame);
  }, [scene, ratio, size.width, size.height, limits.previewPixelRatio, limits.previewMaxSide, redraw]);

  return (
    <div className="pd-preview" ref={wrapRef}>
      <canvas ref={canvasRef} role="img" aria-label={label} />
    </div>
  );
}
