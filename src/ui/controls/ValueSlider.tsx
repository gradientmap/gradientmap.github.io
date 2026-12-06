/**
 * A slider with an exact value box, for values that are not settings (a point's spread, a hue shift).
 * One drag or one held arrow key is one undo step, like the setting sliders.
 */
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useGesture } from '../editor.tsx';
import { parseNumber } from './format.ts';

const STEP_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

export function ValueSlider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  scale = 1,
  onGestureStart,
  onGestureEnd,
  hideLabel = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** How the value is shown, for example `v => \`${Math.round(v * 100)}%\``. */
  format: (value: number) => string;
  onChange: (value: number) => void;
  /** Typed numbers are divided by this (100 when `format` shows a fraction as a percentage). */
  scale?: number;
  /** Called when a drag or key press starts and ends (for relative tools such as a hue shift). */
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  hideLabel?: boolean;
}) {
  const gesture = useGesture(label);
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const active = useRef(false);

  const begin = () => {
    gesture.begin();
    if (active.current) return;
    active.current = true;
    onGestureStart?.();
  };
  const end = () => {
    gesture.end();
    if (!active.current) return;
    active.current = false;
    onGestureEnd?.();
  };

  const onPointerDown = () => {
    begin();
    const done = () => {
      end();
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
    };
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
  };

  const commit = () => {
    if (draft === null) return;
    const parsed = parseNumber(draft);
    if (parsed !== null) {
      begin();
      onChange(Math.min(max, Math.max(min, parsed / scale)));
      end();
    }
    setDraft(null);
  };

  const onFieldKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') setDraft(null);
  };

  return (
    <div className="pd-row pd-row--number">
      <label className={hideLabel ? 'visually-hidden' : 'pd-row-label'} htmlFor={id}>
        {label}
      </label>
      <span className="pd-row-control">
        <input
          id={id}
          className="pd-slider"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={format(value)}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerDown={onPointerDown}
          onKeyDown={(e) => STEP_KEYS.has(e.key) && begin()}
          onKeyUp={(e) => STEP_KEYS.has(e.key) && end()}
          onBlur={end}
          style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        />
        <input
          className="pd-value"
          type="text"
          inputMode="decimal"
          aria-label={`${label}, exact value`}
          value={draft ?? format(value)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={onFieldKey}
        />
      </span>
    </div>
  );
}
