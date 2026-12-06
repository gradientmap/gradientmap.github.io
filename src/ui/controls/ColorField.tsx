/**
 * A colour field: a swatch that opens the system colour picker, and a hex box. Used for colour settings
 * and for a tool's own colours (Sunset's palette). Everything picked while the picker is open is one undo
 * step; a typed hex code is one step. Hex codes round-trip exactly (see core/color.ts). Transparency is
 * kept when picking, since the system picker only knows solid colours.
 */
import { useEffect, useRef, useState } from 'react';
import { hexToOklch, oklchToHex, type Oklch } from '../../core/color.ts';
import { useGesture } from '../editor.tsx';

/** Reads a typed hex code, with or without "#". Null when it is not one. */
export function parseHex(text: string): Oklch | null {
  const t = text.trim();
  return hexToOklch(t.startsWith('#') ? t : `#${t}`);
}

export function ColorField({
  value,
  onChange,
  label,
  id,
  compact = false,
}: {
  value: Oklch;
  /** Called for every change. Picker changes arrive inside one undo step. */
  onChange: (color: Oklch) => void;
  /** Name of the colour, for example "Colour 2". Also names the undo step. */
  label: string;
  /** Id for the picker input, so a visible <label> can point at it. */
  id?: string;
  /** Hides the hex box (the swatch alone). */
  compact?: boolean;
}) {
  const gesture = useGesture(label);
  const pickerRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const hex = oklchToHex(value);

  // The picker sends many "input" events while dragging and one "change" when it closes.
  useEffect(() => {
    const picker = pickerRef.current!;
    const end = () => gesture.end();
    picker.addEventListener('change', end);
    return () => picker.removeEventListener('change', end);
  }, [gesture]);

  const commit = () => {
    const parsed = draft === null ? null : parseHex(draft);
    if (parsed) onChange(parsed);
    setDraft(null);
  };

  return (
    <span className="pd-color">
      <span className="pd-swatch" style={{ background: hex }}>
        <input
          ref={pickerRef}
          id={id}
          type="color"
          value={hex.slice(0, 7)}
          aria-label={`${label}, choose colour`}
          onInput={(e) => {
            const picked = hexToOklch(e.currentTarget.value);
            if (!picked) return;
            gesture.begin();
            onChange({ ...picked, alpha: value.alpha });
          }}
          onBlur={gesture.end}
        />
      </span>
      {!compact && (
        <input
          className="pd-value pd-hex"
          type="text"
          spellCheck={false}
          autoComplete="off"
          aria-label={`${label}, hex code`}
          aria-invalid={draft !== null && draft.trim() !== '' && parseHex(draft) === null}
          value={draft ?? hex.toUpperCase()}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setDraft(null);
          }}
        />
      )}
    </span>
  );
}
