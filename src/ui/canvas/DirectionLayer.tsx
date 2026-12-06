/**
 * Two on-canvas handles joined by a line: a centre and a knob that sets direction and size (Classic
 * gradients). Tool-neutral: the tool turns the knob's spot into an angle and a size.
 *
 * - Drag the centre or the knob (mouse, pen or finger). One drag is one undo step (engine rule 3).
 * - Keyboard on a focused handle: arrows move it by 1 % of the canvas (Shift for 5 %), Escape lets go.
 *
 * Spots are 0–1 across and down the canvas. The knob may lie outside the canvas (a gradient larger than
 * the canvas); it is then drawn at the edge, on the line from the centre.
 */
import { useId, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useGesture } from '../editor.tsx';
import { nudgeSpot, spotInBox, type Spot } from './geometry.ts';

export interface DirectionLayerProps {
  readonly centre: Spot;
  readonly knob: Spot;
  onCentre(spot: Spot): void;
  onKnob(spot: Spot): void;
  /** Accessible names, for example "Gradient centre" and "Gradient end: angle and size". */
  readonly centreLabel: string;
  readonly knobLabel: string;
  /** Hides the handles to show the clean picture. */
  readonly hidden?: boolean;
  readonly centreStep?: string;
  readonly knobStep?: string;
}

/** Where a spot outside the canvas meets the canvas edge, on the line from the centre. */
export function clipToCanvas(centre: Spot, spot: Spot): Spot {
  const dx = spot.x - centre.x;
  const dy = spot.y - centre.y;
  let t = 1;
  if (dx > 0 && spot.x > 1) t = Math.min(t, (1 - centre.x) / dx);
  if (dx < 0 && spot.x < 0) t = Math.min(t, -centre.x / dx);
  if (dy > 0 && spot.y > 1) t = Math.min(t, (1 - centre.y) / dy);
  if (dy < 0 && spot.y < 0) t = Math.min(t, -centre.y / dy);
  t = Math.max(0, t);
  return { x: centre.x + dx * t, y: centre.y + dy * t };
}

export function DirectionLayer(props: DirectionLayerProps) {
  const { centre, knob, onCentre, onKnob, hidden = false } = props;
  const layerRef = useRef<HTMLDivElement>(null);
  const centreGesture = useGesture(props.centreStep ?? 'Move centre');
  const knobGesture = useGesture(props.knobStep ?? 'Angle and size');
  const helpId = useId();
  const shown = clipToCanvas(centre, knob);

  const drag = (which: 'centre' | 'knob') => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const button = e.currentTarget;
    button.focus({ preventScroll: true });
    const box = layerRef.current!.getBoundingClientRect();
    const gesture = which === 'centre' ? centreGesture : knobGesture;
    const start = which === 'centre' ? centre : shown;
    // Keep the grab offset, so the handle does not jump under the pointer.
    const dx = e.clientX - (box.left + start.x * box.width);
    const dy = e.clientY - (box.top + start.y * box.height);
    button.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      gesture.begin();
      if (which === 'centre') onCentre(spotInBox(ev.clientX - dx, ev.clientY - dy, box));
      // The knob may go past the edge, so a gradient can be made larger than the canvas.
      else onKnob({ x: (ev.clientX - dx - box.left) / box.width, y: (ev.clientY - dy - box.top) / box.height });
    };
    const end = () => {
      button.removeEventListener('pointermove', onMove);
      button.removeEventListener('pointerup', end);
      button.removeEventListener('pointercancel', end);
      button.removeEventListener('lostpointercapture', end);
      gesture.end();
    };
    button.addEventListener('pointermove', onMove);
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('lostpointercapture', end);
  };

  const onKeyDown = (which: 'centre' | 'knob') => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.currentTarget.blur();
      return;
    }
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const by = moves[e.key];
    if (!by) return;
    e.preventDefault();
    if (which === 'centre') {
      const next = nudgeSpot(centre, e.key, e.shiftKey);
      if (next) {
        centreGesture.begin();
        onCentre(next);
      }
    } else {
      knobGesture.begin();
      onKnob({ x: knob.x + by[0], y: knob.y + by[1] });
    }
  };

  const end = () => {
    centreGesture.end();
    knobGesture.end();
  };

  return (
    <div ref={layerRef} className={`pd-points pd-direction${hidden ? ' is-hidden' : ''}`} role="group" aria-label="Gradient handles">
      {!hidden && (
        <>
          <svg className="pd-direction-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <line x1={centre.x * 100} y1={centre.y * 100} x2={shown.x * 100} y2={shown.y * 100} vectorEffect="non-scaling-stroke" />
          </svg>
          <button
            type="button"
            className="pd-point pd-direction-centre"
            aria-label={props.centreLabel}
            aria-describedby={helpId}
            style={{ left: `${centre.x * 100}%`, top: `${centre.y * 100}%` } as CSSProperties}
            onPointerDown={drag('centre')}
            onKeyDown={onKeyDown('centre')}
            onKeyUp={end}
            onBlur={end}
          >
            <span className="pd-direction-dot" />
          </button>
          <button
            type="button"
            className="pd-point pd-direction-knob"
            aria-label={props.knobLabel}
            aria-describedby={helpId}
            style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%` } as CSSProperties}
            onPointerDown={drag('knob')}
            onKeyDown={onKeyDown('knob')}
            onKeyUp={end}
            onBlur={end}
          >
            <span className="pd-direction-dot" />
          </button>
        </>
      )}
      <p id={helpId} className="visually-hidden">
        Drag, or use the arrow keys to move (Shift for bigger steps).
      </p>
    </div>
  );
}
