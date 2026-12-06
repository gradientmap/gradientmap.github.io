/**
 * The on-canvas editor for colour points, laid over the preview. Tool-neutral: the tool hands in its
 * points and what to do when they change; this layer handles pointing, dragging, touch and keyboard.
 *
 * - Drag a point to move it (mouse, pen or finger). One drag is one undo step (engine rule 3).
 * - The selected point shows a ring for its spread; drag the knob on the ring to resize it.
 * - Double-click or double-tap empty space to add a point; a single click there clears the selection.
 * - Keyboard on a focused point: arrows move it (Shift for bigger steps), [ and ] change the spread,
 *   Delete removes it, Escape lets go of it.
 *
 * Positions are 0–1 across the canvas; the ring is measured in units of the shorter side, so it stays a
 * circle at every ratio.
 */
import { useId, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useGesture } from '../editor.tsx';
import { LockIcon } from '../icons.tsx';
import { createDoubleTap, nudgeSpot, spotInBox, spreadFromDistance, type Spot } from './geometry.ts';

export interface CanvasHandle {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly spread: number;
  /** CSS colour of the dot. */
  readonly color: string;
  /** Accessible name, for example "Point 2, #E8456B". */
  readonly label: string;
  readonly locked?: boolean;
}

export interface PointLayerProps {
  readonly handles: readonly CanvasHandle[];
  readonly selectedId: string | null;
  onSelect(id: string | null): void;
  onMove(id: string, spot: Spot): void;
  onSpread(id: string, spread: number): void;
  /** Double-click or double-tap on empty space. Leave out to switch adding off. */
  onAdd?(spot: Spot): void;
  onRemove?(id: string): void;
  readonly spreadRange: readonly [number, number];
  /** Ring radius at spread 1, in units of the canvas's shorter side. */
  readonly ringUnit: number;
  /** Hides the handles to show the clean picture. */
  readonly hidden?: boolean;
  /** Names of the undo steps. */
  readonly moveLabel?: string;
  readonly spreadLabel?: string;
}

const SPREAD_KEYS: Record<string, number> = { '[': -1, ']': 1, '-': -1, '=': 1, '+': 1 };

/** Lets go of a drag: removes the listeners added while it ran. */
function track(el: HTMLElement, pointerId: number, move: (e: PointerEvent) => void, done: () => void) {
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
}

export function PointLayer(props: PointLayerProps) {
  const { handles, selectedId, onSelect, onMove, onSpread, onAdd, onRemove, spreadRange, ringUnit, hidden = false } = props;
  const layerRef = useRef<HTMLDivElement>(null);
  const move = useGesture(props.moveLabel ?? 'Move point');
  const spread = useGesture(props.spreadLabel ?? 'Point spread');
  const tap = useMemo(() => createDoubleTap(), []);
  const helpId = useId();
  const selected = hidden ? undefined : handles.find((h) => h.id === selectedId);

  const onLayerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.button !== 0) return;
    if (tap.press(e.timeStamp, e.clientX, e.clientY) && onAdd) {
      e.preventDefault();
      onAdd(spotInBox(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()));
    } else {
      onSelect(null);
    }
  };

  const startMove = (h: CanvasHandle) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    tap.reset();
    const button = e.currentTarget;
    button.focus({ preventScroll: true });
    onSelect(h.id);
    const box = layerRef.current!.getBoundingClientRect();
    // Keep the grab offset, so the point does not jump under the pointer.
    const dx = e.clientX - (box.left + h.x * box.width);
    const dy = e.clientY - (box.top + h.y * box.height);
    track(
      button,
      e.pointerId,
      (ev) => {
        move.begin();
        onMove(h.id, spotInBox(ev.clientX - dx, ev.clientY - dy, box));
      },
      () => move.end(),
    );
  };

  const startSpread = (h: CanvasHandle) => (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    tap.reset();
    const box = layerRef.current!.getBoundingClientRect();
    const cx = box.left + h.x * box.width;
    const cy = box.top + h.y * box.height;
    const short = Math.min(box.width, box.height);
    track(
      e.currentTarget,
      e.pointerId,
      (ev) => {
        spread.begin();
        onSpread(h.id, spreadFromDistance(Math.hypot(ev.clientX - cx, ev.clientY - cy), short, ringUnit, spreadRange[0], spreadRange[1]));
      },
      () => spread.end(),
    );
  };

  const onKeyDown = (h: CanvasHandle) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const nudged = nudgeSpot(h, e.key, e.shiftKey);
    if (nudged) {
      e.preventDefault();
      move.begin();
      onMove(h.id, nudged);
    } else if (e.key in SPREAD_KEYS) {
      e.preventDefault();
      spread.begin();
      const step = (e.shiftKey ? 0.25 : 0.05) * SPREAD_KEYS[e.key];
      onSpread(h.id, Math.min(spreadRange[1], Math.max(spreadRange[0], Math.round((h.spread + step) * 100) / 100)));
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) {
      e.preventDefault();
      onRemove(h.id);
      // The button goes away with the point; keep keyboard focus on the canvas.
      layerRef.current?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onSelect(null);
      e.currentTarget.blur();
    }
  };

  const onKeyUp = () => {
    move.end();
    spread.end();
  };

  // The ring's knob sits on the side facing the middle of the canvas, so it is never pushed off the edge.
  const knob = selected ? Math.atan2(0.5 - selected.y, 0.5 - selected.x) : 0;

  return (
    <div
      ref={layerRef}
      className={`pd-points${hidden ? ' is-hidden' : ''}`}
      role="group"
      aria-label="Colour points"
      tabIndex={-1}
      onPointerDown={onLayerPointerDown}
      style={{ '--ring-unit': ringUnit } as CSSProperties}
    >
      {selected && (
        <div
          className="pd-point-ring"
          aria-hidden="true"
          style={
            {
              left: `${selected.x * 100}%`,
              top: `${selected.y * 100}%`,
              '--spread': selected.spread,
              '--kx': Math.cos(knob),
              '--ky': Math.sin(knob),
            } as CSSProperties
          }
        >
          <span className="pd-point-knob" title="Drag to change the spread" onPointerDown={startSpread(selected)} />
        </div>
      )}
      {!hidden &&
        handles.map((h) => (
          <button
            key={h.id}
            type="button"
            className="pd-point"
            aria-pressed={h.id === selectedId}
            aria-label={`${h.label}${h.locked ? ', locked' : ''}`}
            aria-describedby={helpId}
            style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%`, '--dot': h.color } as CSSProperties}
            onPointerDown={startMove(h)}
            onKeyDown={onKeyDown(h)}
            onKeyUp={onKeyUp}
            onBlur={onKeyUp}
            onFocus={() => h.id !== selectedId && onSelect(h.id)}
          >
            <span className="pd-point-dot" />
            {h.locked && (
              <span className="pd-point-lock">
                <LockIcon size={9} />
              </span>
            )}
          </button>
        ))}
      <p id={helpId} className="visually-hidden">
        Drag or use the arrow keys to move (Shift for bigger steps). Square brackets change the spread. Delete removes the point.
      </p>
    </div>
  );
}
