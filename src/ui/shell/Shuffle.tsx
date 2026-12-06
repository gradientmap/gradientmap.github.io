/**
 * Shuffle controls. Desktop: three icon buttons in the centre of the top bar (Shuffle, 9 variations,
 * Shuffle options) with descriptions on hover; the options open a floating Shuffle window.
 * Phone: the action row under the canvas. Also the history strip placeholder.
 */
import { useRef, useState, type CSSProperties } from 'react';
import { useEditor } from '../editor.tsx';
import { FloatingPanel } from '../FloatingPanel.tsx';
import { GridIcon, ShuffleIcon, SlidersIcon } from '../icons.tsx';
import { comingLater } from '../toast.tsx';
import { TipButton } from '../Tooltip.tsx';
import { UndoRedoButtons } from './UndoRedo.tsx';

const openVariations = () => comingLater('The 9-variation grid', '1.5');

function useScopeName() {
  const { settings, shuffleScope } = useEditor();
  return settings.sections.find((s) => s.id === shuffleScope)?.label;
}

/** Scope and strength: what shuffle changes and how far. Lives in the floating Shuffle window. */
function ShuffleOptions() {
  const { settings, shuffleScope, setShuffleScope, shuffleAmount, setShuffleAmount, shuffleInScope } = useEditor();
  const strength = shuffleAmount < 0.35 ? 'Nudge' : shuffleAmount < 0.75 ? 'Medium' : 'Wild';
  return (
    <div className="pd-float-stack">
      <fieldset className="pd-fieldset">
        <legend className="pd-popover-title">What to shuffle</legend>
        <div className="pd-radio-list">
          {[{ id: 'all', label: 'Everything' }, ...settings.sections].map((s) => (
            <label key={s.id} className="pd-radio">
              <input type="radio" name="pd-shuffle-scope" checked={shuffleScope === s.id} onChange={() => setShuffleScope(s.id)} />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="pd-popover-title" htmlFor="pd-shuffle-strength">
          How far
        </label>
        <div className="pd-inline-field pd-strength">
          <span aria-hidden="true">Nudge</span>
          <input
            id="pd-shuffle-strength"
            className="pd-slider"
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={shuffleAmount}
            aria-valuetext={strength}
            onChange={(e) => setShuffleAmount(Number(e.target.value))}
            style={{ '--fill': `${((shuffleAmount - 0.05) / 0.95) * 100}%` } as CSSProperties}
          />
          <span aria-hidden="true">Wild</span>
        </div>
      </div>
      <p className="pd-small pd-quiet">
        Locked settings never change. Press <kbd className="pd-kbd">Space</kbd> on the canvas to shuffle. Colour modes, no near-repeats and
        more arrive in step 1.5.
      </p>
      <button type="button" className="pd-btn pd-btn--accent" onClick={shuffleInScope}>
        <ShuffleIcon />
        Shuffle now
      </button>
    </div>
  );
}

export function ShuffleTools() {
  const { shuffleInScope } = useEditor();
  const scope = useScopeName();
  const [open, setOpen] = useState(false);
  const optionsRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="pd-shuffle-tools" role="group" aria-label="Shuffle">
      <TipButton
        className="pd-icon-btn pd-icon-btn--strong"
        label={scope ? `Shuffle ${scope.toLowerCase()}` : 'Shuffle'}
        hint={`New values for ${scope ? `the ${scope.toLowerCase()} settings` : 'everything'} that isn’t locked.`}
        shortcut="Space"
        onClick={shuffleInScope}
      >
        <ShuffleIcon />
      </TipButton>
      <TipButton className="pd-icon-btn" label="9 variations" hint="Nine takes on this design to pick from (step 1.5)." onClick={openVariations}>
        <GridIcon />
      </TipButton>
      <TipButton
        buttonRef={optionsRef}
        className="pd-icon-btn"
        label="Shuffle options"
        hint="Choose what shuffles and how far."
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <SlidersIcon />
      </TipButton>
      <FloatingPanel
        id="shuffle"
        title="Shuffle"
        open={open}
        onClose={() => setOpen(false)}
        initial={() => {
          const r = optionsRef.current?.getBoundingClientRect();
          return { x: (r?.left ?? 200) - 120, y: (r?.bottom ?? 56) + 10 };
        }}
      >
        <ShuffleOptions />
      </FloatingPanel>
    </div>
  );
}

export function PhoneActions() {
  const { shuffleInScope } = useEditor();
  return (
    <div className="pd-phone-actions">
      <button type="button" className="pd-btn pd-btn--strong pd-btn--wide" onClick={shuffleInScope}>
        <ShuffleIcon size={18} />
        Shuffle
      </button>
      <button type="button" className="pd-icon-btn pd-soon" aria-label="9 variations" onClick={openVariations}>
        <GridIcon size={17} />
      </button>
      <UndoRedoButtons size={17} />
    </div>
  );
}

/** History strip placeholder: shuffles and variations collect here from step 1.5. */
export function HistoryStrip() {
  return (
    <div className="pd-history">
      <span className="pd-small pd-strong pd-quiet">History</span>
      <div className="pd-history-slots" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="pd-history-slot" />
        ))}
      </div>
      <span className="pd-small pd-quiet">Shuffles will collect here, with a star to keep favourites (step 1.5).</span>
    </div>
  );
}
