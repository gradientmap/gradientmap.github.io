/**
 * "Compare with starred": a before/after over the canvas. The starred design shows on the left of a
 * divider and the current design on the right; drag anywhere (or use the arrow keys) to move the divider.
 * With several starred designs, the chips switch between them. Escape or Done closes it.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useStore } from 'zustand';
import { qualityLimits } from '../../core/render/quality.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import type { HistoryStrip } from '../../core/strip.ts';
import { useEditor, type AnyDesign } from '../editor.tsx';
import { renderThumbnail } from '../thumbnails.ts';

const sameDesign = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function StarredChips({ strip, selected, onSelect }: { strip: HistoryStrip<AnyDesign>; selected: AnyDesign; onSelect: (d: AnyDesign) => void }) {
  const entries = useStore(strip, (s) => s.entries);
  const starred = entries.filter((e) => e.starred);
  if (starred.length < 2) return null;
  return (
    <div className="pd-compare-chips" role="group" aria-label="Starred designs">
      {starred.map((e, i) => (
        <button key={e.id} type="button" className="pd-compare-chip" aria-pressed={sameDesign(e.design, selected)} title={e.label} onClick={() => onSelect(e.design)}>
          ★ {i + 1}
        </button>
      ))}
    </div>
  );
}

export function CompareOverlay({ design }: { design: AnyDesign }) {
  const { scene, quality, setCompareWith, strip } = useEditor();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [split, setSplit] = useState(50);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dragging = useRef(false);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(rootRef.current!);
    rootRef.current?.querySelector<HTMLElement>('input')?.focus();
    return () => observer.disconnect();
  }, []);

  // The starred design, drawn at the canvas's size so it lines up with the preview.
  useEffect(() => {
    if (size.width === 0) return;
    const limits = qualityLimits(quality);
    const dpr = Math.min(window.devicePixelRatio || 1, limits.previewPixelRatio);
    const longest = Math.min(limits.previewMaxSide, Math.round(Math.max(size.width, size.height) * dpr));
    const { width, height } = sizeForRatio(design.ratio, longest);
    let cancelled = false;
    void renderThumbnail(scene(design), width, height, { dither: true })
      .then((pixels) => {
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        canvas.width = pixels.width;
        canvas.height = pixels.height;
        canvas.getContext('2d')?.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [design, size.width, size.height, quality, scene]);

  const moveTo = (e: ReactPointerEvent) => {
    const r = rootRef.current!.getBoundingClientRect();
    setSplit(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))));
  };

  return (
    <div
      ref={rootRef}
      className="pd-compare"
      style={{ '--split': `${split}%` } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setCompareWith(null);
        }
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        moveTo(e);
      }}
      onPointerMove={(e) => dragging.current && moveTo(e)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <canvas ref={canvasRef} className="pd-compare-before" role="img" aria-label="The starred design" />
      <div className="pd-compare-line" aria-hidden="true" />
      <span className="pd-compare-tag pd-compare-tag--before" aria-hidden="true">
        Starred
      </span>
      <span className="pd-compare-tag pd-compare-tag--after" aria-hidden="true">
        Now
      </span>
      <input
        className="visually-hidden"
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label="How much of the starred design to show"
        aria-valuetext={`${split}% starred`}
        onChange={(e) => setSplit(Number(e.target.value))}
      />
      <div className="pd-compare-bar">
        {strip && <StarredChips strip={strip} selected={design} onSelect={setCompareWith} />}
        <button type="button" className="pd-btn pd-btn--small pd-compare-done" onClick={() => setCompareWith(null)}>
          Done comparing
        </button>
      </div>
    </div>
  );
}

/** The overlay while a comparison is open. */
export function CompareLayer() {
  const { compareWith } = useEditor();
  return compareWith ? <CompareOverlay design={compareWith} /> : null;
}
