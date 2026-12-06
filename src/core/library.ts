/**
 * Library storage: named designs and saved palettes, kept on this device only. Built-in presets are
 * read-only library items supplied by the tool. Stored designs are upgraded every time they are read,
 * so items saved with an older version keep opening after settings change.
 *
 * Backups are one JSON object the user downloads and imports themselves; importing merges by id.
 */
import { isOklch, normalizeOklch, type Oklch } from './color.ts';
import { DesignFormatError, type Design, type DesignFormat } from './design.ts';
import type { SettingValues } from './settings.ts';
import type { KeyValueStorage } from './storage.ts';

export interface LibraryItem<D> {
  readonly id: string;
  readonly name: string;
  /** Milliseconds since 1970 (stored on this device only). Presets use 0. */
  readonly created: number;
  readonly updated: number;
  readonly design: D;
  /** Built-in presets cannot be renamed, changed or deleted; duplicate them instead. */
  readonly builtIn: boolean;
}

export interface SavedPalette {
  readonly id: string;
  readonly name: string;
  readonly created: number;
  readonly updated: number;
  readonly colors: readonly Oklch[];
}

/** A stored item that could not be opened, with the reason in plain English. */
export interface UnreadableItem {
  readonly id: string;
  readonly name: string;
  readonly error: DesignFormatError;
}

export interface Preset<D> {
  readonly id: string;
  readonly name: string;
  readonly design: D;
}

interface StoredDesign {
  readonly id: string;
  readonly name: string;
  readonly created: number;
  readonly updated: number;
  readonly design: unknown;
}

export const BACKUP_KIND = 'procedural-designs-backup';
export const BACKUP_VERSION = 1;

export interface Backup {
  readonly kind: typeof BACKUP_KIND;
  readonly version: number;
  readonly tool: string;
  readonly designs: readonly StoredDesign[];
  readonly palettes: readonly SavedPalette[];
}

export interface ImportReport {
  readonly added: number;
  readonly updated: number;
  /** Items already in the library in the same or a newer state. */
  readonly unchanged: number;
  /** Items that could not be read. */
  readonly skipped: number;
}

export interface Library<D> {
  readonly presets: readonly LibraryItem<D>[];
  /** Saved designs, most recently changed first, plus any that could not be opened. */
  list(): Promise<{ items: LibraryItem<D>[]; unreadable: UnreadableItem[] }>;
  /** A saved design or preset, or undefined when there is none with that id. Throws if it cannot be opened. */
  get(id: string): Promise<LibraryItem<D> | undefined>;
  save(name: string, design: D): Promise<LibraryItem<D>>;
  /** Replaces the design of a saved item, keeping its name. */
  overwrite(id: string, design: D): Promise<LibraryItem<D>>;
  rename(id: string, name: string): Promise<LibraryItem<D>>;
  /** Copies a saved design or preset into a new, editable item. */
  duplicate(id: string): Promise<LibraryItem<D>>;
  remove(id: string): Promise<void>;

  listPalettes(): Promise<SavedPalette[]>;
  savePalette(name: string, colors: readonly Oklch[]): Promise<SavedPalette>;
  renamePalette(id: string, name: string): Promise<SavedPalette>;
  removePalette(id: string): Promise<void>;

  exportBackup(): Promise<Backup>;
  importBackup(raw: unknown): Promise<ImportReport>;
}

export const MAX_NAME_LENGTH = 80;

export function cleanName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
  return clean || 'Untitled';
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isTime = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

function readPalette(raw: unknown): SavedPalette | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || !ID.test(p.id) || !Array.isArray(p.colors) || !p.colors.every(isOklch)) return null;
  return {
    id: p.id,
    name: cleanName(typeof p.name === 'string' ? p.name : ''),
    created: isTime(p.created) ? p.created : 0,
    updated: isTime(p.updated) ? p.updated : 0,
    colors: p.colors.map(normalizeOklch),
  };
}

function readStoredDesign(raw: unknown): StoredDesign | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID.test(r.id)) return null;
  return {
    id: r.id,
    name: cleanName(typeof r.name === 'string' ? r.name : ''),
    created: isTime(r.created) ? r.created : 0,
    updated: isTime(r.updated) ? r.updated : 0,
    design: r.design,
  };
}

export function createLibrary<V extends SettingValues, Data>(options: {
  readonly storage: KeyValueStorage;
  readonly format: DesignFormat<V, Data>;
  readonly presets?: readonly Preset<Design<V, Data>>[];
  /** Clock and id maker, replaceable in tests. */
  readonly now?: () => number;
  readonly newId?: () => string;
}): Library<Design<V, Data>> {
  type D = Design<V, Data>;
  const { storage, format } = options;
  const now = options.now ?? Date.now;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const designPrefix = `${format.tool}:design:`;
  const palettePrefix = `${format.tool}:palette:`;

  const presets: LibraryItem<D>[] = (options.presets ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    created: 0,
    updated: 0,
    design: p.design,
    builtIn: true,
  }));
  const presetIds = new Set(presets.map((p) => p.id));

  const toItem = (stored: StoredDesign): LibraryItem<D> => ({
    id: stored.id,
    name: stored.name,
    created: stored.created,
    updated: stored.updated,
    design: format.parse(stored.design),
    builtIn: false,
  });

  const write = async (stored: StoredDesign) => {
    await storage.set(designPrefix + stored.id, stored);
    return toItem(stored);
  };

  const readStored = async (id: string) => readStoredDesign(await storage.get(designPrefix + id));

  const requireStored = async (id: string) => {
    if (presetIds.has(id)) throw new Error('Built-in presets cannot be changed. Duplicate it first.');
    const stored = await readStored(id);
    if (!stored) throw new Error(`No saved design with id "${id}"`);
    return stored;
  };

  const freshId = () => {
    let id = newId();
    while (presetIds.has(id)) id = newId();
    return id;
  };

  const allStored = async () => {
    const keys = await storage.keys(designPrefix);
    return (await storage.getMany(keys)).map(readStoredDesign).filter((s): s is StoredDesign => s !== null);
  };

  const allPalettes = async () => {
    const keys = await storage.keys(palettePrefix);
    return (await storage.getMany(keys)).map(readPalette).filter((p): p is SavedPalette => p !== null);
  };

  const requirePalette = async (id: string) => {
    const palette = readPalette(await storage.get(palettePrefix + id));
    if (!palette) throw new Error(`No saved palette with id "${id}"`);
    return palette;
  };

  return {
    presets,

    async list() {
      const items: LibraryItem<D>[] = [];
      const unreadable: UnreadableItem[] = [];
      for (const stored of await allStored()) {
        try {
          items.push(toItem(stored));
        } catch (error) {
          if (!(error instanceof DesignFormatError)) throw error;
          unreadable.push({ id: stored.id, name: stored.name, error });
        }
      }
      items.sort((a, b) => b.updated - a.updated);
      return { items, unreadable };
    },

    async get(id) {
      const preset = presets.find((p) => p.id === id);
      if (preset) return preset;
      const stored = await readStored(id);
      return stored ? toItem(stored) : undefined;
    },

    async save(name, design) {
      const time = now();
      return write({ id: freshId(), name: cleanName(name), created: time, updated: time, design });
    },

    async overwrite(id, design) {
      const stored = await requireStored(id);
      return write({ ...stored, design, updated: now() });
    },

    async rename(id, name) {
      const stored = await requireStored(id);
      return write({ ...stored, name: cleanName(name), updated: now() });
    },

    async duplicate(id) {
      const source = await this.get(id);
      if (!source) throw new Error(`No saved design with id "${id}"`);
      return this.save(`${source.name} copy`, source.design);
    },

    async remove(id) {
      await requireStored(id);
      await storage.delete(designPrefix + id);
    },

    async listPalettes() {
      return (await allPalettes()).sort((a, b) => b.updated - a.updated);
    },

    async savePalette(name, colors) {
      if (!colors.every(isOklch)) throw new Error('A palette holds OKLCH colours only');
      const time = now();
      const palette: SavedPalette = { id: newId(), name: cleanName(name), created: time, updated: time, colors: colors.map(normalizeOklch) };
      await storage.set(palettePrefix + palette.id, palette);
      return palette;
    },

    async renamePalette(id, name) {
      const palette = { ...(await requirePalette(id)), name: cleanName(name), updated: now() };
      await storage.set(palettePrefix + id, palette);
      return palette;
    },

    async removePalette(id) {
      await requirePalette(id);
      await storage.delete(palettePrefix + id);
    },

    async exportBackup() {
      return {
        kind: BACKUP_KIND,
        version: BACKUP_VERSION,
        tool: format.tool,
        designs: await allStored(),
        palettes: await allPalettes(),
      };
    },

    async importBackup(raw) {
      const backup = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
      if (backup.kind !== BACKUP_KIND || typeof backup.version !== 'number') {
        throw new Error('This file is not a Procedural Designs backup.');
      }
      if (backup.version > BACKUP_VERSION) {
        throw new Error('This backup was made with a newer version. Reload the page to update, then try again.');
      }
      if (backup.tool !== format.tool) throw new Error(`This backup is for another tool, not ${format.name}.`);

      const report = { added: 0, updated: 0, unchanged: 0, skipped: 0 };
      const merge = async (key: string, incoming: StoredDesign | SavedPalette, existing: { updated: number } | null) => {
        if (existing && existing.updated >= incoming.updated) report.unchanged++;
        else {
          await storage.set(key, incoming);
          report[existing ? 'updated' : 'added']++;
        }
      };

      for (const raw of Array.isArray(backup.designs) ? backup.designs : []) {
        const stored = readStoredDesign(raw);
        let design: D;
        try {
          if (!stored) throw new Error('unreadable');
          design = format.parse(stored.design);
        } catch {
          report.skipped++;
          continue;
        }
        const id = presetIds.has(stored.id) ? freshId() : stored.id;
        await merge(designPrefix + id, { ...stored, id, design }, await readStored(id));
      }

      for (const raw of Array.isArray(backup.palettes) ? backup.palettes : []) {
        const palette = readPalette(raw);
        if (!palette) {
          report.skipped++;
          continue;
        }
        await merge(palettePrefix + palette.id, palette, readPalette(await storage.get(palettePrefix + palette.id)));
      }
      return report;
    },
  };
}
