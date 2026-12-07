/** A small set of choices shown as segmented buttons (radio buttons underneath), with a quiet label. */
import { useId } from 'react';

export function Segmented<V extends string>({
  label,
  value,
  options,
  onChange,
  row = false,
}: {
  label: string;
  /** Label beside the buttons instead of above them. */
  row?: boolean;
  value: V;
  options: readonly { readonly value: V; readonly label: string }[];
  onChange: (value: V) => void;
}) {
  const name = useId();
  const labelId = `${name}-label`;
  return (
    <div className={row ? "pd-field-row" : "pd-field-stack"}>
      <span className="pd-small pd-quiet" id={labelId}>
        {label}
      </span>
      <div className="pd-segmented" role="radiogroup" aria-labelledby={labelId}>
        {options.map((o) => (
          <label key={o.value} className="pd-seg">
            <input className="visually-hidden" type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
