/**
 * The editor context: one tool's store and settings definition, shared by every control in the
 * interface kit. Controls read the definition (engine rule 1) and change the design only through the
 * store (engine rule 3), so undo, reset, locks and shuffle work the same in every tool.
 *
 * Tools with their own data (Sunset's palette and colour points) pass `data` hooks, so the section
 * buttons and the Shuffle button treat those items like settings: shuffled within their section,
 * locked all at once, reset with the section.
 *
 * The shuffle engine lives here (docs/sunset-spec.md section 5): scopes, intensity (Nudge to Wild),
 * colour modes and near-repeat avoidance. Each shuffle is one undo step and goes into the history strip.
 */
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { randomSeed, type Design, type Ratio } from '../core/design.ts';
import { mulberry32 } from '../core/render/random.ts';
import type { Scene } from '../core/render/types.ts';
import { nearestDistance, REPEAT_ATTEMPTS, REPEAT_THUMB_SIDE, repeatThreshold, toLab } from '../core/repeats.ts';
import type { QualityLevel, SettingValues, SettingsDefinition } from '../core/settings.ts';
import {
  DEFAULT_COLOUR_SHUFFLE,
  defaultScopes,
  EVERYTHING,
  sectionScope,
  shuffleDesign,
  type ColourShuffle,
  type DataShuffle,
  type ShuffleScope,
} from '../core/shuffle.ts';
import { settingLock, type DesignState, type DesignStore } from '../core/store.ts';
import type { HistoryStrip } from '../core/strip.ts';
import { PictureCache, renderThumbnail } from './thumbnails.ts';
import { notify } from './toast.tsx';

type AnyState = DesignState<SettingValues, unknown>;
export type AnyDesign = Design<SettingValues, unknown>;

/** How a tool's own data (not settings) joins in with shuffle, lock-all and reset. */
export interface DataHooks<Data = unknown> {
  /**
   * Shuffles the data for a scope: "all" or a section id. Locked items stay. Returns the same object
   * when nothing could change.
   */
  shuffle?: DataShuffle<Data>;
  /** Whether the tool has a palette, so the Shuffle window offers colour modes. */
  colourModes?: boolean;
  /** Lock keys of the data items in a section, so "lock all" covers them too. */
  lockKeys?(sectionId: string, data: Data): readonly string[];
  /** The data after resetting a section. */
  resetSection?(sectionId: string, data: Data, ratio: Ratio): Data;
  /** The locks that still apply after another design was opened (locks of items that are gone are dropped). */
  liveLocks?(locks: readonly string[], data: Data): readonly string[];
}

export interface EditorContextValue {
  readonly store: DesignStore<SettingValues, unknown>;
  readonly settings: SettingsDefinition;
  readonly data: DataHooks;
  /** Quality level in use; controls show where Simple quality limits a setting. */
  readonly quality: QualityLevel;
  /** The scene that draws a design (for thumbnails, variations and compare), with quality limits applied. */
  scene(design: AnyDesign): Scene;
  /** What shuffle can change, "Everything" first. */
  readonly scopes: readonly ShuffleScope[];
  /** The history strip, when the tool keeps one. */
  readonly strip: HistoryStrip<AnyDesign> | null;
  /** Shuffle strength from 0 (nudge) to 1 (wild). */
  readonly shuffleAmount: number;
  setShuffleAmount(amount: number): void;
  /** What the main Shuffle button and Space change: a scope id. */
  readonly shuffleScope: string;
  setShuffleScope(scope: string): void;
  /** How shuffle changes the palette. */
  readonly colourShuffle: ColourShuffle;
  setColourShuffle(mode: ColourShuffle): void;
  /** A scope by id, or a single section by its id. Unknown ids mean everything. */
  scopeFor(id: string): ShuffleScope;
  /** A shuffled copy of a design (no near-repeat check), at the current intensity unless given. */
  variant(design: AnyDesign, scope: ShuffleScope, amount?: number): AnyDesign;
  /** Up to `count` shuffled copies that differ from the design and from each other. */
  variants(design: AnyDesign, count: number, scopeId?: string): Promise<AnyDesign[]>;
  /** Shuffles a scope (default: the chosen one) as one undo step, skipping near-repeats. */
  shuffle(scopeId?: string): Promise<void>;
  /** The shuffle button on a section. */
  shuffleSection(sectionId: string): Promise<void>;
  /** Shuffles what the Shuffle window says. Used by the Shuffle button and the Space key. */
  shuffleInScope(): void;
  /** Replaces the design as one undo step (history strip, a variation, a library item). */
  openDesign(design: AnyDesign, label: string): void;
  /** Adds designs to the history strip. */
  record(items: readonly { design: AnyDesign; label: string }[]): void;
  /** Resets a section's settings and the tool's data in it, as one undo step. */
  resetSection(sectionId: string): void;
  /** Every lock key in a section: its lockable settings and the tool's items. */
  sectionLockKeys(sectionId: string, data: unknown): readonly string[];
  /** The 9-variations dialog. */
  readonly variationsOpen: boolean;
  setVariationsOpen(open: boolean): void;
  /** A design shown over the canvas for a before/after comparison ("Compare with starred"). */
  readonly compareWith: AnyDesign | null;
  setCompareWith(design: AnyDesign | null): void;
}

const EditorContext = createContext<EditorContextValue | null>(null);

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Tiny pictures of recent designs for near-repeat checks, kept in memory only. */
const repeatLabs = new PictureCache<Float32Array | null>(240);
/** Recent strip items a new shuffle is compared with, besides the current design. */
const RECENT = 8;

export function EditorProvider<V extends SettingValues, Data>(props: {
  readonly store: DesignStore<V, Data>;
  readonly settings: SettingsDefinition<V>;
  readonly data?: DataHooks<Data>;
  readonly quality: QualityLevel;
  /** Draws a design: the same scene the canvas uses. */
  readonly scene: (design: Design<V, Data>, quality: QualityLevel) => Scene;
  /** Shuffle scopes, "Everything" first. Default: everything plus each section. */
  readonly scopes?: readonly ShuffleScope[];
  readonly strip?: HistoryStrip<Design<V, Data>>;
  readonly children: ReactNode;
}) {
  const { quality, children } = props;
  // Controls are tool-neutral; the tool's own types are erased here and kept in the tool's code.
  const store = props.store as unknown as DesignStore<SettingValues, unknown>;
  const settings = props.settings as unknown as SettingsDefinition;
  const hooks = (props.data ?? {}) as DataHooks;
  const toScene = props.scene as unknown as (design: AnyDesign, quality: QualityLevel) => Scene;
  const strip = (props.strip ?? null) as unknown as HistoryStrip<AnyDesign> | null;
  const [shuffleAmount, setShuffleAmount] = useState(0.5);
  const [shuffleScope, setShuffleScope] = useState(EVERYTHING);
  const [colourShuffle, setColourShuffle] = useState<ColourShuffle>(DEFAULT_COLOUR_SHUFFLE);
  const [variationsOpen, setVariationsOpen] = useState(false);
  const [compareWith, setCompareWith] = useState<AnyDesign | null>(null);
  const busy = useRef(false);

  const value = useMemo<EditorContextValue>(() => {
    const scopes = props.scopes ?? defaultScopes(settings);
    const scene = (design: AnyDesign) => toScene(design, quality);
    const scopeFor = (id: string): ShuffleScope =>
      scopes.find((s) => s.id === id) ?? (settings.sections.some((s) => s.id === id) ? sectionScope(settings, id) : scopes[0]);

    const variant = (design: AnyDesign, scope: ShuffleScope, amount = shuffleAmount) =>
      shuffleDesign(settings, design, {
        scope,
        locks: store.getState().locks,
        random: mulberry32(randomSeed()),
        amount,
        colours: colourShuffle,
        data: hooks.shuffle,
      });

    /** A tiny picture for comparing, or null when it cannot be drawn (then nothing is skipped). */
    const labOf = async (design: AnyDesign): Promise<Float32Array | null> => {
      const key = `${quality}|${JSON.stringify(design)}`;
      const cached = repeatLabs.get(key);
      if (cached !== undefined) return cached;
      let lab: Float32Array | null = null;
      try {
        lab = toLab(await renderThumbnail(scene(design), REPEAT_THUMB_SIDE, REPEAT_THUMB_SIDE));
      } catch {
        lab = null;
      }
      repeatLabs.set(key, lab);
      return lab;
    };

    const recentLabs = async (design: AnyDesign) => {
      const recent = [design, ...(strip?.getState().entries.slice(-RECENT).map((e) => e.design) ?? [])];
      return (await Promise.all(recent.map(labOf))).filter((l): l is Float32Array => l !== null);
    };

    /** A shuffled design that does not look like the current one or recent ones, or null when nothing can change. */
    const freshVariant = async (base: AnyDesign, scope: ShuffleScope) => {
      const threshold = repeatThreshold(shuffleAmount);
      const recent = await recentLabs(base);
      let best: AnyDesign | null = null;
      let bestDistance = -Infinity;
      for (let i = 0; i < REPEAT_ATTEMPTS; i++) {
        // When gentle shuffles keep giving the same design (only on/off and choice settings in scope), go wild once.
        const amount = i === REPEAT_ATTEMPTS - 1 && best === null ? 1 : shuffleAmount;
        const candidate = variant(base, scope, amount);
        if (same(candidate, base)) continue;
        const lab = await labOf(candidate);
        if (!lab || recent.length === 0) return candidate;
        const distance = nearestDistance(lab, recent);
        if (distance >= threshold) return candidate;
        if (distance > bestDistance) {
          best = candidate;
          bestDistance = distance;
        }
      }
      return best;
    };

    const shuffleWith = async (scope: ShuffleScope, label: string) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const before = store.getState().design;
        const result = await freshVariant(before, scope);
        if (!result) {
          notify('Everything here is locked, so shuffle has nothing to change.');
          return;
        }
        // Something else changed the design while the thumbnails were drawn: keep that change instead.
        if (store.getState().design !== before) return;
        store.getState().change(label, () => result);
        strip?.getState().add([
          { design: before, label: 'Before shuffle' },
          { design: result, label },
        ]);
      } finally {
        busy.current = false;
      }
    };

    const shuffleLabel = (scope: ShuffleScope) => (scope.sections ? `Shuffle ${scope.label.toLowerCase()}` : 'Shuffle');

    return {
      store,
      settings,
      data: hooks,
      quality,
      scene,
      scopes,
      strip,
      shuffleAmount,
      setShuffleAmount,
      shuffleScope: scopeFor(shuffleScope).id,
      setShuffleScope,
      colourShuffle,
      setColourShuffle,
      scopeFor,
      variant,
      async variants(design, count, scopeId = shuffleScope) {
        const scope = scopeFor(scopeId);
        // Siblings may sit a little closer to each other than a single shuffle to the current design.
        const threshold = repeatThreshold(shuffleAmount) * 0.7;
        const base = await labOf(design);
        const seen: Float32Array[] = base ? [base] : [];
        const chosen: AnyDesign[] = [];
        const spare: { design: AnyDesign; distance: number }[] = [];
        for (let i = 0; i < count * 3 && chosen.length < count; i++) {
          const candidate = variant(design, scope, i >= count * 2 && chosen.length + spare.length === 0 ? 1 : shuffleAmount);
          if (same(candidate, design) || chosen.some((c) => same(c, candidate))) continue;
          const lab = await labOf(candidate);
          const distance = lab ? nearestDistance(lab, seen) : Infinity;
          if (distance >= threshold) {
            chosen.push(candidate);
            if (lab) seen.push(lab);
          } else spare.push({ design: candidate, distance });
        }
        spare.sort((a, b) => b.distance - a.distance);
        while (chosen.length < count && spare.length > 0) chosen.push(spare.shift()!.design);
        return chosen;
      },
      shuffle: (scopeId = shuffleScope) => {
        const scope = scopeFor(scopeId);
        return shuffleWith(scope, shuffleLabel(scope));
      },
      shuffleSection(sectionId) {
        const scope = sectionScope(settings, sectionId);
        return shuffleWith(scope, shuffleLabel(scope));
      },
      shuffleInScope() {
        const scope = scopeFor(shuffleScope);
        void shuffleWith(scope, shuffleLabel(scope));
      },
      openDesign(design, label) {
        store.getState().open(design, label);
        if (!hooks.liveLocks) return;
        const state = store.getState();
        const kept = hooks.liveLocks(state.locks, state.design.data);
        if (kept.length !== state.locks.length) state.setLocks(kept);
      },
      record(items) {
        strip?.getState().add(items);
      },
      resetSection(sectionId) {
        const found = settings.sections.find((s) => s.id === sectionId);
        if (!found) throw new Error(`Unknown section "${sectionId}"`);
        const defaults = Object.fromEntries(settings.inSection(sectionId).map((s) => [s.id, s.default]));
        store.getState().change(`Reset ${found.label}`, (d) => {
          const next = {
            ...d,
            settings: { ...d.settings, ...defaults },
            data: hooks.resetSection ? hooks.resetSection(sectionId, d.data, d.ratio) : d.data,
          };
          return same(next, d) ? d : next;
        });
      },
      sectionLockKeys(sectionId, data) {
        const own = settings
          .inSection(sectionId)
          .filter((s) => s.lockable)
          .map((s) => settingLock(s.id));
        return [...own, ...(hooks.lockKeys?.(sectionId, data) ?? [])];
      },
      variationsOpen,
      setVariationsOpen,
      compareWith,
      setCompareWith,
    };
    // `hooks`, `scene` and `scopes` are the tool's constant objects.
  }, [store, settings, quality, shuffleAmount, shuffleScope, colourShuffle, variationsOpen, compareWith, props.data, props.scene, props.scopes, strip]);

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useEditor(): EditorContextValue {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error('Interface kit controls must sit inside <EditorProvider>.');
  return editor;
}

/** Reads part of the design state and re-renders when it changes. */
export function useDesign<T>(selector: (state: AnyState) => T): T {
  return useStore(useEditor().store, selector);
}

/**
 * Groups everything between `begin` and `end` into one undo step (one drag, one picker session, one
 * held arrow key). `begin` does nothing while a step is already open.
 */
export function useGesture(label: string) {
  const { store } = useEditor();
  return useMemo(
    () => ({
      begin(override?: string) {
        if (!store.getState().gesture) store.getState().beginGesture(override ?? label);
      },
      end() {
        store.getState().endGesture();
      },
    }),
    [store, label],
  );
}
