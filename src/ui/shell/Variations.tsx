/**
 * The 9-variations dialog (docs/sunset-spec.md section 5, mockup docs/ui-draft/Variations.dc.html): nine
 * shuffles around the current design at once. Pick one to see it large and use it, or "More like this" for
 * nine new nudges around it. The round counter shows how far the search has come. Locked settings stay the
 * same in every variation, and every variation goes into the history strip.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog } from '../Dialog.tsx';
import { DesignThumb } from '../DesignThumb.tsx';
import { useEditor, type AnyDesign } from '../editor.tsx';
import { PHONE_QUERY, useMediaQuery } from '../hooks.ts';
import { CloseIcon } from '../icons.tsx';
import { IntensitySlider, ScopeSelect } from './Shuffle.tsx';

const COUNT = 9;
const COLUMNS = 3;

interface Round {
  readonly n: number;
  readonly base: AnyDesign;
  /** What this round is around, for the subtitle: "your design" or "variation 5 from round 1". */
  readonly around: string;
  readonly items: readonly AnyDesign[];
}

function VariationsBody({ titleId, onClose }: { titleId: string; onClose: () => void }) {
  const { store, variants, record, openDesign } = useEditor();
  const phone = useMediaQuery(PHONE_QUERY);
  const [round, setRound] = useState<Round | null>(null);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const make = async (n: number, base: AnyDesign, around: string) => {
    setBusy(true);
    try {
      const items = await variants(base, COUNT);
      setRound({ n, base, around, items });
      setSelected(0);
      record([
        ...(n === 1 ? [{ design: base, label: 'Before variations' }] : []),
        ...items.map((design, i) => ({ design, label: `Variation ${i + 1} · round ${n}` })),
      ]);
      requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>('button')?.focus());
    } finally {
      setBusy(false);
    }
  };

  // Round 1 starts around the design in the editor (once, also when React runs effects twice in development).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void make(1, store.getState().design, 'your design');
  }, []);

  const items = round?.items ?? [];
  const chosen = items[selected];
  const use = (index = selected) => {
    const design = items[index];
    if (!design) return;
    openDesign(design, `Variation ${index + 1}`);
    onClose();
  };

  const onGridKey = (e: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
    let next = selected;
    if (e.key in moves) next = selected + moves[e.key];
    else if (/^[1-9]$/.test(e.key)) next = Number(e.key) - 1;
    else return;
    e.preventDefault();
    if (next < 0 || next >= items.length) return;
    setSelected(next);
    gridRef.current?.querySelectorAll<HTMLElement>('button')[next]?.focus();
  };

  const thumb = phone ? { width: 104, height: 150 } : { width: 110, height: 171 };
  const big = { width: 320, height: 533 };

  return (
    <div className="pd-variations">
      <header className="pd-dialog-head">
        <div className="pd-dialog-titles">
          <h1 id={titleId} className="pd-dialog-title">
            9 variations
          </h1>
          <span className="pd-small pd-quiet" aria-live="polite">
            {round ? `Round ${round.n} · around ${round.around}` : 'Making variations…'}
          </span>
        </div>
        <ScopeSelect />
        <IntensitySlider />
        <button type="button" className="pd-mini pd-mini--filled pd-dialog-close" aria-label="Close variations" onClick={onClose}>
          <CloseIcon size={14} />
        </button>
      </header>

      <div className="pd-variations-body" aria-busy={busy}>
        {!phone && (
          <figure className="pd-variations-big">
            {chosen ? <DesignThumb design={chosen} width={big.width} height={big.height} label={`Variation ${selected + 1}, large`} /> : <div className="pd-variations-wait" />}
            <figcaption className="pd-small pd-quiet">{chosen ? `Variation ${selected + 1} · selected` : ' '}</figcaption>
          </figure>
        )}
        <div className="pd-variations-grid" ref={gridRef} role="group" aria-label="Variations" onKeyDown={onGridKey}>
          {items.map((design, i) => (
            <button
              key={`${round?.n}-${i}`}
              type="button"
              className="pd-variation"
              aria-label={`Variation ${i + 1}`}
              aria-pressed={i === selected}
              title="Click to pick, double-click to use"
              onClick={() => setSelected(i)}
              onDoubleClick={() => use(i)}
            >
              <DesignThumb design={design} width={thumb.width} height={thumb.height} />
              <span className="pd-variation-n" aria-hidden="true">
                {i + 1}
              </span>
            </button>
          ))}
          {round && items.length === 0 && <p className="pd-small">Everything is locked, so there is nothing to vary. Unlock a setting, colour or point.</p>}
        </div>
      </div>

      <footer className="pd-dialog-foot">
        <span className="pd-small pd-quiet pd-grow">Locked settings stay the same in every variation. All 9 go into your history.</span>
        <button type="button" className="pd-btn" disabled={busy || !round} onClick={() => round && void make(round.n + 1, round.base, round.around)}>
          Shuffle 9 again
        </button>
        <button
          type="button"
          className="pd-btn pd-strong"
          disabled={busy || !chosen}
          onClick={() => round && chosen && void make(round.n + 1, chosen, `variation ${selected + 1} from round ${round.n}`)}
        >
          More like this
        </button>
        <button type="button" className="pd-btn pd-btn--accent" disabled={!chosen} onClick={() => use()}>
          Use variation {selected + 1}
        </button>
      </footer>
    </div>
  );
}

/** The dialog, opened from the top bar or the phone's action row. */
export function VariationsDialog() {
  const { variationsOpen, setVariationsOpen } = useEditor();
  const titleId = useId();
  return (
    <Dialog open={variationsOpen} onClose={() => setVariationsOpen(false)} labelledBy={titleId} className="pd-dialog--variations">
      <VariationsBody titleId={titleId} onClose={() => setVariationsOpen(false)} />
    </Dialog>
  );
}
