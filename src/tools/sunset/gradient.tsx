/**
 * The gradient dock for Classic, Blobs, Flow and Soft shape (docs/ui-draft/FlowDock.dc.html): the gradient bar with
 * draggable stops, even spacing and reverse, the selected stop's colour, place and opacity, and the
 * palette, whose colours can be dragged onto the bar to add a stop. Blobs and Flow run their pattern
 * through this bar (the gradient map); Classic draws it along its shape.
 *
 * Stops use palette colours, so changing a stop's colour changes the palette colour it uses (and every
 * other stop or point using it), the same way Freeform points work.
 */
import { useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { oklchToHex, oklchToRgb, toGamut, type Oklch } from '../../core/color.ts';
import { mixOklch } from '../../core/render/gradient.ts';
import { ColorField } from '../../ui/controls/ColorField.tsx';
import { GradientBar, overBar, positionOnBar, type BarStop } from '../../ui/controls/GradientBar.tsx';
import { LockIcon } from '../../ui/icons.tsx';
import { ColourActions, PaletteTools, readableInk } from './colours.tsx';
import { useSelected, useSunset, useSunsetActions, useSunsetState } from './context.tsx';
import { colourLock, MAX_STOPS, resolveStops, SUNSET_TYPES, usesMap, type SunsetData } from './design.ts';
import { canAddStop, canRemoveStop } from './edit.ts';
import { PercentField } from './fields.tsx';

/** A colour as CSS, pulled into screen range, with its alpha. */
function css(color: Oklch): string {
  const { r, g, b } = oklchToRgb(toGamut(color));
  const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgb(${c(r)} ${c(g)} ${c(b)} / ${Math.round(Math.min(1, Math.max(0, color.alpha)) * 1000) / 1000})`;
}

/**
 * The bar's CSS gradient. Between two stops it lists several in-between colours blended in OKLCH, so the
 * bar shows the same blend the picture uses (CSS on its own would blend in plain sRGB).
 */
export function barBackground(data: Pick<SunsetData, 'palette' | 'stops'>): string {
  const stops = resolveStops(data);
  const pct = (p: number) => `${Math.round(p * 10000) / 100}%`;
  const parts: string[] = [];
  stops.forEach((s, i) => {
    parts.push(`${css(s.color)} ${pct(s.position)}`);
    const next = stops[i + 1];
    if (!next || next.position - s.position < 0.02) return;
    const steps = 6;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      parts.push(`${css(mixOklch(s.color, next.color, t))} ${pct(s.position + (next.position - s.position) * t)}`);
    }
  });
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

const typeLabel = (type: string) => SUNSET_TYPES.find((t) => t.value === type)?.label ?? type;

/** A palette colour that can be clicked (give it to the selected stop) or dragged onto the bar (new stop). */
function PaletteChip({
  index,
  color,
  locked,
  selected,
  onUse,
  onDragStart,
}: {
  index: number;
  color: Oklch;
  locked: boolean;
  selected: boolean;
  onUse: () => void;
  onDragStart: (e: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const hex = oklchToHex(color).toUpperCase();
  return (
    <button
      type="button"
      className="sunset-chip-colour"
      aria-pressed={selected}
      aria-label={`Palette colour ${index + 1}, ${hex}${locked ? ', locked' : ''}`}
      title={`${hex}: click to use it for the selected stop, or drag it onto the bar`}
      style={{ background: hex, color: readableInk(hex) } as CSSProperties}
      onClick={onUse}
      onPointerDown={onDragStart}
    >
      {index + 1}
      {locked && (
        <span className="sunset-swatch-lock">
          <LockIcon size={9} />
        </span>
      )}
    </button>
  );
}

export function GradientDock({ compact = false }: { compact?: boolean }) {
  const actions = useSunsetActions();
  const { selectStop, selectColour } = useSunset();
  const { stop, stopIndex, colour, colourIndex, data } = useSelected();
  const type = useSunsetState((s) => s.design.settings.type);
  const locks = useSunsetState((s) => s.locks);
  const trackRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [ghost, setGhost] = useState<{ x: number; y: number; hex: string } | null>(null);
  const suppressClick = useRef(false);
  const isMap = usesMap(type);

  const barStops: BarStop[] = data.stops.map((s, i) => {
    const c = data.palette.find((p) => p.id === s.colorId) ?? data.palette[0];
    const hex = oklchToHex(c.color).toUpperCase();
    const opacity = s.opacity < 1 ? `, ${Math.round(s.opacity * 100)}% opacity` : '';
    return { id: s.id, position: s.position, color: hex, label: `Stop ${i + 1} at ${Math.round(s.position * 100)}%, ${hex}${opacity}` };
  });

  /** Dragging a palette colour: a small swatch follows the pointer; letting go over the bar adds a stop. */
  const startDrag = (colorId: string, hex: string) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const button = e.currentTarget;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    button.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) dragging = true;
      if (dragging) setGhost({ x: ev.clientX, y: ev.clientY, hex });
    };
    const end = (ev: PointerEvent) => {
      button.removeEventListener('pointermove', move);
      button.removeEventListener('pointerup', end);
      button.removeEventListener('pointercancel', end);
      setGhost(null);
      if (!dragging) return;
      // The click that follows a drag must not also recolour the selected stop.
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const track = trackRef.current;
      if (ev.type === 'pointerup' && track && overBar(track, ev.clientX, ev.clientY, 48)) {
        actions.addStopAt(positionOnBar(track, ev.clientX), colorId);
      }
    };
    button.addEventListener('pointermove', move);
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
  };

  const useColour = (colorId: string) => {
    if (suppressClick.current) return;
    if (stop) actions.setStopColour(stop.id, colorId);
    else selectColour(colorId);
  };

  const sharing = stop ? data.stops.filter((s) => s.colorId === colour.id).length : 0;
  const hint = `${compact ? 'Double-tap' : 'Double-click'} the bar to add a stop`;

  return (
    <section className={`sunset-dock sunset-gdock${compact ? ' sunset-dock--compact' : ''}`} aria-labelledby={titleId}>
      <div className="sunset-gdock-head">
        <div className="sunset-dock-title">
          <h2 id={titleId} className={compact ? 'visually-hidden' : 'pd-section-title'}>
            {isMap ? 'Colours · gradient map' : 'Colours · gradient'}
          </h2>
          {!compact && (
            <span className="pd-small pd-quiet">
              {isMap
                ? `${typeLabel(type)} runs its pattern through this bar. Stops close together make sharp bands.`
                : type === 'softshape'
                  ? 'Soft shape fills its shape with this bar, at the fill angle. The background is a palette colour of its own.'
                  : 'Classic draws this bar along its shape. Stops close together make sharp edges.'}
            </span>
          )}
        </div>
        <div className="sunset-dock-tools">
          <button type="button" className="pd-btn" onClick={actions.evenSpacing}>
            Even spacing
          </button>
          <button type="button" className="pd-btn" onClick={actions.reverseStops}>
            Reverse
          </button>
          <PaletteTools />
        </div>
      </div>

      <GradientBar
        label={isMap ? 'Gradient map' : 'Gradient'}
        stops={barStops}
        background={barBackground(data)}
        selectedId={stop?.id ?? null}
        onSelect={selectStop}
        onMove={actions.moveStop}
        onAdd={canAddStop(data) ? (p) => void actions.addStopAt(p) : undefined}
        onRemove={canRemoveStop(data) ? actions.removeStop : undefined}
        trackRef={trackRef}
      />

      <div className="sunset-gdock-row">
        {stop ? (
          <div className="sunset-gdock-stop">
            <span className="sunset-gdock-swatch" aria-hidden="true" style={{ background: oklchToHex(colour.color) }} />
            <strong className="pd-strong">Stop {stopIndex + 1}</strong>
            <div className="sunset-field">
              <span className="pd-small pd-quiet">Colour {colourIndex + 1}</span>
              <ColorField label={`Colour ${colourIndex + 1}`} value={colour.color} onChange={(c) => actions.setColour(colour.id, c, `Colour ${colourIndex + 1}`)} />
            </div>
            <PercentField label="Position" value={stop.position} onChange={(v) => actions.moveStop(stop.id, v)} />
            <PercentField label="Opacity" value={stop.opacity} onChange={(v) => actions.setStopOpacity(stop.id, v)} />
            <ColourActions colourId={colour.id} index={colourIndex} removable={false} />
            <button
              type="button"
              className="pd-btn"
              disabled={!canRemoveStop(data)}
              title={canRemoveStop(data) ? 'Remove this stop (Delete)' : 'A gradient keeps at least two stops'}
              onClick={() => actions.removeStop(stop.id)}
            >
              Remove stop
            </button>
            {sharing > 1 && <p className="pd-small pd-quiet sunset-gdock-note">Other stops use this colour too; changing it changes them all.</p>}
          </div>
        ) : (
          <p className="pd-small pd-quiet sunset-gdock-empty">
            Select a stop to change its colour, place and opacity. {hint}
            {data.stops.length >= MAX_STOPS ? ' (up to 32 stops).' : '.'}
          </p>
        )}
        <div className="sunset-gdock-palette" role="group" aria-label="Palette">
          <span className="pd-small pd-quiet">{compact ? 'Palette' : 'Palette · drag onto the bar'}</span>
          <div className="sunset-gdock-chips">
            {data.palette.map((c, i) => {
              const hex = oklchToHex(c.color).toUpperCase();
              return (
                <PaletteChip
                  key={c.id}
                  index={i}
                  color={c.color}
                  locked={locks.includes(colourLock(c.id))}
                  selected={c.id === colour.id}
                  onUse={() => useColour(c.id)}
                  onDragStart={startDrag(c.id, hex)}
                />
              );
            })}
          </div>
        </div>
        {type === 'softshape' && (
          <div className="sunset-gdock-palette sunset-gdock-bg" role="radiogroup" aria-label="Background colour">
            <span className="pd-small pd-quiet">Background</span>
            <div className="sunset-gdock-chips">
              {data.palette.map((c, i) => {
                const hex = oklchToHex(c.color).toUpperCase();
                const on = c.id === data.shape.backgroundId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className="sunset-chip-colour"
                    aria-label={`Background: palette colour ${i + 1}, ${hex}`}
                    title={`${hex}: put this colour behind the shape`}
                    style={{ background: hex, color: readableInk(hex) } as CSSProperties}
                    onClick={() => actions.setBackground(c.id)}
                  >
                    {on ? '✓' : i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
      {ghost && <span className="sunset-ghost" aria-hidden="true" style={{ left: ghost.x, top: ghost.y, background: ghost.hex }} />}
    </section>
  );
}
