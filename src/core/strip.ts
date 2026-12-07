/**
 * The history strip (engine rule 3 and docs/sunset-spec.md section 5): recent designs from shuffles and
 * variations, shown as thumbnails under the canvas. Click one to go back to it, star it to keep it.
 *
 * Separate from undo: undo is every step, the strip is the looks worth going back to. It holds designs
 * only, never pictures; thumbnails are drawn from the designs when shown. It is kept on this device
 * (IndexedDB) and every stored design is upgraded when it is read, like the library.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Design, DesignFormat } from './design.ts';
import type { SettingValues } from './settings.ts';
import type { KeyValueStorage } from './storage.ts';

/** Unstarred items kept; older ones drop off. Starred items are always kept. */
export const STRIP_LIMIT = 60;
export const STRIP_SAVE_DELAY_MS = 600;

export interface StripEntry<D> {
  readonly id: string;
  readonly design: D;
  /** What made it, for example "Shuffle colours" or "Variation 4 · round 2". */
  readonly label: string;
  readonly starred: boolean;
}

export const stripKey = (tool: string) => `${tool}:history`;

const keyOf = (design: unknown) => JSON.stringify(design);

/**
 * The strip with new designs added at the end. A design that is already in the strip is not added again.
 * When there are too many, the oldest unstarred items drop off.
 */
export function addToStrip<D>(
  entries: readonly StripEntry<D>[],
  items: readonly { readonly design: D; readonly label: string }[],
  newId: () => string,
  limit = STRIP_LIMIT,
): StripEntry<D>[] {
  const known = new Set(entries.map((e) => keyOf(e.design)));
  const out = [...entries];
  for (const item of items) {
    const key = keyOf(item.design);
    if (known.has(key)) continue;
    known.add(key);
    out.push({ id: newId(), design: item.design, label: item.label, starred: false });
  }
  let extra = out.filter((e) => !e.starred).length - limit;
  if (extra <= 0) return out;
  return out.filter((e) => e.starred || extra-- <= 0);
}

export function toggleStar<D>(entries: readonly StripEntry<D>[], id: string): StripEntry<D>[] {
  return entries.map((e) => (e.id === id ? { ...e, starred: !e.starred } : e));
}

export function clearUnstarred<D>(entries: readonly StripEntry<D>[]): StripEntry<D>[] {
  return entries.filter((e) => e.starred);
}

/** The entry holding this design, if any. */
export function findInStrip<D>(entries: readonly StripEntry<D>[], design: D): StripEntry<D> | undefined {
  const key = keyOf(design);
  return entries.find((e) => keyOf(e.design) === key);
}

/** Reads the stored strip. Items that cannot be opened (damaged, or from a newer version) are left out. */
export async function loadStrip<V extends SettingValues, Data>(
  storage: KeyValueStorage,
  format: DesignFormat<V, Data>,
): Promise<StripEntry<Design<V, Data>>[]> {
  const raw = await storage.get(stripKey(format.tool));
  const list = typeof raw === 'object' && raw !== null && Array.isArray((raw as { entries?: unknown }).entries) ? (raw as { entries: unknown[] }).entries : [];
  const out: StripEntry<Design<V, Data>>[] = [];
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, design, label, starred } = item as Record<string, unknown>;
    if (typeof id !== 'string' || out.some((e) => e.id === id)) continue;
    try {
      out.push({ id, design: format.parse(design), label: typeof label === 'string' ? label.slice(0, 80) : 'Design', starred: starred === true });
    } catch {
      // A design that cannot be opened is dropped from the strip.
    }
  }
  return out;
}

export interface StripState<D> {
  readonly entries: readonly StripEntry<D>[];
  /** False until the stored strip has been read. */
  readonly loaded: boolean;
  add(items: readonly { readonly design: D; readonly label: string }[]): void;
  toggleStar(id: string): void;
  clearUnstarred(): void;
}

export type HistoryStrip<D> = StoreApi<StripState<D>> & {
  /** Reads the stored strip (items added before it finishes are kept after the stored ones). */
  load(): Promise<void>;
  /** Writes any pending change now. */
  flush(): Promise<void>;
};

export function createHistoryStrip<V extends SettingValues, Data>(options: {
  readonly storage: KeyValueStorage;
  readonly format: DesignFormat<V, Data>;
  readonly limit?: number;
  readonly delay?: number;
  readonly newId?: () => string;
  readonly onError?: (error: unknown) => void;
}): HistoryStrip<Design<V, Data>> {
  type D = Design<V, Data>;
  const { storage, format } = options;
  const limit = options.limit ?? STRIP_LIMIT;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const store = createStore<StripState<D>>()((set, get) => ({
    entries: [],
    loaded: false,
    add: (items) => set({ entries: addToStrip(get().entries, items, newId, limit) }),
    toggleStar: (id) => set({ entries: toggleStar(get().entries, id) }),
    clearUnstarred: () => set({ entries: clearUnstarred(get().entries) }),
  }));

  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  const write = async () => {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    pending = false;
    const entries = store.getState().entries.map(({ id, design, label, starred }) => ({ id, design, label, starred }));
    try {
      await storage.set(stripKey(format.tool), { entries });
    } catch (error) {
      options.onError?.(error);
    }
  };
  store.subscribe((state, previous) => {
    if (!state.loaded || state.entries === previous.entries) return;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => void write(), options.delay ?? STRIP_SAVE_DELAY_MS);
  });

  return Object.assign(store, {
    async load() {
      let stored: StripEntry<D>[] = [];
      try {
        stored = await loadStrip(storage, format);
      } catch {
        stored = [];
      }
      const added = store.getState().entries;
      store.setState({ entries: addToStrip(stored, added, newId, limit), loaded: true });
    },
    flush: write,
  });
}
