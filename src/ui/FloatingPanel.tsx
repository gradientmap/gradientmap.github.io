/**
 * A floating tool window, like the panels in Photoshop: drag it by its title bar, close it with the ×
 * button or Escape. It does not block the editor behind it. Its position is kept while the page is open.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

const positions = new Map<string, { x: number; y: number }>();
const MARGIN = 8;

/** Keeps the window on screen: at least its title bar, or (when it first opens) all of it where it fits. */
function clamp(pos: { x: number; y: number }, el: HTMLElement | null, whole = false) {
  const w = el?.offsetWidth ?? 300;
  const h = el?.offsetHeight ?? 200;
  return {
    x: Math.min(Math.max(MARGIN, pos.x), window.innerWidth - w - MARGIN),
    y: Math.max(MARGIN, Math.min(pos.y, window.innerHeight - (whole ? h : Math.min(h, 48)) - MARGIN)),
  };
}

export function FloatingPanel({
  id,
  title,
  open,
  onClose,
  initial,
  width,
  children,
}: {
  /** Remembers the position per panel, for example "shuffle". */
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  /** Where it first appears, in pixels from the top left of the window. */
  initial: () => { x: number; y: number };
  /** Width in pixels (default 280). */
  width?: number;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [pos, setPos] = useState(() => positions.get(id) ?? null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const start = clamp(positions.get(id) ?? initial(), panelRef.current, true);
    setPos(start);
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('input, select, button:not(.pd-float-close)')?.focus();
    const onResize = () => setPos((p) => (p ? clamp(p, panelRef.current) : p));
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (opener && document.contains(opener)) opener.focus();
    };
    // Opening is the only trigger; initial() is read once per opening.
  }, [open, id]);

  if (!open) return null;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button') || !pos) return;
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const next = clamp({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }, panelRef.current);
    positions.set(id, next);
    setPos(next);
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  return (
    <div
      ref={panelRef}
      className="pd-float"
      role="dialog"
      // Focusable so Escape still closes it after dragging (clicking the title bar focuses the window).
      tabIndex={-1}
      aria-labelledby={titleId}
      style={{ left: pos?.x ?? -9999, top: pos?.y ?? -9999, ...(width ? { '--float-width': `${width}px` } : {}) } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="pd-float-head" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <span className="pd-float-grip" aria-hidden="true" />
        <h2 id={titleId} className="pd-float-title">
          {title}
        </h2>
        <button type="button" className="pd-mini pd-float-close" aria-label={`Close ${title}`} onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="pd-float-body">{children}</div>
    </div>
  );
}
