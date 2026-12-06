/**
 * The versioned design format (engine rule 2). A design is one JSON document with a `version`.
 * Older documents are carried forward by upgrade steps, one per version, before anything reads them.
 *
 * Shape rules every tool follows inside `data`: positions are 0–1 relative to the canvas, distances are
 * measured so circles stay circles when the ratio changes, colours are OKLCH, and images are never stored
 * (only colours taken from them).
 */
import type { SettingValues, SettingsDefinition } from './settings.ts';

/** Canvas ratio, for example { w: 4, h: 5 }. Pixel size is chosen at export. */
export interface Ratio {
  readonly w: number;
  readonly h: number;
}

export interface Design<V extends SettingValues = SettingValues, Data = unknown> {
  readonly tool: string;
  readonly version: number;
  /** Seed for all randomness (32-bit unsigned whole number). */
  readonly seed: number;
  readonly ratio: Ratio;
  readonly settings: V;
  /** Tool-specific structured data, such as palettes, colour points or curves. */
  readonly data: Data;
}

/** A design document as stored, before it is upgraded and checked. */
export type RawDesign = Record<string, unknown>;

/** Turns a version N document into a version N+1 document. It receives a private copy and may change it. */
export type UpgradeStep = (doc: RawDesign) => RawDesign;

export type DesignErrorReason = 'not-a-design' | 'other-tool' | 'newer-version' | 'damaged';

export class DesignFormatError extends Error {
  readonly reason: DesignErrorReason;
  constructor(reason: DesignErrorReason, message: string) {
    super(message);
    this.name = 'DesignFormatError';
    this.reason = reason;
  }
}

export interface DesignFormatSpec<V extends SettingValues, Data> {
  /** Short id stored in every document, for example "sunset". */
  readonly tool: string;
  /** Name shown in messages, for example "Sunset". */
  readonly name: string;
  /** Current version, starting at 1. Raise it whenever the stored shape changes. */
  readonly version: number;
  readonly settings: SettingsDefinition<V>;
  /** Upgrade steps keyed by the version they start from: `{ 1: v1ToV2, 2: v2ToV3 }`. */
  readonly upgrades: Readonly<Record<number, UpgradeStep>>;
  readonly defaultData: () => Data;
  /** Checks stored tool data (already upgraded) and repairs or replaces anything broken. */
  readonly normalizeData: (raw: unknown) => Data;
  readonly defaultRatio?: Ratio;
}

export interface DesignFormat<V extends SettingValues, Data> {
  readonly tool: string;
  readonly name: string;
  readonly version: number;
  readonly settings: SettingsDefinition<V>;
  /** A new design with default settings and data. Without a seed, a random one is chosen. */
  create(options?: { seed?: number; ratio?: Ratio }): Design<V, Data>;
  /** Upgrades and checks a stored document. Throws DesignFormatError when it cannot be opened. */
  parse(raw: unknown): Design<V, Data>;
}

const DEFAULT_RATIO: Ratio = { w: 1, h: 1 };

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function normalizeSeed(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) >>> 0 : 0;
}

function normalizeRatio(value: unknown, fallback: Ratio): Ratio {
  if (typeof value !== 'object' || value === null) return fallback;
  const { w, h } = value as Record<string, unknown>;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  return ok(w) && ok(h) ? { w, h } : fallback;
}

export function defineDesignFormat<V extends SettingValues, Data>(spec: DesignFormatSpec<V, Data>): DesignFormat<V, Data> {
  const { tool, name, version, settings, upgrades } = spec;
  if (!Number.isInteger(version) || version < 1) throw new Error(`${name}: version must be a whole number from 1`);
  for (let v = 1; v < version; v++) {
    if (typeof upgrades[v] !== 'function') throw new Error(`${name}: missing upgrade step from version ${v} to ${v + 1}`);
  }
  const defaultRatio = spec.defaultRatio ?? DEFAULT_RATIO;

  return {
    tool,
    name,
    version,
    settings,
    create(options = {}) {
      return {
        tool,
        version,
        seed: normalizeSeed(options.seed ?? randomSeed()),
        ratio: normalizeRatio(options.ratio, defaultRatio),
        settings: settings.defaults(),
        data: spec.defaultData(),
      };
    },
    parse(raw) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new DesignFormatError('not-a-design', 'This is not a design file.');
      }
      const stored = raw as RawDesign;
      if (stored.tool !== tool) {
        throw new DesignFormatError('other-tool', `This design was made with another tool, not ${name}.`);
      }
      const from = stored.version;
      if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) {
        throw new DesignFormatError('damaged', 'This design is damaged and cannot be opened.');
      }
      if (from > version) {
        throw new DesignFormatError(
          'newer-version',
          `This design was made with a newer version of ${name}. Reload the page to update, then try again.`,
        );
      }
      try {
        let doc = structuredClone(stored);
        for (let v = from; v < version; v++) {
          doc = upgrades[v](doc);
          doc.version = v + 1;
        }
        return {
          tool,
          version,
          seed: normalizeSeed(doc.seed),
          ratio: normalizeRatio(doc.ratio, defaultRatio),
          settings: settings.normalize(doc.settings),
          data: spec.normalizeData(doc.data),
        };
      } catch {
        throw new DesignFormatError('damaged', 'This design is damaged and cannot be opened.');
      }
    },
  };
}
