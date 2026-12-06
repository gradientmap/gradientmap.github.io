/**
 * The on-canvas editor for a smooth closed outline (Soft shape), laid over the preview. Tool-neutral: the
 * tool hands in the dots, the smooth curve through them (as a polygon) and what to do when they change.
 *
 * - Drag a dot to bend the outline (mouse, pen or finger). One drag is one undo step (engine rule 3).
 * - Drag inside the shape to move all of it.
 * - Double-click or double-tap to add a dot there; the tool puts it on the nearest part of the outline.
 * - A single click outside the shape clears the selection.
 * - Keyboard on a focused dot: arrows move it (Shift for bigger steps), Alt + arrows move the whole shape,
 *   Delete removes the dot, Escape lets go of it.
 *
 * Positions are 0–1 across and down the canvas. Dots may lie a little outside the canvas (a shape running
 * off the edge); they are then drawn at the edge, still draggable.
 */
import { useId, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useGesture } from '../editor.tsx';
import { LockIcon } from '../icons.tsx';
import { createDoubleTap, insidePolygon, spotInBox, type Spot } from './geometry.ts';

export interface ShapeDotHandle {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Accessible name, for example "Outline dot 3". */
  readonly label: string;
}

export interface ShapeLayerProps {
  readonly dots: readonly ShapeDotHandle[];
  /** The smooth outline through the dots, as a closed polygon. */
  readonly curve: readonly Spot[];
  readonly selectedId: string | null;
  onSelect(id: string | null): void;
  onMove(id: string, spot: Spot): void;
  /** Moves every dot by an offset (0–1 of the canvas). */
  onMoveAll(dx: number, dy: number): void;
  /** Double-click or double-tap. Leave out to switch adding off. */
  onAdd?(spot: Spot): void;
  /** Leave out to switch removing off (the outline has its fewest dots). */
  onRemove?(id: string): void;
  /** How far past the canvas edge a dot may go, as 0–1 of the canvas. */
  readonly overshoot?: number;
  /** Shows a small lock on the outline (shuffle leaves it alone). Dragging still works. */
  readonly locked?: boolean;
  /** Hides the handles to show the clean picture. */
  readonly hidden?: boolean;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function ShapeLayer(props: ShapeLayerProps) {
  const { dots, curve, selectedId, onSelect, onMove, onMoveAll, onAdd, onRemove, overshoot = 0.5, locked = false, hidden = false } = props;
  const layerRef = useRef<HTMLDivElement>(null);
  const moveDot = useGesture('Move dot');
  const moveAll = useGesture('Move shape');
  const tap = useMemo(() => createDoubleTap(), []);
  const helpId = useId();
  const keep = (v: number) => clamp(Math.round(v * 1000) / 1000, -overshoot, 1 + overshoot);

  /** Follows one pointer until it lets go. */
  const track = (el: HTMLElement, pointerId: number, move: (e: PointerEvent) => void, done: () => void) => {
    el.setPointerCapture(pointerId);
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('lostpointercapture', end);
      done();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  };

  const onLayerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const spot = spotInBox(e.clientX, e.clientY, box);
    if (tap.press(e.timeStamp, e.clientX, e.clientY) && onAdd) {
      e.preventDefault();
      onAdd(spot);
      return;
    }
    if (!insidePolygon(curve, spot)) {
      onSelect(null);
      return;
    }
    // Inside the shape: drag to move all of it.
    e.preventDefault();
    let last = { x: e.clientX, y: e.clientY };
    track(
      e.currentTarget,
      e.pointerId,
      (ev) => {
        const dx = (ev.clientX - last.x) / box.width;
        const dy = (ev.clientY - last.y) / box.height;
        if (dx === 0 && dy === 0) return;
        last = { x: ev.clientX, y: ev.clientY };
        tap.reset();
        moveAll.begin();
        onMoveAll(dx, dy);
      },
      () => moveAll.end(),
    );
  };

  // The move cursor shows only over the shape itself.
  const onLayerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.buttons !== 0) return;
    const spot = spotInBox(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
    e.currentTarget.style.cursor = insidePolygon(curve, spot) ? 'move' : '';
  };

  const startMove = (d: ShapeDotHandle) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    tap.reset();
    const button = e.currentTarget;
    button.focus({ preventScroll: true });
    onSelect(d.id);
    const box = layerRef.current!.getBoundingClientRect();
    // Keep the grab offset (from where the dot is drawn), so it does not jump under the pointer.
    const shownX = clamp(d.x, 0, 1);
    const shownY = clamp(d.y, 0, 1);
    const ox = e.clientX - (box.left + shownX * box.width);
    const oy = e.clientY - (box.top + shownY * box.height);
    let moved = false;
    track(
      button,
      e.pointerId,
      (ev) => {
        const x = (ev.clientX - ox - box.left) / box.width;
        const y = (ev.clientY - oy - box.top) / box.height;
        // A dot drawn at the edge only leaves its real place once it is dragged.
        if (!moved && Math.hypot(x - shownX, y - shownY) < 0.004) return;
        moved = true;
        moveDot.begin();
        onMove(d.id, { x: keep(x), y: keep(y) });
      },
      () => moveDot.end(),
    );
  };

  const onKeyDown = (d: ShapeDotHandle) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const by = moves[e.key];
    if (by) {
      e.preventDefault();
      if (e.altKey) {
        moveAll.begin();
        onMoveAll(by[0], by[1]);
      } else {
        moveDot.begin();
        onMove(d.id, { x: keep(d.x + by[0]), y: keep(d.y + by[1]) });
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) {
      e.preventDefault();
      onRemove(d.id);
      layerRef.current?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onSelect(null);
      e.currentTarget.blur();
    }
  };

  const onKeyUp = () => {
    moveDot.end();
    moveAll.end();
  };

  const path = curve.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');
  // The lock badge sits at the top-most dot that is on the canvas.
  const top = locked ? [...dots].filter((d) => d.x >= 0 && d.x <= 1 && d.y >= 0 && d.y <= 1).sort((a, b) => a.y - b.y)[0] : undefined;

  return (
    <div
      ref={layerRef}
      className={`pd-points pd-shape${hidden ? ' is-hidden' : ''}`}
      role="group"
      aria-label="Shape outline"
      tabIndex={-1}
      onPointerDown={onLayerPointerDown}
      onPointerMove={onLayerPointerMove}
    >
      {!hidden && (
        <>
          <svg className="pd-shape-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polygon points={path} vectorEffect="non-scaling-stroke" />
          </svg>
          {dots.map((d) => {
            const off = d.x < 0 || d.x > 1 || d.y < 0 || d.y > 1;
            return (
              <button
                key={d.id}
                type="button"
                className={`pd-point pd-shape-handle${off ? ' is-off' : ''}`}
                aria-pressed={d.id === selectedId}
                aria-label={`${d.label}${off ? ', past the canvas edge' : ''}`}
                aria-describedby={helpId}
                title={off ? 'This dot sits past the canvas edge' : undefined}
                style={{ left: `${clamp(d.x, 0, 1) * 100}%`, top: `${clamp(d.y, 0, 1) * 100}%` } as CSSProperties}
                onPointerDown={startMove(d)}
                onKeyDown={onKeyDown(d)}
                onKeyUp={onKeyUp}
                onBlur={onKeyUp}
                onFocus={() => d.id !== selectedId && onSelect(d.id)}
              >
                <span className="pd-shape-dot" />
              </button>
            );
          })}
          {top && (
            <span className="pd-shape-lock" aria-hidden="true" style={{ left: `${top.x * 100}%`, top: `${top.y * 100}%` }}>
              <LockIcon size={9} />
            </span>
          )}
        </>
      )}
      <p id={helpId} className="visually-hidden">
        Drag or use the arrow keys to move the dot (Shift for bigger steps). Alt with the arrow keys moves the whole shape. Delete removes the dot.
      </p>
    </div>
  );
}
