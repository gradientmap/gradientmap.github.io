/**
 * Shared design store with grouped undo and redo (engine rule 3). Each tool makes one store with
 * `createDesignStore` and uses it from React with Zustand's `useStore`.
 *
 * Every change goes through `change` (or a helper built on it). A change made outside a gesture is one
 * undo step. Between `beginGesture` and `endGesture` (one drag, one slider movement, one shuffle) all
 * changes together make a single step.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Design, DesignFormat, Ratio } from './design.ts';
import { sameValue, type SettingValues } from './settings.ts';

export const HISTORY_LIMIT = 100;

export interface HistoryEntry<D> {
  readonly design: D;
  /** What the step did, for "Undo Grain amount" style labels. */
  readonly label: string;
}

/** Lock key for a setting. Tools make their own keys for other items, such as "color:2" or "point:<id>". */
export const settingLock = (id: string) => `setting:${id}`;

export interface DesignState<V extends SettingValues, Data> {
  readonly design: Design<V, Data>;
  /** Earlier designs, oldest first. Each entry is the design before a step, with that step's label. */
  readonly past: readonly HistoryEntry<Design<V, Data>>[];
  /** Undone designs, nearest first. */
  readonly future: readonly HistoryEntry<Design<V, Data>>[];
  /** Locked items. Shuffle never changes them. Locks are not part of undo. */
  readonly locks: readonly string[];
  /** The open gesture, if any: the design before it started and its label. */
  readonly gesture: HistoryEntry<Design<V, Data>> | null;

  /** Applies a change. Returning the same design means nothing changed and no step is made. */
  change(label: string, recipe: (design: Design<V, Data>) => Design<V, Data>): void;
  setSetting<K extends keyof V & string>(id: K, value: V[K]): void;
  setRatio(ratio: Ratio): void;
  setSeed(seed: number): void;
  setData(label: string, recipe: (data: Data) => Data): void;
  beginGesture(label: string): void;
  endGesture(): void;
  undo(): void;
  redo(): void;
  resetSetting(id: keyof V & string): void;
  resetSection(sectionId: string): void;
  /** Resets every setting and the tool data to defaults, keeping ratio and seed. Undoable. */
  resetAll(): void;
  /** Replaces the whole design as one undoable step (open a library item, apply a variation). */
  open(design: Design<V, Data>, label: string): void;
  /** Replaces the design and clears undo history (used on start-up and when restoring autosave). */
  load(design: Design<V, Data>, locks?: readonly string[]): void;
  toggleLock(key: string): void;
  setLocks(keys: readonly string[]): void;
}

export type DesignStore<V extends SettingValues, Data> = StoreApi<DesignState<V, Data>>;

export interface DesignStoreOptions<V extends SettingValues, Data> {
  readonly format: DesignFormat<V, Data>;
  readonly initial?: Design<V, Data>;
  readonly historyLimit?: number;
}

function sameDesign(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function createDesignStore<V extends SettingValues, Data>(
  options: DesignStoreOptions<V, Data>,
): DesignStore<V, Data> {
  const { format } = options;
  const limit = options.historyLimit ?? HISTORY_LIMIT;
  type D = Design<V, Data>;

  return createStore<DesignState<V, Data>>()((set, get) => {
    /** History with `before` recorded as one more undo step; redo is cleared. */
    const pushed = (before: D, label: string) => {
      const past = [...get().past, { design: before, label }];
      return { past: past.length > limit ? past.slice(past.length - limit) : past, future: [] };
    };

    const closeGesture = () => {
      const { gesture, design } = get();
      if (!gesture) return;
      set(sameDesign(gesture.design, design) ? { gesture: null } : { gesture: null, ...pushed(gesture.design, gesture.label) });
    };

    const change = (label: string, recipe: (design: D) => D) => {
      const before = get().design;
      const after = recipe(before);
      if (after === before) return;
      set(get().gesture ? { design: after } : { design: after, ...pushed(before, label) });
    };

    const setSettings = (label: string, values: Partial<V>) =>
      change(label, (design) => {
        const changed = Object.entries(values).filter(
          ([id, value]) => !sameValue(design.settings[id], value as V[keyof V]),
        );
        if (changed.length === 0) return design;
        return { ...design, settings: { ...design.settings, ...Object.fromEntries(changed) } };
      });

    return {
      design: options.initial ?? format.create(),
      past: [],
      future: [],
      locks: [],
      gesture: null,

      change,

      setSetting(id, value) {
        const def = format.settings.get(id);
        if (!def) throw new Error(`Unknown setting "${id}"`);
        setSettings(def.label, { [id]: format.settings.normalizeValue(id, value) } as Partial<V>);
      },

      setRatio(ratio) {
        change('Ratio', (d) => (d.ratio.w === ratio.w && d.ratio.h === ratio.h ? d : { ...d, ratio: { ...ratio } }));
      },

      setSeed(seed) {
        const next = Math.trunc(seed) >>> 0;
        change('Seed', (d) => (d.seed === next ? d : { ...d, seed: next }));
      },

      setData(label, recipe) {
        change(label, (d) => {
          const data = recipe(d.data);
          return data === d.data ? d : { ...d, data };
        });
      },

      beginGesture(label) {
        closeGesture();
        set({ gesture: { design: get().design, label } });
      },

      endGesture: closeGesture,

      undo() {
        closeGesture();
        const { past, future, design } = get();
        const entry = past.at(-1);
        if (!entry) return;
        set({ design: entry.design, past: past.slice(0, -1), future: [{ design, label: entry.label }, ...future] });
      },

      redo() {
        closeGesture();
        const { past, future, design } = get();
        const [entry, ...rest] = future;
        if (!entry) return;
        set({ design: entry.design, past: [...past, { design, label: entry.label }], future: rest });
      },

      resetSetting(id) {
        const def = format.settings.get(id);
        if (!def) throw new Error(`Unknown setting "${id}"`);
        setSettings(`Reset ${def.label}`, { [id]: def.default } as Partial<V>);
      },

      resetSection(sectionId) {
        const section = format.settings.sections.find((s) => s.id === sectionId);
        if (!section) throw new Error(`Unknown section "${sectionId}"`);
        const defaults = Object.fromEntries(format.settings.inSection(sectionId).map((s) => [s.id, s.default]));
        setSettings(`Reset ${section.label}`, defaults as Partial<V>);
      },

      resetAll() {
        change('Reset design', (d) => {
          const fresh = format.create({ seed: d.seed, ratio: d.ratio });
          return sameDesign(fresh, d) ? d : fresh;
        });
      },

      open(design, label) {
        closeGesture();
        change(label, (d) => (sameDesign(d, design) ? d : design));
      },

      load(design, locks = []) {
        set({ design, past: [], future: [], gesture: null, locks: [...locks] });
      },

      toggleLock(key) {
        const { locks } = get();
        set({ locks: locks.includes(key) ? locks.filter((k) => k !== key) : [...locks, key] });
      },

      setLocks(keys) {
        set({ locks: [...new Set(keys)] });
      },
    };
  });
}

export const canUndo = (state: { readonly past: readonly unknown[] }) => state.past.length > 0;
export const canRedo = (state: { readonly future: readonly unknown[] }) => state.future.length > 0;
export const isLocked = (state: { readonly locks: readonly string[] }, key: string) => state.locks.includes(key);
