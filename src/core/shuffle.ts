/**
 * Shuffle (engine rule 3 and docs/sunset-spec.md section 5): new values for settings, inside each
 * setting's shuffle range, never touching locked settings.
 *
 * - `shuffleValues` changes settings; `shuffleDesign` shuffles a whole design for a scope (everything,
 *   or some sections), with the tool's own data (palette, points) shuffled by the tool's hook.
 * - `amount` is the intensity, from Nudge (near 0: small moves around the current design) to Wild (1).
 * - Colour modes say how the palette changes: new colours in a harmony, the same colours in a new order, or
 *   all hues turned together.
 * - Near-repeat avoidance lives in repeats.ts; the editor (src/ui/editor.tsx) puts the pieces together.
 */
import { normalizeOklch, toGamut, type Oklch } from './color.ts';
import type { Design, Ratio } from './design.ts';
import { ANY_MOOD, type Harmony, type Mood } from './palette.ts';
import type { AnySetting, SettingValue, SettingValues, SettingsDefinition } from './settings.ts';
import { settingLock } from './store.ts';

export interface ShuffleOptions {
  /** Settings to consider. Defaults to every setting. */
  readonly ids?: readonly string[];
  /** Locked items (store lock keys). Locked settings are never changed. */
  readonly locks: readonly string[];
  /** Numbers from 0 (included) to 1 (not included), for example `mulberry32(seed)`. */
  readonly random: () => number;
  /** How far values move: near 0 nudges the current value, 1 picks anywhere in the shuffle range. Default 1. */
  readonly amount?: number;
}

const decimals = (step: number) => {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
};

/** Snaps a number to the setting's step grid (counted from its minimum) and keeps it in range. */
export function snapToStep(value: number, min: number, max: number, step: number): number {
  const snapped = min + Math.round((value - min) / step) * step;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimals(step)));
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpHue(a: number, b: number, t: number): number {
  const delta = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + delta * t) % 360) + 360) % 360;
}

function randomColor(random: () => number): Oklch {
  return { l: lerp(0.3, 0.9, random()), c: lerp(0.04, 0.25, random()), h: random() * 360, alpha: 1 };
}

function shuffleOne(setting: AnySetting, current: SettingValue, random: () => number, amount: number): SettingValue {
  switch (setting.kind) {
    case 'number': {
      if (!setting.shuffle) return current;
      const target = lerp(setting.shuffle.min, setting.shuffle.max, random());
      return snapToStep(lerp(current as number, target, amount), setting.min, setting.max, setting.step);
    }
    case 'choice': {
      if (!setting.shuffle || setting.shuffle.length === 0 || random() >= amount) return current;
      const others = setting.shuffle.filter((v) => v !== current);
      const pool = others.length > 0 ? others : setting.shuffle;
      return pool[Math.floor(random() * pool.length)];
    }
    case 'toggle':
      // At full amount the result is a fair coin; smaller amounts flip less often.
      return setting.shuffle && random() < amount / 2 ? !current : current;
    case 'color': {
      if (!setting.shuffle) return current;
      const from = current as Oklch;
      const to = randomColor(random);
      return normalizeOklch(
        toGamut({ l: lerp(from.l, to.l, amount), c: lerp(from.c, to.c, amount), h: lerpHue(from.h, to.h, amount), alpha: from.alpha }),
      );
    }
  }
}

/** Returns new values with the chosen, unlocked, shuffleable settings changed. Other values are kept as they are. */
export function shuffleValues<V extends SettingValues>(definition: SettingsDefinition<V>, values: V, options: ShuffleOptions): V {
  const amount = Math.min(1, Math.max(0, options.amount ?? 1));
  const ids = options.ids ?? definition.list.map((s) => s.id);
  const out: SettingValues = { ...values };
  if (amount === 0) return out as V;
  for (const id of ids) {
    const setting = definition.get(id);
    if (!setting || options.locks.includes(settingLock(id))) continue;
    out[id] = definition.normalizeValue(id, shuffleOne(setting, values[id], options.random, amount));
  }
  return out as V;
}

/** True when shuffle can change at least one of the given settings (unlocked and with a shuffle range). */
export function canShuffle(definition: SettingsDefinition, ids: readonly string[], locks: readonly string[]): boolean {
  return ids.some((id) => {
    const s = definition.get(id);
    if (!s || locks.includes(settingLock(id))) return false;
    switch (s.kind) {
      case 'number':
        return s.shuffle !== false;
      case 'choice':
        return s.shuffle !== false && s.shuffle.length > 1;
      default:
        return s.shuffle;
    }
  });
}

// ---------- Scopes, colour modes and whole designs ----------

/** The id of the scope that shuffles everything (except settings marked `shuffleAlone`). */
export const EVERYTHING = 'all';

/** What one shuffle changes: everything, or the settings and tool data of some sections. */
export interface ShuffleScope {
  readonly id: string;
  readonly label: string;
  /** Sections it covers. Left out for "Everything". */
  readonly sections?: readonly string[];
}

/** Every section as its own scope, after "Everything". Tools usually give their own, friendlier list. */
export function defaultScopes(definition: SettingsDefinition): ShuffleScope[] {
  return [{ id: EVERYTHING, label: 'Everything' }, ...definition.sections.map((s) => ({ id: s.id, label: s.label, sections: [s.id] }))];
}

/** A single section as a scope (the shuffle button on each section). */
export function sectionScope(definition: SettingsDefinition, sectionId: string): ShuffleScope {
  const section = definition.sections.find((s) => s.id === sectionId);
  if (!section) throw new Error(`Unknown section "${sectionId}"`);
  return { id: section.id, label: section.label, sections: [section.id] };
}

/** The settings a scope shuffles. "Everything" leaves out settings that are shuffled only on their own. */
export function scopeSettingIds(definition: SettingsDefinition, scope: ShuffleScope): string[] {
  if (!scope.sections) return definition.list.filter((s) => !s.shuffleAlone).map((s) => s.id);
  return scope.sections.flatMap((id) => definition.inSection(id).map((s) => s.id));
}

export type ColourMode = 'new' | 'reorder' | 'shift';

/** How shuffle changes a palette. Locked colours never change in any mode. */
export interface ColourShuffle {
  /** New colours in a harmony, the same colours in a new order, or every hue turned by the same amount. */
  readonly mode: ColourMode;
  /** For new colours: the harmony, or "any" for a different one each time. */
  readonly harmony: Harmony | 'any';
  /** For new colours: warm or cool, dark or light, muted or vivid. */
  readonly mood: Mood;
}

export const DEFAULT_COLOUR_SHUFFLE: ColourShuffle = { mode: 'new', harmony: 'any', mood: ANY_MOOD };

/** Name of an intensity, for labels: Nudge, Medium or Wild. */
export function intensityName(amount: number): 'Nudge' | 'Medium' | 'Wild' {
  return amount < 0.35 ? 'Nudge' : amount < 0.75 ? 'Medium' : 'Wild';
}

/** Options a tool's data hook receives, once per section in the scope (or once with "all"). */
export interface DataShuffleOptions {
  /** "all" or one section id. */
  readonly scope: string;
  readonly locks: readonly string[];
  readonly random: () => number;
  readonly amount: number;
  readonly ratio: Ratio;
  readonly colours: ColourShuffle;
}

/** Shuffles a tool's own data for one scope. Returns the same object when nothing changed. */
export type DataShuffle<Data> = (data: Data, options: DataShuffleOptions) => Data;

export interface DesignShuffleOptions<Data> {
  readonly scope: ShuffleScope;
  readonly locks: readonly string[];
  readonly random: () => number;
  readonly amount: number;
  readonly colours?: ColourShuffle;
  readonly data?: DataShuffle<Data>;
}

/**
 * A shuffled copy of a design for one scope: its settings, then the tool's data for each section in the
 * scope. "Everything" also picks a new seed. Locked settings and items stay exactly as they are. The same
 * random numbers always give the same result.
 */
export function shuffleDesign<V extends SettingValues, Data>(
  definition: SettingsDefinition<V>,
  design: Design<V, Data>,
  options: DesignShuffleOptions<Data>,
): Design<V, Data> {
  const { scope, locks, random } = options;
  const amount = Math.min(1, Math.max(0, options.amount));
  const colours = options.colours ?? DEFAULT_COLOUR_SHUFFLE;
  const all = !scope.sections;
  const settings = shuffleValues(definition, design.settings, { ids: scopeSettingIds(definition, scope), locks, random, amount });
  let data = design.data;
  if (options.data && amount > 0) {
    for (const section of scope.sections ?? [EVERYTHING]) {
      data = options.data(data, { scope: section, locks, random, amount, ratio: design.ratio, colours });
    }
  }
  const seed = all && amount > 0 ? Math.floor(random() * 4294967296) >>> 0 : design.seed;
  return { ...design, seed, settings, data };
}
