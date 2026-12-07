/**
 * The history strip under the canvas (docs/sunset-spec.md section 5): every shuffle and variation as a
 * thumbnail. Click one to go back to it (one undo step), star it to keep it, and "Compare with starred"
 * shows a before/after over the canvas. The strip holds designs only; thumbnails are drawn when shown.
 */
import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StripEntry } from '../../core/strip.ts';
import { DesignThumb } from '../DesignThumb.tsx';
import { useDesign, useEditor, type AnyDesign } from '../editor.tsx';
import { CompareIcon, StarIcon } from '../icons.tsx';
import type { HistoryStrip as Strip } from '../../core/strip.ts';

const THUMB = { width: 44, height: 53 };

const sameDesign = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function StripItem({ entry, index, current, onOpen, onStar }: { entry: StripEntry<AnyDesign>; index: number; current: boolean; onOpen: () => void; onStar: () => void }) {
  const name = `${index + 1}: ${entry.label}`;
  return (
    <li className={`pd-strip-item${current ? ' is-current' : ''}${entry.starred ? ' is-starred' : ''}`}>
      <button type="button" className="pd-strip-thumb" aria-label={`Go back to ${name}`} aria-current={current || undefined} title={entry.label} onClick={onOpen}>
        <DesignThumb design={entry.design} width={THUMB.width} height={THUMB.height} />
      </button>
      <button
        type="button"
        className="pd-strip-star"
        aria-label={`Star ${name}`}
        aria-pressed={entry.starred}
        title={entry.starred ? 'Starred: kept in the strip. Click to unstar.' : 'Star to keep it'}
        onClick={onStar}
      >
        <StarIcon size={11} filled={entry.starred} />
      </button>
    </li>
  );
}

function StripBody({ strip }: { strip: Strip<AnyDesign> }) {
  const { openDesign, setCompareWith, compareWith } = useEditor();
  const entries = useStore(strip, (s) => s.entries);
  const design = useDesign((s) => s.design);
  const listRef = useRef<HTMLOListElement>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const currentIndex = entries.findIndex((e) => sameDesign(e.design, design));
  const starred = entries.filter((e) => e.starred);
  const unstarred = entries.length - starred.length;

  // New items arrive at the end: keep them in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollLeft = list.scrollWidth;
  }, [entries.length]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  if (entries.length === 0) {
    return <span className="pd-small pd-quiet">Shuffles and variations collect here. Star the ones you like to keep them.</span>;
  }

  return (
    <>
      <ol className="pd-strip-list" ref={listRef} aria-label="Recent designs">
        {entries.map((e, i) => (
          <StripItem
            key={e.id}
            entry={e}
            index={i}
            current={i === currentIndex}
            onOpen={() => openDesign(e.design, 'History')}
            onStar={() => strip.getState().toggleStar(e.id)}
          />
        ))}
        {currentIndex < 0 && (
          <li className="pd-strip-item is-current is-now">
            <span className="pd-strip-thumb" role="img" aria-label="Your design now (not in the strip yet)" title="Your design now">
              <DesignThumb design={design} width={THUMB.width} height={THUMB.height} />
            </span>
          </li>
        )}
      </ol>
      <div className="pd-strip-actions">
        <button
          type="button"
          className="pd-btn pd-btn--small"
          aria-pressed={compareWith !== null}
          disabled={starred.length === 0}
          title={starred.length === 0 ? 'Star a design in the strip first' : 'Show the starred design beside this one'}
          onClick={() => setCompareWith(compareWith ? null : starred[starred.length - 1].design)}
        >
          <CompareIcon size={14} />
          Compare with starred
        </button>
        {unstarred > 0 &&
          (confirmClear ? (
            <button
              type="button"
              className="pd-btn pd-btn--small"
              onClick={() => {
                strip.getState().clearUnstarred();
                setConfirmClear(false);
              }}
            >
              Clear {unstarred} unstarred?
            </button>
          ) : (
            <button type="button" className="pd-link pd-small" onClick={() => setConfirmClear(true)}>
              Clear
            </button>
          ))}
      </div>
    </>
  );
}

export function HistoryStrip() {
  const { strip } = useEditor();
  if (!strip) return null;
  return (
    <section className="pd-history" aria-label="History">
      <h2 className="pd-small pd-strong pd-quiet pd-history-title">History</h2>
      <StripBody strip={strip} />
    </section>
  );
}
