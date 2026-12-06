/** Small input fields Sunset's panels share. */
import { useId, useState, type KeyboardEvent } from 'react';
import { parseNumber } from '../../ui/controls/format.ts';

/**
 * A percentage box for a 0–1 value (X, Y, a stop's position or opacity): type a number, or use the up and
 * down arrows (Shift for 10).
 */
export function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = `${Math.round(value * 1000) / 10}%`;
  const commit = () => {
    const parsed = draft === null ? null : parseNumber(draft);
    if (parsed !== null) onChange(parsed / 100);
    setDraft(null);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') setDraft(null);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      setDraft(null);
      onChange(value + (e.shiftKey ? 0.1 : 0.01) * (e.key === 'ArrowUp' ? 1 : -1));
    }
  };
  return (
    <label className="sunset-field" htmlFor={id}>
      <span className="pd-small pd-quiet">{label}</span>
      <input id={id} className="pd-value sunset-percent" type="text" inputMode="decimal" value={draft ?? shown} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={onKey} />
    </label>
  );
}
