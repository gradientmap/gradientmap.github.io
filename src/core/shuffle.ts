/**
 * Basic shuffle (step 0.4): new values for settings, inside each setting's shuffle range, never touching
 * locked settings. The full shuffle engine (colour modes, no near-repeats, variations) arrives in step 1.5
 * and builds on this.
 */
import { normalizeOklch, toGamut, type Oklch } from './color.ts';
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
