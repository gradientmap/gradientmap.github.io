/**
 * Sunset's own context: the typed store, the library (saved palettes and presets), the current selection,
 * and the actions that change the type, palette, points and gradient stops. Every action goes through the
 * store, so it is undoable.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { Oklch } from '../../core/color.ts';
import type { Library } from '../../core/library.ts';
import type { DesignState, DesignStore } from '../../core/store.ts';
import { colourLock, usesStops, type SunsetData, type SunsetDesign, type SunsetType, type SunsetValues } from './design.ts';
import {
  addPoint,
  addStop,
  applyColours,
  colourAt,
  emptiestSpot,
  evenSpacing,
  liveLocks,
  removeColour,
  removePoint,
  removeStop,
  reverseStops,
  setColour,
  setPaletteColours,
  updatePoint,
  updateStop,
  widestGap,
} from './edit.ts';

export type SunsetStore = DesignStore<SunsetValues, SunsetData>;
type State = DesignState<SunsetValues, SunsetData>;

export interface Selection {
  /** The selected point, if any. */
  readonly pointId: string | null;
  /** The selected gradient stop, if any. */
  readonly stopId: string | null;
  /** The colour shown in the dock: the selected point's or stop's colour, or the last one picked there. */
  readonly colourId: string | null;
}

interface SunsetContextValue {
  readonly store: SunsetStore;
  readonly library: Library<SunsetDesign>;
  readonly selection: Selection;
  selectPoint(id: string | null): void;
  selectStop(id: string | null): void;
  selectColour(id: string): void;
}

const SunsetContext = createContext<SunsetContextValue | null>(null);

export function SunsetProvider({ store, library, children }: { store: SunsetStore; library: Library<SunsetDesign>; children: ReactNode }) {
  const [selection, setSelection] = useState<Selection>({ pointId: null, stopId: null, colourId: null });
  const value = useMemo<SunsetContextValue>(
    () => ({
      store,
      library,
      selection,
      selectPoint(id) {
        const point = id ? store.getState().design.data.points.find((p) => p.id === id) : undefined;
        setSelection((s) => ({ ...s, pointId: point?.id ?? null, colourId: point?.colorId ?? s.colourId }));
      },
      selectStop(id) {
        const stop = id ? store.getState().design.data.stops.find((p) => p.id === id) : undefined;
        setSelection((s) => ({ ...s, stopId: stop?.id ?? null, colourId: stop?.colorId ?? s.colourId }));
      },
      selectColour(id) {
        const { points, stops } = store.getState().design.data;
        const point = points.find((p) => p.colorId === id);
        const stop = stops.find((p) => p.colorId === id);
        setSelection({ pointId: point?.id ?? null, stopId: stop?.id ?? null, colourId: id });
      },
    }),
    [store, library, selection],
  );
  return <SunsetContext.Provider value={value}>{children}</SunsetContext.Provider>;
}

export function useSunset(): SunsetContextValue {
  const value = useContext(SunsetContext);
  if (!value) throw new Error('Sunset panels must sit inside <SunsetProvider>.');
  return value;
}

export function useSunsetState<T>(selector: (state: State) => T): T {
  return useStore(useSunset().store, selector);
}

/**
 * The selection checked against the current design (a point may have gone after an undo). The colour is
 * the selected point's (Freeform) or stop's (types with a gradient bar), else the last colour picked.
 */
export function useSelected() {
  const { selection } = useSunset();
  const data = useSunsetState((s) => s.design.data);
  const type = useSunsetState((s) => s.design.settings.type);
  const point = data.points.find((p) => p.id === selection.pointId) ?? null;
  const stop = data.stops.find((p) => p.id === selection.stopId) ?? null;
  const own = usesStops(type) ? stop?.colorId : point?.colorId;
  const colourId = own ?? (data.palette.some((c) => c.id === selection.colourId) ? selection.colourId : data.palette[0].id);
  const colourIndex = data.palette.findIndex((c) => c.id === colourId);
  return {
    point,
    pointIndex: point ? data.points.indexOf(point) : -1,
    stop,
    stopIndex: stop ? data.stops.indexOf(stop) : -1,
    colour: data.palette[colourIndex],
    colourIndex,
    data,
  };
}

/** Changes to the type, palette, points and stops, each one undo step (or part of the open gesture). */
export function useSunsetActions() {
  const { store, selectPoint, selectStop, selectColour } = useSunset();
  return useMemo(() => {
    const change = (label: string, recipe: (data: SunsetData, design: SunsetDesign) => SunsetData) =>
      store.getState().change(label, (d) => {
        const data = recipe(d.data, d);
        return data === d.data ? d : { ...d, data };
      });
    /** Drops lock keys of items that are gone, so a new item with a reused id never starts locked. */
    const tidyLocks = () => {
      const { locks, design, setLocks } = store.getState();
      const kept = liveLocks(locks, design.data);
      if (kept.length !== locks.length) setLocks(kept);
    };
    const add = (label: string, where: (d: SunsetDesign) => { x: number; y: number }) => {
      tidyLocks();
      const added = { id: null as string | null };
      change(label, (data, d) => {
        const spot = where(d);
        const result = addPoint(data, spot, colourAt(data, spot, d.settings.softness, d.ratio));
        added.id = result?.pointId ?? null;
        return result?.data ?? data;
      });
      if (added.id) selectPoint(added.id);
      return added.id;
    };
    const addStopWith = (label: string, where: (d: SunsetDesign) => number, colorId?: string) => {
      tidyLocks();
      const added = { id: null as string | null };
      change(label, (data, d) => {
        const result = addStop(data, where(d), colorId);
        added.id = result?.stopId ?? null;
        return result?.data ?? data;
      });
      if (added.id) selectStop(added.id);
      return added.id;
    };
    return {
      /** Adds a point at a spot, in the colour already there. */
      addPointAt: (spot: { x: number; y: number }) => add('Add point', () => spot),
      /**
       * Adds a colour: with its own point in the emptiest spot (Freeform), or with its own stop in the
       * widest gap of the gradient bar (the other types).
       */
      addColour: () => {
        if (usesStops(store.getState().design.settings.type)) return addStopWith('Add stop', (d) => widestGap(d.data.stops));
        return add('Add colour', (d) => emptiestSpot(d.data.points, d.ratio));
      },
      /** Adds a stop at a place on the bar: in the colour already there, or in a palette colour. */
      addStopAt: (position: number, colorId?: string) => addStopWith('Add stop', () => position, colorId),
      moveStop: (id: string, position: number) => change('Move stop', (data) => updateStop(data, id, { position })),
      setStopOpacity: (id: string, opacity: number) => change('Stop opacity', (data) => updateStop(data, id, { opacity })),
      setStopColour(id: string, colorId: string) {
        change('Stop colour', (data) => updateStop(data, id, { colorId }));
        tidyLocks();
      },
      removeStop(id: string) {
        change('Remove stop', (data) => removeStop(data, id));
        tidyLocks();
      },
      evenSpacing: () => change('Even spacing', (data) => evenSpacing(data)),
      reverseStops: () => change('Reverse', (data) => reverseStops(data)),
      /** Switches the gradient type; the palette, points and stops stay. */
      setType: (type: SunsetType) => store.getState().setSetting('type', type),
      /** Opens a saved design (library) as one undo step, with its own ratio. */
      openDesign(design: SunsetDesign, label: string) {
        store.getState().open(design, label);
        tidyLocks();
      },
      /** Opens a preset as one undo step, keeping the current ratio. */
      applyPreset(design: SunsetDesign, name: string) {
        store.getState().open({ ...design, ratio: store.getState().design.ratio }, `Preset “${name}”`);
        tidyLocks();
      },
      removePoint(id: string) {
        change('Remove point', (data) => removePoint(data, id));
        tidyLocks();
      },
      removeColour(id: string) {
        change('Remove colour', (data) => removeColour(data, id));
        tidyLocks();
      },
      movePoint: (id: string, spot: { x: number; y: number }) => change('Move point', (data) => updatePoint(data, id, spot)),
      setSpread: (id: string, spread: number) => change('Point spread', (data) => updatePoint(data, id, { spread })),
      setColour: (id: string, color: Oklch, label = 'Colour') => change(label, (data) => setColour(data, id, color)),
      /** Sets every palette colour at once (same number of colours). */
      setPalette: (colors: readonly Oklch[], label: string) => change(label, (data) => setPaletteColours(data, colors)),
      /** Puts a new list of colours on the palette; locked colours stay. */
      applyColours(colors: readonly Oklch[], label: string) {
        const { locks } = store.getState();
        change(label, (data, d) => {
          const locked = new Set(data.palette.filter((c) => locks.includes(colourLock(c.id))).map((c) => c.id));
          return applyColours(data, colors, locked, d.ratio);
        });
        tidyLocks();
      },
      toggleLock: (key: string) => store.getState().toggleLock(key),
      selectColour,
    };
  }, [store, selectPoint, selectStop, selectColour]);
}
