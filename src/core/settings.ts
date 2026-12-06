/**
 * The settings definition. Each tool declares every setting exactly once here; controls, reset,
 * locks, shuffle, undo, library items and links all read from it (engine rule 1).
 */
import { isOklch, normalizeOklch, sameColor, type Oklch } from './color.ts';

export type SettingValue = number | boolean | string | Oklch;
export type SettingValues = Record<string, SettingValue>;
export type QualityLevel = 'simple' | 'full';

export interface Section {
  readonly id: string;
  readonly label: string;
}

/** Show a setting only while another setting has one of the listed values. */
export interface SettingCondition {
  readonly id: string;
  readonly is: readonly (string | number | boolean)[];
}

interface SettingBase<Id extends string, V extends SettingValue> {
  readonly id: Id;
  readonly label: string;
  readonly section: string;
  readonly default: V;
  /** Whether a lock button is offered. Locked settings are never changed by shuffle. */
  readonly lockable: boolean;
  /** Whether the setting can change over time in motion designs (phase 2). */
  readonly animatable: boolean;
  readonly help?: string;
  /** Show only while this condition holds; with a list, only while every condition holds. */
  readonly when?: SettingCondition | readonly SettingCondition[];
  /**
   * Shuffled only when its own section is shuffled, never by "Shuffle everything" (Sunset's gradient
   * type: shuffling everything should give new looks of the same type).
   */
  readonly shuffleAlone?: boolean;
  /** Shown only after "More settings" is opened. Affects the interface only, never the stored design. */
  readonly advanced?: boolean;
}

export interface NumberSetting<Id extends string = string> extends SettingBase<Id, number> {
  readonly kind: 'number';
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  /** Range shuffle picks from, or false to never shuffle. */
  readonly shuffle: { readonly min: number; readonly max: number } | false;
  /** Quality limit: in Simple quality the value is capped here. */
  readonly simpleMax?: number;
}

export interface ChoiceSetting<Id extends string = string, V extends string = string> extends SettingBase<Id, V> {
  readonly kind: 'choice';
  readonly options: readonly { readonly value: V; readonly label: string }[];
  /** Values shuffle picks from, or false to never shuffle. */
  readonly shuffle: readonly V[] | false;
}

export interface ToggleSetting<Id extends string = string> extends SettingBase<Id, boolean> {
  readonly kind: 'toggle';
  readonly shuffle: boolean;
  /** Quality limit: in Simple quality the setting is switched off. */
  readonly simpleOff?: boolean;
}

export interface ColorSetting<Id extends string = string> extends SettingBase<Id, Oklch> {
  readonly kind: 'color';
  readonly shuffle: boolean;
}

export type AnySetting = NumberSetting | ChoiceSetting | ToggleSetting | ColorSetting;

/** The value type for each setting id, worked out from the list of settings. */
export type ValuesOf<S extends readonly AnySetting[]> = { -readonly [D in S[number] as D['id']]: D['default'] };

type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
type Common = 'lockable' | 'animatable';

/** Declares a number setting. Shuffle uses the full range unless given; lockable by default. */
export function number<const Id extends string>(
  def: Optional<Omit<NumberSetting<Id>, 'kind'>, Common | 'shuffle'>,
): NumberSetting<Id> {
  return { lockable: true, animatable: false, shuffle: { min: def.min, max: def.max }, ...def, kind: 'number' };
}

/** Declares a choice setting. Shuffle picks from every option unless given; lockable by default. */
export function choice<const Id extends string, const V extends string>(
  def: Optional<Omit<ChoiceSetting<Id, V>, 'kind' | 'default'>, Common | 'shuffle'> & { readonly default: NoInfer<V> },
): ChoiceSetting<Id, V> {
  return { lockable: true, animatable: false, shuffle: def.options.map((o) => o.value), ...def, kind: 'choice' };
}

/** Declares an on/off setting. Shuffled by default; lockable by default. */
export function toggle<const Id extends string>(
  def: Optional<Omit<ToggleSetting<Id>, 'kind'>, Common | 'shuffle'>,
): ToggleSetting<Id> {
  return { lockable: true, animatable: false, shuffle: true, ...def, kind: 'toggle' };
}

/** Declares a single-colour setting. Shuffled by default; lockable by default. */
export function color<const Id extends string>(
  def: Optional<Omit<ColorSetting<Id>, 'kind'>, Common | 'shuffle'>,
): ColorSetting<Id> {
  return { lockable: true, animatable: false, shuffle: true, ...def, kind: 'color' };
}

export interface SettingsDefinition<V extends SettingValues = SettingValues> {
  readonly sections: readonly Section[];
  readonly list: readonly AnySetting[];
  get(id: string): AnySetting | undefined;
  inSection(sectionId: string): readonly AnySetting[];
  /** A fresh object holding every default value. */
  defaults(): V;
  /** Cleans one value: wrong types become the default, numbers are clamped to the range, colours to valid ranges. */
  normalizeValue(id: string, value: unknown): SettingValue;
  /** Cleans stored values: missing or broken values become the default, unknown ids are dropped. */
  normalize(raw: unknown): V;
  isDefault(id: string, value: SettingValue): boolean;
  /** Applies each setting's quality limit for the given level. */
  applyQuality(values: V, level: QualityLevel): V;
  /** False when the setting's `when` condition is not met by the current values. */
  isVisible(id: string, values: V): boolean;
}

/** A setting's `when` as a list (empty when it is always shown). */
export function conditionsOf(setting: Pick<AnySetting, 'when'>): readonly SettingCondition[] {
  const when = setting.when;
  if (!when) return [];
  return 'id' in when ? [when as SettingCondition] : (when as readonly SettingCondition[]);
}

export function sameValue(a: SettingValue, b: SettingValue): boolean {
  if (typeof a === 'object' && typeof b === 'object') return sameColor(a, b);
  return Object.is(a, b);
}

const ID = /^[a-z][A-Za-z0-9]*$/;

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Settings definition: ${message}`);
}

function validate(sections: readonly Section[], list: readonly AnySetting[]) {
  const sectionIds = new Set(sections.map((s) => s.id));
  check(sectionIds.size === sections.length, 'section ids must be unique');
  const ids = new Set<string>();
  for (const s of list) {
    check(ID.test(s.id), `"${s.id}" must be camelCase letters and digits`);
    check(!ids.has(s.id), `"${s.id}" is declared twice`);
    ids.add(s.id);
    check(sectionIds.has(s.section), `"${s.id}" uses unknown section "${s.section}"`);
    if (s.kind === 'number') {
      check(s.min < s.max, `"${s.id}" needs min below max`);
      check(s.step > 0, `"${s.id}" needs a step above 0`);
      check(s.default >= s.min && s.default <= s.max, `"${s.id}" default is outside its range`);
      if (s.shuffle) check(s.shuffle.min >= s.min && s.shuffle.max <= s.max && s.shuffle.min <= s.shuffle.max, `"${s.id}" shuffle range is outside its range`);
      if (s.simpleMax !== undefined) check(s.simpleMax >= s.min && s.simpleMax <= s.max, `"${s.id}" simpleMax is outside its range`);
    } else if (s.kind === 'choice') {
      const values = s.options.map((o) => o.value);
      check(values.length > 0 && new Set(values).size === values.length, `"${s.id}" needs unique options`);
      check(values.includes(s.default), `"${s.id}" default is not one of its options`);
      if (s.shuffle) check(s.shuffle.every((v) => values.includes(v)), `"${s.id}" shuffles a value that is not an option`);
    } else if (s.kind === 'color') {
      check(isOklch(s.default), `"${s.id}" default must be an OKLCH colour`);
    }
  }
  for (const s of list) {
    for (const c of conditionsOf(s)) check(ids.has(c.id) && c.id !== s.id, `"${s.id}" depends on unknown setting "${c.id}"`);
  }
}

export function defineSettings<const S extends readonly AnySetting[]>(spec: {
  readonly sections: readonly Section[];
  readonly settings: S;
}): SettingsDefinition<ValuesOf<S>> {
  type V = ValuesOf<S>;
  const { sections } = spec;
  const list: readonly AnySetting[] = spec.settings;
  validate(sections, list);
  const byId = new Map(list.map((s) => [s.id, s]));

  const normalizeValue = (id: string, value: unknown): SettingValue => {
    const s = byId.get(id);
    if (!s) throw new Error(`Unknown setting "${id}"`);
    switch (s.kind) {
      case 'number':
        return typeof value === 'number' && Number.isFinite(value) ? Math.min(s.max, Math.max(s.min, value)) : s.default;
      case 'choice':
        return s.options.some((o) => o.value === value) ? (value as string) : s.default;
      case 'toggle':
        return typeof value === 'boolean' ? value : s.default;
      case 'color':
        return isOklch(value) ? normalizeOklch(value) : s.default;
    }
  };

  return {
    sections,
    list,
    get: (id) => byId.get(id),
    inSection: (sectionId) => list.filter((s) => s.section === sectionId),
    defaults: () => Object.fromEntries(list.map((s) => [s.id, s.default])) as V,
    normalizeValue,
    normalize(raw) {
      const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      return Object.fromEntries(list.map((s) => [s.id, normalizeValue(s.id, source[s.id])])) as V;
    },
    isDefault(id, value) {
      const s = byId.get(id);
      return s !== undefined && sameValue(s.default, value);
    },
    applyQuality(values, level) {
      if (level === 'full') return values;
      const out: SettingValues = { ...values };
      for (const s of list) {
        if (s.kind === 'number' && s.simpleMax !== undefined) out[s.id] = Math.min(out[s.id] as number, s.simpleMax);
        if (s.kind === 'toggle' && s.simpleOff) out[s.id] = false;
      }
      return out as V;
    },
    isVisible(id, values) {
      const setting = byId.get(id);
      if (!setting) return true;
      return conditionsOf(setting).every((when) => {
        const current = (values as SettingValues)[when.id];
        return typeof current !== 'object' && when.is.includes(current);
      });
    },
  };
}
