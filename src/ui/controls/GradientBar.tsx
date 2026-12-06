/**
 * A gradient bar with draggable colour stops (the gradient map dock, Classic's stops). Tool-neutral: the
 * tool hands in the stops and the bar's look, and what to do when they change.
 *
 * - Drag a stop sideways to move it (mouse, pen or finger). One drag is one undo step (engine rule 3).
 * - Double-click or double-tap the bar to add a stop there.
 * - Keyboard on a focused stop: Left and Right move it by 1 % (Shift for 5 %), Home and End send it to
 *   an end, Delete removes it, Escape lets go of it.
 *
 * Positions are 0–1 from the left end of the bar.
 */
import { useId, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { createDoubleTap } from '../canvas/geometry.ts';
import { useGesture } from '../editor.tsx';

export interface BarStop {
  readonly id: string;
  /** 0–1 along the bar. */
  readonly position: number;
  /** CSS colour of the stop's dot. */
  readonly color: string;
  /** Accessible name, for example "Stop 2 at 30 %, #C2187A". */
  readonly label: string;
}

export interface GradientBarProps {
  readonly stops: readonly BarStop[];
  /** CSS background of the bar (drawn over a checkerboard, so transparency shows). */
  readonly background: string;
  readonly selectedId: string | null;
  /** Accessible name of the bar, for example "Gradient map". */
  readonly label: string;
  onSelect(id: string | null): void;
  onMove(id: string, position: number): void;
  /** Double-click or double-tap on the bar. Leave out to switch adding off. */
  onAdd?(position: number): void;
  onRemove?(id: string): void;
  /** The bar's track, for tools that let things be dropped onto it. */
  readonly trackRef?: RefObject<HTMLDivElement | null>;
  /** Name of the undo step for a drag. */
  readonly moveLabel?: string;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** A pointer position as 0–1 along an element. */
export function positionOnBar(el: HTMLElement, clientX: number): number {
  const box = el.getBoundingClientRect();
  return clamp01((clientX - box.left) / Math.max(1, box.width));
}

/** True when a pointer is over the element (with a little room above and below, for fingers). */
export function overBar(el: HTMLElement, clientX: number, clientY: number, slack = 24): boolean {
  const box = el.getBoundingClientRect();
  return clientX >= box.left - 8 && clientX <= box.right + 8 && clientY >= box.top - slack && clientY <= box.bottom + slack;
}

export function GradientBar(props: GradientBarProps) {
  const { stops, background, selectedId, label, onSelect, onMove, onAdd, onRemove } = props;
  const ownTrack = useRef<HTMLDivElement>(null);
  const trackRef = props.trackRef ?? ownTrack;
  const groupRef = useRef<HTMLDivElement>(null);
  const move = useGesture(props.moveLabel ?? 'Move stop');
  const tap = useMemo(() => createDoubleTap(), []);
  const helpId = useId();

  const onTrackDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (tap.press(e.timeStamp, e.clientX, e.clientY) && onAdd) {
      e.preventDefault();
      onAdd(positionOnBar(e.currentTarget, e.clientX));
    }
  };

  const startMove = (stop: BarStop) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    tap.reset();
    const button = e.currentTarget;
    button.focus({ preventScroll: true });
    onSelect(stop.id);
    const track = trackRef.current;
    if (!track) return;
    const box = track.getBoundingClientRect();
    // Keep the grab offset, so the stop does not jump under the pointer.
    const dx = e.clientX - (box.left + stop.position * box.width);
    button.setPointerCapture(e.pointerId);
    const onPointerMove = (ev: PointerEvent) => {
      move.begin();
      onMove(stop.id, clamp01((ev.clientX - dx - box.left) / Math.max(1, box.width)));
    };
    const end = () => {
      button.removeEventListener('pointermove', onPointerMove);
      button.removeEventListener('pointerup', end);
      button.removeEventListener('pointercancel', end);
      button.removeEventListener('lostpointercapture', end);
      move.end();
    };
    button.addEventListener('pointermove', onPointerMove);
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('lostpointercapture', end);
  };

  const onKeyDown = (stop: BarStop) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    let to: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to = stop.position - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to = stop.position + step;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = 1;
    if (to !== null) {
      e.preventDefault();
      move.begin();
      onMove(stop.id, clamp01(Math.round(to * 1000) / 1000));
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) {
      e.preventDefault();
      onRemove(stop.id);
      groupRef.current?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onSelect(null);
      e.currentTarget.blur();
    }
  };

  return (
    <div ref={groupRef} className="pd-gbar" role="group" aria-label={label} tabIndex={-1}>
      <div ref={trackRef} className="pd-gbar-track" onPointerDown={onTrackDown}>
        <div className="pd-gbar-fill" style={{ background }} />
      </div>
      <div className="pd-gbar-stops">
        {stops.map((s) => (
          <button
            key={s.id}
            type="button"
            className="pd-gbar-stop"
            aria-pressed={s.id === selectedId}
            aria-label={s.label}
            aria-describedby={helpId}
            style={{ left: `${s.position * 100}%`, '--dot': s.color } as CSSProperties}
            onPointerDown={startMove(s)}
            onKeyDown={onKeyDown(s)}
            onKeyUp={() => move.end()}
            onBlur={() => move.end()}
            onFocus={() => s.id !== selectedId && onSelect(s.id)}
          />
        ))}
      </div>
      <p id={helpId} className="visually-hidden">
        Drag, or use the left and right arrow keys to move the stop (Shift for bigger steps). Delete removes it.
      </p>
    </div>
  );
}
