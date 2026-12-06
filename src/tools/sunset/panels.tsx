/**
 * Sunset's panels for the editor shell: the type picker, the canvas with its colour points, and the
 * inspector (selected point, then Shape, Effects and Adjust). The Colours dock is in colours.tsx.
 */
import { useId, useState, type KeyboardEvent } from 'react';
import { oklchToHex } from '../../core/color.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import type { QualityLevel } from '../../core/settings.ts';
import type { Renderer } from '../../core/render/renderer.ts';
import { PointLayer, type CanvasHandle } from '../../ui/canvas/PointLayer.tsx';
import { ColorField } from '../../ui/controls/ColorField.tsx';
import { parseNumber } from '../../ui/controls/format.ts';
import { SectionPanel } from '../../ui/controls/SectionPanel.tsx';
import { ValueSlider } from '../../ui/controls/ValueSlider.tsx';
import { PHONE_QUERY, useMediaQuery } from '../../ui/hooks.ts';
import { LockIcon, ResetIcon, UnlockIcon } from '../../ui/icons.tsx';
import { CanvasStage, PreviewCanvas } from '../../ui/shell/CanvasStage.tsx';
import { ratioLabel } from '../../ui/shell/RatioPicker.tsx';
import { Tabs } from '../../ui/Tabs.tsx';
import { comingLater } from '../../ui/toast.tsx';
import { useSelected, useSunset, useSunsetActions, useSunsetState } from './context.tsx';
import { MAX_POINTS, pointLock, SPREAD_MAX, SPREAD_MIN, sunsetScene } from './design.ts';
import { canAddPoint, canRemovePoint } from './edit.ts';

/** Ring radius at spread 1 on the canvas, in units of the shorter side. */
const RING_UNIT = 0.16;
/** Caption size: the longest side used to describe the canvas, as in the mockup (1080 × 1920). */
const CAPTION_SIDE = 1920;

/** The five gradient types with the mockup's mini previews. Freeform is live; the others arrive in step 1.3. */
const TYPES = [
  { id: 'classic', label: 'Classic', preview: 'linear-gradient(160deg, #5B2A86, #E8456B 55%, #FFC93C)' },
  {
    id: 'freeform',
    label: 'Freeform',
    preview:
      'radial-gradient(circle at 25% 25%, #C2187A, rgba(194,24,122,0) 55%), radial-gradient(circle at 70% 40%, #E8456B, rgba(232,69,107,0) 55%), radial-gradient(circle at 45% 85%, #FFC93C, rgba(255,201,60,0) 50%), #5B2A86',
  },
  {
    id: 'blobs',
    label: 'Blobs',
    preview: 'radial-gradient(circle at 30% 35%, #E8456B, rgba(232,69,107,0) 50%), radial-gradient(circle at 70% 70%, #F7931E, rgba(247,147,30,0) 50%), #3B1D63',
  },
  { id: 'flow', label: 'Flow', preview: 'linear-gradient(100deg, #1E0B35 0%, #C2187A 28%, #1E0B35 46%, #F7931E 70%, #1E0B35 92%)' },
  { id: 'soft', label: 'Soft shape', preview: 'radial-gradient(ellipse 32% 62% at 50% 55%, #FFC93C, #E8456B 55%, rgba(232,69,107,0) 80%), #4B3FD8' },
];

const PRESETS = ['Dusk', 'Peach glow', 'Neon night', 'Pastel'];

export function TypePicker({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <>
      <div className="sunset-group">
        <Heading className="pd-panel-title">Gradient type</Heading>
        <div className="pd-tiles">
          {TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="pd-tile"
              aria-pressed={t.id === 'freeform'}
              onClick={() => t.id !== 'freeform' && comingLater(t.label, '1.3')}
            >
              <span className="pd-tile-preview" aria-hidden="true" style={{ background: t.preview }} />
              {t.label}
            </button>
          ))}
        </div>
        <p className="pd-placeholder">Freeform is ready. Classic, Blobs, Flow and Soft shape arrive in step 1.3.</p>
      </div>
      <div className="sunset-group">
        <Heading className="pd-panel-title">Freeform presets</Heading>
        <div className="pd-chips">
          {PRESETS.map((p) => (
            <button key={p} type="button" className="pd-chip" onClick={() => comingLater('Presets', '1.3')}>
              {p}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function LibraryPlaceholder() {
  return <p className="pd-placeholder">Your saved designs and presets will live here (step 1.5). Autosave already keeps your current design on this device.</p>;
}

export function LeftPanel() {
  const [tab, setTab] = useState('types');
  return (
    <Tabs
      label="Left panel"
      variant="pill"
      selected={tab}
      onSelect={setTab}
      tabs={[
        { id: 'types', label: 'Types', content: <TypePicker /> },
        { id: 'library', label: 'Library', content: <LibraryPlaceholder /> },
      ]}
    />
  );
}

// ---------- Canvas ----------

export function SunsetCanvas({ ready, quality, onRenderer }: { ready: boolean; quality: QualityLevel; onRenderer: (r: Renderer | null) => void }) {
  const { selection, selectPoint } = useSunset();
  const actions = useSunsetActions();
  const design = useSunsetState((s) => s.design);
  const locks = useSunsetState((s) => s.locks);
  const touch = useMediaQuery('(pointer: coarse)');
  const phone = useMediaQuery(PHONE_QUERY);
  const [hidden, setHidden] = useState(false);
  const scene = sunsetScene(design, quality);
  const caption = sizeForRatio(design.ratio, CAPTION_SIDE);
  const { palette, points } = design.data;

  const handles: CanvasHandle[] = points.map((p, i) => {
    const colour = palette.find((c) => c.id === p.colorId) ?? palette[0];
    const hex = oklchToHex(colour.color);
    return { id: p.id, x: p.x, y: p.y, spread: p.spread, color: hex, label: `Point ${i + 1}, ${hex.toUpperCase()}`, locked: locks.includes(pointLock(p.id)) };
  });

  const full = points.length >= MAX_POINTS;
  const hint = full ? 'up to 8 points' : `${touch ? 'double-tap' : 'double-click'} empty space to add a point`;

  return (
    <CanvasStage
      ratio={design.ratio}
      caption={
        <>
          {caption.width} × {caption.height} · {ratioLabel(design.ratio)}
          {!phone && <> · {hint}</>}
          <button type="button" className="pd-link sunset-hide" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
            {hidden ? 'Show points' : 'Hide points'}
          </button>
        </>
      }
    >
      {ready && <PreviewCanvas scene={scene} ratio={design.ratio} quality={quality} label="Gradient preview" onRenderer={onRenderer} />}
      {ready && (
        <PointLayer
          handles={handles}
          selectedId={selection.pointId}
          onSelect={selectPoint}
          onMove={actions.movePoint}
          onSpread={actions.setSpread}
          onAdd={full ? undefined : (spot) => void actions.addPointAt(spot)}
          onRemove={actions.removePoint}
          spreadRange={[SPREAD_MIN, SPREAD_MAX]}
          ringUnit={RING_UNIT}
          hidden={hidden}
        />
      )}
    </CanvasStage>
  );
}

// ---------- Inspector ----------

/** A percentage box for X or Y: type a number, or use the up and down arrows (Shift for 10). */
function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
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

export function PointPanel({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const actions = useSunsetActions();
  const { point, pointIndex, colour, colourIndex, data } = useSelected();
  const locked = useSunsetState((s) => (point ? s.locks.includes(pointLock(point.id)) : false));
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const headingId = useId();

  if (!point) {
    return (
      <section className="pd-section" aria-labelledby={headingId}>
        <div className="pd-section-head">
          <Heading id={headingId} className="pd-section-title">
            Colour points
          </Heading>
        </div>
        <p className="pd-small pd-quiet">
          Select a point on the canvas to change its colour, place and spread. Double-click (or double-tap) empty space to add one; a design holds 2 to 8 points.
        </p>
        <button
          type="button"
          className="pd-btn"
          disabled={!canAddPoint(data)}
          onClick={() => void actions.addColour()}
        >
          Add a point
        </button>
      </section>
    );
  }

  return (
    <section className="pd-section sunset-point" aria-labelledby={headingId}>
      <div className="pd-section-head">
        <Heading id={headingId} className="pd-section-title">
          Point {pointIndex + 1}
        </Heading>
        <span className="pd-section-tools">
          <button
            type="button"
            className="pd-mini pd-mini--filled pd-lock"
            aria-label={`Lock point ${pointIndex + 1}`}
            aria-pressed={locked}
            title={locked ? 'Locked: shuffle leaves its place and spread alone' : 'Lock so shuffle leaves its place and spread alone'}
            onClick={() => actions.toggleLock(pointLock(point.id))}
          >
            {locked ? <LockIcon size={13} /> : <UnlockIcon size={13} />}
          </button>
          <button
            type="button"
            className="pd-mini pd-mini--filled"
            aria-label={`Remove point ${pointIndex + 1}`}
            title={canRemovePoint(data) ? 'Remove this point (Delete)' : 'A design keeps at least two points'}
            disabled={!canRemovePoint(data)}
            onClick={() => actions.removePoint(point.id)}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </span>
      </div>
      <div className="sunset-point-grid">
        <div className="sunset-field">
          <span className="pd-small pd-quiet">Colour {colourIndex + 1}</span>
          <ColorField label={`Colour ${colourIndex + 1}`} value={colour.color} onChange={(c) => actions.setColour(colour.id, c, `Colour ${colourIndex + 1}`)} />
        </div>
        <PercentField label="X" value={point.x} onChange={(x) => actions.movePoint(point.id, { x, y: point.y })} />
        <PercentField label="Y" value={point.y} onChange={(y) => actions.movePoint(point.id, { x: point.x, y })} />
      </div>
      <div className="sunset-spread">
        <ValueSlider
          label="Spread"
          value={point.spread}
          min={SPREAD_MIN}
          max={SPREAD_MAX}
          step={0.05}
          scale={100}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => actions.setSpread(point.id, v)}
        />
        <button
          type="button"
          className="pd-mini"
          aria-label="Reset spread"
          title="Back to 100%"
          hidden={point.spread === 1}
          onClick={() => actions.setSpread(point.id, 1)}
        >
          <ResetIcon size={13} />
        </button>
      </div>
      {data.points.filter((p) => p.colorId === colour.id).length > 1 && (
        <p className="pd-small pd-quiet">Other points use this colour too; changing it changes them all.</p>
      )}
    </section>
  );
}

export function Inspector() {
  return (
    <>
      <PointPanel />
      <SectionPanel sectionId="shape" headingLevel={2} />
      <SectionPanel sectionId="effects" headingLevel={2} />
      <div className="pd-section sunset-adjust">
        <h2 className="pd-section-title">Adjust</h2>
        <button type="button" className="pd-link" onClick={() => comingLater('Adjustments', '1.4')}>
          Hue, saturation, contrast ›
        </button>
      </div>
    </>
  );
}
