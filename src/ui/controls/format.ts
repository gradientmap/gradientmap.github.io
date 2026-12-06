/** Number formatting and parsing for controls. Kept free of React so it can be tested in Node. */
import { conditionsOf, type AnySetting, type ChoiceSetting, type NumberSetting } from '../../core/settings.ts';

export function stepDecimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** "0.35", "90°", "12 px": the value at the setting's step precision, with its unit. */
export function formatNumber(value: number, setting: Pick<NumberSetting, 'step' | 'unit'>): string {
  const text = value.toFixed(stepDecimals(setting.step));
  if (!setting.unit) return text;
  return /^[°%]$/.test(setting.unit) ? `${text}${setting.unit}` : `${text} ${setting.unit}`;
}

/** Reads a typed number, ignoring a unit and accepting a comma as decimal mark. Null when it is not a number. */
export function parseNumber(text: string): number | null {
  const match = /-?\d+(?:[.,]\d*)?|-?[.,]\d+/.exec(text.trim());
  if (!match) return null;
  const value = Number(match[0].replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/** Inside a card titled "Grain", "Grain amount" is shown as "Amount". */
export function shortLabel(label: string, parent?: string): string {
  if (!parent) return label;
  const prefix = `${parent} `;
  if (!label.toLowerCase().startsWith(prefix.toLowerCase()) || label.length === prefix.length) return label;
  const rest = label.slice(prefix.length);
  return rest[0].toUpperCase() + rest.slice(1);
}

/** Short option lists show as a row of buttons; long ones as a dropdown. */
export function choiceAsButtons(setting: Pick<ChoiceSetting, 'options'>): boolean {
  const chars = setting.options.reduce((n, o) => n + o.label.length, 0);
  return setting.options.length <= 4 && chars <= 20;
}

/** Toggles that other settings in the same section depend on become cards (Grain with its amount and size). */
export function cardParents(list: readonly AnySetting[]): Set<string> {
  const ids = new Set(list.filter((s) => s.kind === 'toggle').map((s) => s.id));
  return new Set(list.flatMap((s) => conditionsOf(s).map((c) => c.id)).filter((id) => ids.has(id)));
}

/** The card a setting sits inside: the first toggle card it depends on, if any. */
export function cardOf(setting: AnySetting, parents: ReadonlySet<string>): string | undefined {
  return conditionsOf(setting).find((c) => parents.has(c.id))?.id;
}
