/** Canvas ratio: 1:1, 4:5, 9:16, 16:9, 3:2 or a custom ratio. Changes go through the store, so they can be undone. */
import { useEffect, useId, useRef, useState } from 'react';
import type { Ratio } from '../../core/design.ts';
import { useDesign, useEditor } from '../editor.tsx';
import { ChevronDownIcon, ChevronRightIcon } from '../icons.tsx';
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

  return <DesktopRatioPicker ratio={ratio} preset={preset} />;
}

/** How long the expanded ratio list stays after the pointer leaves it. */
export const RATIO_COLLAPSE_MS = 2500;
/** Length of the slide-open animation (matches .pd-ratio-tray in kit.css). */
const TRAY_SLIDE_MS = 240;

/**
 * Desktop: a small chip showing the current ratio. Clicking it opens the choices to its right, inside the
 * top bar, pushing the shuffle buttons aside; they fold away a few seconds after the pointer leaves, when
 * focus moves elsewhere, or on Escape, and the shuffle buttons slide back.
 */
function DesktopRatioPicker({ ratio, preset }: { ratio: Ratio; preset: Ratio | undefined }) {
  const { store } = useEditor();
  const [open, setOpen] = useState(false);
  // While sliding, the tray clips its contents; once open it stops clipping so the Custom form can show.
  const [settled, setSettled] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const name = useId();
  const trayId = useId();

  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);

  useEffect(() => {
    setSettled(false);
    if (!open) return;
    const t = setTimeout(() => setSettled(true), TRAY_SLIDE_MS);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      // The custom ratio form opens in a popover inside the root, so it counts as inside.
      if (!rootRef.current?.contains(target)) close(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const close = (focusChip: boolean) => {
    cancel();
    setOpen(false);
    if (focusChip) chipRef.current?.focus();
  };

  const schedule = () => {
    cancel();
    timer.current = setTimeout(() => {
      const root = rootRef.current;
      // Keep it open while the custom ratio form is showing.
      if (root?.querySelector('.pd-ratio-tray [aria-expanded="true"]')) return schedule();
      close(!!root?.contains(document.activeElement));
    }, RATIO_COLLAPSE_MS);
  };

  return (
    <div
      ref={rootRef}
      className={`pd-ratio${open ? ' is-open' : ''}`}
      onPointerEnter={cancel}
      onPointerLeave={() => open && schedule()}
      onBlur={(e) => {
        // Tabbing away folds it. Clicks are handled by the outside-click listener, because clicking a
        // label briefly moves focus to nothing (relatedTarget null) before the radio is chosen.
        const next = e.relatedTarget as Node | null;
        if (open && next && !rootRef.current?.contains(next)) close(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open && !(e.target as HTMLElement).closest('.pd-popover')) close(true);
      }}
    >
      <button
        ref={chipRef}
        type="button"
        className="pd-chip pd-ratio-chip"
        aria-expanded={open}
        aria-controls={trayId}
        aria-label={`Canvas ratio ${ratioLabel(ratio)}. ${open ? 'Hide' : 'Show'} ratio choices`}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        {ratioLabel(ratio)}
        <ChevronRightIcon size={14} />
      </button>
      <div id={trayId} className={`pd-ratio-tray${settled ? ' is-settled' : ''}`} inert={!open}>
        <div className="pd-ratio-tray-inner">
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
              {(done) => <CustomRatioForm current={ratio} onDone={done} />}
            </Popover>
          </div>
        </div>
      </div>
    </div>
  );
}
