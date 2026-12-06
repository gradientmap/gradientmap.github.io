/** The shuffle row under the canvas (desktop) and the action row under the canvas (phone). */
import type { CSSProperties } from 'react';
import { useEditor } from '../editor.tsx';
import { GridIcon, ShuffleIcon } from '../icons.tsx';
import { comingLater } from '../toast.tsx';
import { UndoRedoButtons } from './TopBar.tsx';

const openVariations = () => comingLater('The 9-variation grid', '1.5');

export function ShuffleRow() {
  const { settings, shuffleScope, setShuffleScope, shuffleAmount, setShuffleAmount, shuffleInScope } = useEditor();
  return (
    <div className="pd-shuffle-row">
      <button type="button" className="pd-btn pd-btn--strong" onClick={shuffleInScope}>
        <ShuffleIcon />
        Shuffle
      </button>
      <label className="pd-inline-field">
        Shuffle
        <select className="pd-select" value={shuffleScope} onChange={(e) => setShuffleScope(e.target.value)}>
          <option value="all">Everything</option>
          {settings.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className="pd-inline-field">
        <span aria-hidden="true">Nudge</span>
        <input
          className="pd-slider pd-slider--short"
          type="range"
          min={0.05}
          max={1}
          step={0.05}
          value={shuffleAmount}
          aria-label="Shuffle strength, from nudge to wild"
          aria-valuetext={shuffleAmount < 0.35 ? 'Nudge' : shuffleAmount < 0.75 ? 'Medium' : 'Wild'}
          onChange={(e) => setShuffleAmount(Number(e.target.value))}
          style={{ '--fill': `${((shuffleAmount - 0.05) / 0.95) * 100}%` } as CSSProperties}
        />
        <span aria-hidden="true">Wild</span>
      </label>
      <button type="button" className="pd-btn pd-soon" onClick={openVariations}>
        <GridIcon size={15} />9 variations
      </button>
      <span className="pd-small pd-quiet">
        or press <kbd className="pd-kbd">Space</kbd>
      </span>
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
