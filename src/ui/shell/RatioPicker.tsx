/** Canvas ratio: 1:1, 4:5, 9:16, 16:9, 3:2 or a custom ratio. Changes go through the store, so they can be undone. */
import { useId, useState } from 'react';
import type { Ratio } from '../../core/design.ts';
import { useDesign, useEditor } from '../editor.tsx';
import { ChevronDownIcon } from '../icons.tsx';
import { Popover } from '../Popover.tsx';

export const RATIO_PRESETS: readonly Ratio[] = [
  { w: 1, h: 1 },
  { w: 4, h: 5 },
  { w: 9, h: 16 },
  { w: 16, h: 9 },
  { w: 3, h: 2 },
];

export const ratioLabel = (r: Ratio) => `${r.w}:${r.h}`;
const sameRatio = (a: Ratio, b: Ratio) => a.w * b.h === a.h * b.w;
export const MAX_RATIO_PART = 100;

function CustomRatioForm({ current, onDone }: { current: Ratio; onDone: () => void }) {
  const { store } = useEditor();
  const [w, setW] = useState(String(current.w));
  const [h, setH] = useState(String(current.h));
  const id = useId();
  const parse = (t: string) => {
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) && n > 0 && n <= MAX_RATIO_PART ? n : null;
  };
  const pw = parse(w);
  const ph = parse(h);
  const valid = pw !== null && ph !== null;

  return (
    <form
      className="pd-popover-body"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        store.getState().setRatio({ w: pw, h: ph });
        onDone();
      }}
    >
      <p className="pd-popover-title" id={`${id}-t`}>
        Custom ratio
      </p>
      <div className="pd-ratio-fields" role="group" aria-labelledby={`${id}-t`}>
        <label className="pd-field">
          Width
          <input className="pd-input" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} />
        </label>
        <span aria-hidden="true">:</span>
        <label className="pd-field">
          Height
          <input className="pd-input" inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} />
        </label>
      </div>
      {!valid && <p className="pd-small pd-quiet">Use numbers from 0.1 to {MAX_RATIO_PART}.</p>}
      <button type="submit" className="pd-btn pd-btn--accent" aria-disabled={!valid}>
        Use this ratio
      </button>
    </form>
  );
}

export function RatioPicker({ compact }: { compact: boolean }) {
  const { store } = useEditor();
  const ratio = useDesign((s) => s.design.ratio);
  const preset = RATIO_PRESETS.find((r) => sameRatio(r, ratio));
  const name = useId();

  if (compact) {
    return (
      <Popover
        title="Canvas ratio"
        align="start"
        buttonClassName="pd-chip"
        buttonLabel={`Canvas ratio ${ratioLabel(ratio)}. Change`}
        button={
          <>
            {ratioLabel(ratio)} <ChevronDownIcon size={14} />
          </>
        }
      >
        {(close) => (
          <div className="pd-popover-body">
            <fieldset className="pd-fieldset">
              <legend className="pd-popover-title">Canvas ratio</legend>
              <div className="pd-radio-list">
                {RATIO_PRESETS.map((r) => (
                  <label key={ratioLabel(r)} className="pd-radio">
                    <input
                      type="radio"
                      name={name}
                      checked={preset === r}
                      onChange={() => {
                        store.getState().setRatio(r);
                        close();
                      }}
                    />
                    {ratioLabel(r)}
                  </label>
                ))}
              </div>
            </fieldset>
            <CustomRatioForm current={ratio} onDone={close} />
          </div>
        )}
      </Popover>
    );
  }

  return (
    <div className="pd-ratio">
      <div className="pd-segmented">
        <div className="pd-seg-group" role="radiogroup" aria-label="Canvas ratio">
          {RATIO_PRESETS.map((r) => (
            <label key={ratioLabel(r)} className="pd-seg">
              <input className="visually-hidden" type="radio" name={name} checked={preset === r} onChange={() => store.getState().setRatio(r)} />
              <span>{ratioLabel(r)}</span>
            </label>
          ))}
        </div>
        <Popover
          title="Custom ratio"
          buttonClassName={`pd-seg pd-seg-button${preset ? '' : ' is-selected'}`}
          buttonLabel={preset ? 'Custom ratio' : `Custom ratio, now ${ratioLabel(ratio)}`}
          button={preset ? 'Custom' : ratioLabel(ratio)}
        >
          {(close) => <CustomRatioForm current={ratio} onDone={close} />}
        </Popover>
      </div>
    </div>
  );
}
