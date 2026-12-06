/**
 * Sunset's own context: the typed store, the library (saved palettes), the current selection, and the
 * actions that change the palette and points. Every action goes through the store, so it is undoable.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { Oklch } from '../../core/color.ts';
import type { Library } from '../../core/library.ts';
import type { DesignState, DesignStore } from '../../core/store.ts';
import { colourLock, pointLock, type SunsetData, type SunsetDesign, type SunsetValues } from './design.ts';
import { addPoint, applyColours, colourAt, emptiestSpot, removeColour, removePoint, setColour, setPaletteColours, updatePoint } from './edit.ts';

export type SunsetStore = DesignStore<SunsetValues, SunsetData>;
type State = DesignState<SunsetValues, SunsetData>;

export interface Selection {
  /** The selected point, if any. */
  readonly pointId: string | null;
  /** The colour shown in the dock: the selected point's colour, or the last one picked there. */
  readonly colourId: string | null;
}

interface SunsetContextValue {
  readonly store: SunsetStore;
  readonly library: Library<SunsetDesign>;
  readonly selection: Selection;
  selectPoint(id: string | null): void;
  selectColour(id: string): void;
}

const SunsetContext = createContext<SunsetContextValue | null>(null);

export function SunsetProvider({ store, library, children }: { store: SunsetStore; library: Library<SunsetDesign>; children: ReactNode }) {
  const [selection, setSelection] = useState<Selection>({ pointId: null, colourId: null });
  const value = useMemo<SunsetContextValue>(
    () => ({
      store,
      library,
      selection,
      selectPoint(id) {
        const point = id ? store.getState().design.data.points.find((p) => p.id === id) : undefined;
        setSelection((s) => ({ pointId: point?.id ?? null, colourId: point?.colorId ?? s.colourId }));
      },
      selectColour(id) {
        const point = store.getState().design.data.points.find((p) => p.colorId === id);
        setSelection({ pointId: point?.id ?? null, colourId: id });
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

/** The selection checked against the current design (a point may have gone after an undo). */
export function useSelected() {
  const { selection } = useSunset();
  const data = useSunsetState((s) => s.design.data);
  const point = data.points.find((p) => p.id === selection.pointId) ?? null;
  const colourId = point?.colorId ?? (data.palette.some((c) => c.id === selection.colourId) ? selection.colourId : data.palette[0].id);
  const colourIndex = data.palette.findIndex((c) => c.id === colourId);
  return { point, pointIndex: point ? data.points.indexOf(point) : -1, colour: data.palette[colourIndex], colourIndex, data };
}

/** Changes to the palette and points, each one undo step (or part of the open gesture). */
export function useSunsetActions() {
  const { store, selectPoint, selectColour } = useSunset();
  return useMemo(() => {
    const change = (label: string, recipe: (data: SunsetData, design: SunsetDesign) => SunsetData) =>
      store.getState().change(label, (d) => {
        const data = recipe(d.data, d);
        return data === d.data ? d : { ...d, data };
      });
    /** Drops lock keys of items that are gone, so a new item with a reused id never starts locked. */
    const tidyLocks = () => {
      const { locks, design, setLocks } = store.getState();
      const live = new Set([...design.data.palette.map((c) => colourLock(c.id)), ...design.data.points.map((p) => pointLock(p.id))]);
      const kept = locks.filter((k) => !(k.startsWith('colour:') || k.startsWith('point:')) || live.has(k));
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
    return {
      /** Adds a point at a spot, in the colour already there. */
      addPointAt: (spot: { x: number; y: number }) => add('Add point', () => spot),
      /** Adds a colour with its own point in the emptiest spot. */
      addColour: () => add('Add colour', (d) => emptiestSpot(d.data.points, d.ratio)),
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
  }, [store, selectPoint, selectColour]);
}
