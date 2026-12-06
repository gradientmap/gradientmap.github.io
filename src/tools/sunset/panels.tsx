/**
 * Sunset's panels for the editor shell: the type picker with presets, the canvas with the current type's
 * handles, the inspector (selected point for Freeform or the outline for Soft shape, then Shape, Effects
 * and Adjust) and the Colours dock
 * the current type uses (colours.tsx for Freeform points, gradient.tsx for the gradient bar).
 */
import { useId, useMemo, useState } from 'react';
import { oklchToHex } from '../../core/color.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import type { QualityLevel } from '../../core/settings.ts';
import type { Renderer } from '../../core/render/renderer.ts';
import { DirectionLayer } from '../../ui/canvas/DirectionLayer.tsx';
import { PointLayer, type CanvasHandle } from '../../ui/canvas/PointLayer.tsx';
import { ShapeLayer } from '../../ui/canvas/ShapeLayer.tsx';
import { ColorField } from '../../ui/controls/ColorField.tsx';
import { SectionPanel } from '../../ui/controls/SectionPanel.tsx';
import { ValueSlider } from '../../ui/controls/ValueSlider.tsx';
import { PHONE_QUERY, useMediaQuery } from '../../ui/hooks.ts';
import { LockIcon, ResetIcon, UnlockIcon } from '../../ui/icons.tsx';
import { CanvasStage, PreviewCanvas } from '../../ui/shell/CanvasStage.tsx';
import { ratioLabel } from '../../ui/shell/RatioPicker.tsx';
import { Tabs } from '../../ui/Tabs.tsx';
import { comingLater } from '../../ui/toast.tsx';
import { ColoursDock } from './colours.tsx';
import { useSelected, useSunset, useSunsetActions, useSunsetState } from './context.tsx';
import {
  MAX_POINTS,
  MAX_SHAPE_POINTS,
  MIN_SHAPE_POINTS,
  OUTLINE_LOCK,
  pointLock,
  SPREAD_MAX,
  SPREAD_MIN,
  SUNSET_TYPES,
  sunsetScene,
  usesStops,
  type SunsetType,
  type SunsetValues,
} from './design.ts';
import { canAddPoint, canAddShapeDot, canRemovePoint, canRemoveShapeDot } from './edit.ts';
import { PercentField } from './fields.tsx';
import { GradientDock } from './gradient.tsx';
import { presetsFor } from './presets.ts';
import { classicFromKnob, classicKnob } from './types/classic.ts';
import { SHAPE_MAX, shapeCurve } from './types/softshape.ts';

/** Ring radius at spread 1 on the canvas, in units of the shorter side. */
const RING_UNIT = 0.16;
/** Caption size: the longest side used to describe the canvas, as in the mockup (1080 × 1920). */
const CAPTION_SIDE = 1920;

/** The mockup's mini previews for each type tile. */
const TILES: readonly { id: SunsetType; label: string; preview: string }[] = [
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
  { id: 'softshape', label: 'Soft shape', preview: 'radial-gradient(ellipse 32% 62% at 50% 55%, #FFC93C, #E8456B 55%, rgba(232,69,107,0) 80%), #4B3FD8' },
];

const typeLabel = (type: string) => SUNSET_TYPES.find((t) => t.value === type)?.label ?? type;

export function TypePicker({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const actions = useSunsetActions();
  const type = useSunsetState((s) => s.design.settings.type);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const presets = presetsFor(type);
  return (
    <>
      <div className="sunset-group">
        <Heading className="pd-panel-title">Gradient type</Heading>
        <div className="pd-tiles">
          {TILES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="pd-tile"
              aria-pressed={t.id === type}
              onClick={() => actions.setType(t.id)}
            >
              <span className="pd-tile-preview" aria-hidden="true" style={{ background: t.preview }} />
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="sunset-group">
        <Heading className="pd-panel-title">{typeLabel(type)} presets</Heading>
        <div className="pd-chips">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="pd-chip"
              title={`Open the ${p.name} preset. Your ratio stays; Undo brings your design back.`}
              onClick={() => actions.applyPreset(p.design, p.name)}
            >
              {p.name}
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

/** The Colours dock the current type uses: colour points for Freeform, the gradient bar for the others. */
export function SunsetDock({ compact = false }: { compact?: boolean }) {
  const type = useSunsetState((s) => s.design.settings.type);
  return usesStops(type) ? <GradientDock compact={compact} /> : <ColoursDock compact={compact} />;
}

// ---------- Canvas ----------

/** Classic's centre and end handles. */
function ClassicHandles({ hidden }: { hidden: boolean }) {
  const { store } = useSunset();
  const settings = useSunsetState((s) => s.design.settings);
  const ratio = useSunsetState((s) => s.design.ratio);
  const knob = classicKnob(settings, ratio);
  const set = (values: Partial<SunsetValues>, label: string) =>
    store.getState().change(label, (d) => {
      const changed = (Object.keys(values) as (keyof SunsetValues)[]).some((k) => d.settings[k] !== values[k]);
      return changed ? { ...d, settings: { ...d.settings, ...values } as SunsetValues } : d;
    });
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const conic = settings.classicShape === 'conic';
  return (
    <DirectionLayer
      centre={{ x: settings.classicCenterX, y: settings.classicCenterY }}
      knob={knob}
      hidden={hidden}
      centreLabel={`Gradient centre, ${Math.round(settings.classicCenterX * 100)}% across, ${Math.round(settings.classicCenterY * 100)}% down`}
      knobLabel={
        conic
          ? `Gradient start, ${Math.round(settings.classicAngle)}°`
          : `Gradient end: angle ${Math.round(settings.classicAngle)}°, size ${Math.round(settings.classicScale * 100)}%`
      }
      knobStep={conic ? 'Angle' : 'Angle and size'}
      onCentre={(spot) => set({ classicCenterX: round(spot.x), classicCenterY: round(spot.y) }, 'Move centre')}
      onKnob={(spot) => set(classicFromKnob(settings, spot, ratio), conic ? 'Angle' : 'Angle and size')}
    />
  );
}

/** Soft shape's outline: dots to bend it, drag inside to move it, double-click to add a dot. */
function SoftShapeHandles({ hidden }: { hidden: boolean }) {
  const { selection, selectDot } = useSunset();
  const actions = useSunsetActions();
  const data = useSunsetState((s) => s.design.data);
  const ratio = useSunsetState((s) => s.design.ratio);
  const locked = useSunsetState((s) => s.locks.includes(OUTLINE_LOCK));
  const dots = data.shape.dots;
  const curve = useMemo(() => shapeCurve(dots, ratio), [dots, ratio]);
  return (
    <ShapeLayer
      dots={dots.map((d, i) => ({ id: d.id, x: d.x, y: d.y, label: `Outline dot ${i + 1}` }))}
      curve={curve}
      selectedId={selection.dotId}
      onSelect={selectDot}
      onMove={actions.moveDot}
      onMoveAll={actions.moveShape}
      onAdd={canAddShapeDot(data) ? (spot) => void actions.addDotAt(spot) : undefined}
      onRemove={canRemoveShapeDot(data) ? actions.removeDot : undefined}
      overshoot={SHAPE_MAX - 1}
      locked={locked}
      hidden={hidden}
    />
  );
}

function FreeformPoints({ hidden }: { hidden: boolean }) {
  const { selection, selectPoint } = useSunset();
  const actions = useSunsetActions();
  const data = useSunsetState((s) => s.design.data);
  const locks = useSunsetState((s) => s.locks);
  const { palette, points } = data;
  const handles: CanvasHandle[] = points.map((p, i) => {
    const colour = palette.find((c) => c.id === p.colorId) ?? palette[0];
    const hex = oklchToHex(colour.color);
    return { id: p.id, x: p.x, y: p.y, spread: p.spread, color: hex, label: `Point ${i + 1}, ${hex.toUpperCase()}`, locked: locks.includes(pointLock(p.id)) };
  });
  const full = points.length >= MAX_POINTS;
  return (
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
  );
}

export function SunsetCanvas({ ready, quality, onRenderer }: { ready: boolean; quality: QualityLevel; onRenderer: (r: Renderer | null) => void }) {
  const design = useSunsetState((s) => s.design);
  const touch = useMediaQuery('(pointer: coarse)');
  const phone = useMediaQuery(PHONE_QUERY);
  const [hidden, setHidden] = useState(false);
  const scene = sunsetScene(design, quality);
  const caption = sizeForRatio(design.ratio, CAPTION_SIDE);
  const type = design.settings.type;
  const hasHandles = type === 'freeform' || type === 'classic' || type === 'softshape';
  const handleWord = type === 'freeform' ? 'points' : type === 'softshape' ? 'outline' : 'handles';

  let hint = '';
  if (type === 'freeform') hint = design.data.points.length >= MAX_POINTS ? 'up to 8 points' : `${touch ? 'double-tap' : 'double-click'} empty space to add a point`;
  else if (type === 'classic') hint = 'drag the centre, or the end for angle and size';
  else if (type === 'softshape') hint = `drag a dot to bend the shape, inside it to move it, ${touch ? 'double-tap' : 'double-click'} to add a dot`;

  return (
    <CanvasStage
      ratio={design.ratio}
      caption={
        <>
          {caption.width} × {caption.height} · {ratioLabel(design.ratio)}
          {!phone && hint && <> · {hint}</>}
          {hasHandles && (
            <button type="button" className="pd-link sunset-hide" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
              {hidden ? `Show ${handleWord}` : `Hide ${handleWord}`}
            </button>
          )}
        </>
      }
    >
      {ready && <PreviewCanvas scene={scene} ratio={design.ratio} quality={quality} label="Gradient preview" onRenderer={onRenderer} />}
      {ready && type === 'freeform' && <FreeformPoints hidden={hidden} />}
      {ready && type === 'classic' && <ClassicHandles hidden={hidden} />}
      {ready && type === 'softshape' && <SoftShapeHandles hidden={hidden} />}
    </CanvasStage>
  );
}

// ---------- Inspector ----------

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
        <button type="button" className="pd-btn" disabled={!canAddPoint(data)} onClick={() => void actions.addColour()}>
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
        <button type="button" className="pd-mini" aria-label="Reset spread" title="Back to 100%" hidden={point.spread === 1} onClick={() => actions.setSpread(point.id, 1)}>
          <ResetIcon size={13} />
        </button>
      </div>
      {data.points.filter((p) => p.colorId === colour.id).length > 1 && <p className="pd-small pd-quiet">Other points use this colour too; changing it changes them all.</p>}
    </section>
  );
}

/** Soft shape's outline in the inspector: what the dots do, the selected dot, lock and remove. */
export function OutlinePanel({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const actions = useSunsetActions();
  const { selection } = useSunset();
  const data = useSunsetState((s) => s.design.data);
  const locked = useSunsetState((s) => s.locks.includes(OUTLINE_LOCK));
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const headingId = useId();
  const dots = data.shape.dots;
  const index = dots.findIndex((d) => d.id === selection.dotId);
  const dot = index >= 0 ? dots[index] : null;
  return (
    <section className="pd-section sunset-outline" aria-labelledby={headingId}>
      <div className="pd-section-head">
        <Heading id={headingId} className="pd-section-title">
          {dot ? `Outline dot ${index + 1}` : 'Outline'}
        </Heading>
        <span className="pd-section-tools">
          <button
            type="button"
            className="pd-mini pd-mini--filled pd-lock"
            aria-label="Lock the outline"
            aria-pressed={locked}
            title={locked ? 'Locked: shuffle leaves the shape alone' : 'Lock so shuffle leaves the shape alone'}
            onClick={() => actions.toggleLock(OUTLINE_LOCK)}
          >
            {locked ? <LockIcon size={13} /> : <UnlockIcon size={13} />}
          </button>
        </span>
      </div>
      {dot ? (
        <>
          <div className="sunset-point-grid">
            <PercentField label="X" value={dot.x} onChange={(x) => actions.moveDot(dot.id, { x, y: dot.y })} />
            <PercentField label="Y" value={dot.y} onChange={(y) => actions.moveDot(dot.id, { x: dot.x, y })} />
          </div>
          <button
            type="button"
            className="pd-btn"
            disabled={!canRemoveShapeDot(data)}
            title={canRemoveShapeDot(data) ? 'Remove this dot (Delete)' : `The outline keeps at least ${MIN_SHAPE_POINTS} dots`}
            onClick={() => actions.removeDot(dot.id)}
          >
            Remove dot
          </button>
        </>
      ) : (
        <p className="pd-small pd-quiet">
          Drag a dot on the canvas to bend the shape, or drag inside the shape to move it. Double-click (or double-tap) to add a dot; the outline holds {MIN_SHAPE_POINTS} to{' '}
          {MAX_SHAPE_POINTS} dots ({dots.length} now).
        </p>
      )}
    </section>
  );
}

export function Inspector() {
  const type = useSunsetState((s) => s.design.settings.type);
  return (
    <>
      {type === 'freeform' && <PointPanel />}
      {type === 'softshape' && <OutlinePanel />}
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
