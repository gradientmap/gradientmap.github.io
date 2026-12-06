/**
 * The editor context: one tool's store and settings definition, shared by every control in the
 * interface kit. Controls read the definition (engine rule 1) and change the design only through the
 * store (engine rule 3), so undo, reset, locks and shuffle work the same in every tool.
 *
 * Tools with their own data (Sunset's palette and colour points) pass `data` hooks, so the section
 * buttons and the Shuffle button treat those items like settings: shuffled within their section,
 * locked all at once, reset with the section.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { randomSeed, type Ratio } from '../core/design.ts';
import { mulberry32 } from '../core/render/random.ts';
import type { QualityLevel, SettingValues, SettingsDefinition } from '../core/settings.ts';
import { canShuffle, shuffleValues } from '../core/shuffle.ts';
import { settingLock, type DesignState, type DesignStore } from '../core/store.ts';
import { notify } from './toast.tsx';

type AnyState = DesignState<SettingValues, unknown>;

/** How a tool's own data (not settings) joins in with shuffle, lock-all and reset. */
export interface DataHooks<Data = unknown> {
  /**
   * Shuffles the data for a scope: "all" or a section id. Locked items stay. Returns the same object
   * when nothing could change.
   */
  shuffle?(data: Data, options: { scope: string; locks: readonly string[]; random: () => number; amount: number; ratio: Ratio }): Data;
  /** Lock keys of the data items in a section, so "lock all" covers them too. */
  lockKeys?(sectionId: string, data: Data): readonly string[];
  /** The data after resetting a section. */
  resetSection?(sectionId: string, data: Data, ratio: Ratio): Data;
}

export interface EditorContextValue {
  readonly store: DesignStore<SettingValues, unknown>;
  readonly settings: SettingsDefinition;
  readonly data: DataHooks;
  /** Quality level in use; controls show where Simple quality limits a setting. */
  readonly quality: QualityLevel;
  /** Shuffle strength from 0 (nudge) to 1 (wild). */
  readonly shuffleAmount: number;
  setShuffleAmount(amount: number): void;
  /** What the main Shuffle button and Space change: "all" or a section id. */
  readonly shuffleScope: string;
  setShuffleScope(scope: string): void;
  /**
   * Shuffles the given settings (default: all, plus a new seed) as one undo step. With a section id, the
   * tool's data in that section is shuffled too (always for "all"). Locked settings and items stay.
   */
  shuffle(ids?: readonly string[], label?: string, sectionId?: string): void;
  /** Shuffles what the scope menu says. Used by the Shuffle button and the Space key. */
  shuffleInScope(): void;
  /** Resets a section's settings and the tool's data in it, as one undo step. */
  resetSection(sectionId: string): void;
  /** Every lock key in a section: its lockable settings and the tool's items. */
  sectionLockKeys(sectionId: string, data: unknown): readonly string[];
}

const EditorContext = createContext<EditorContextValue | null>(null);

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function EditorProvider<V extends SettingValues, Data>(props: {
  readonly store: DesignStore<V, Data>;
  readonly settings: SettingsDefinition<V>;
  readonly data?: DataHooks<Data>;
  readonly quality: QualityLevel;
  readonly children: ReactNode;
}) {
  const { quality, children } = props;
  // Controls are tool-neutral; the tool's own types are erased here and kept in the tool's code.
  const store = props.store as unknown as DesignStore<SettingValues, unknown>;
  const settings = props.settings as unknown as SettingsDefinition;
  const hooks = (props.data ?? {}) as DataHooks;
  const [shuffleAmount, setShuffleAmount] = useState(0.5);
  const [shuffleScope, setShuffleScope] = useState('all');

  const value = useMemo<EditorContextValue>(() => {
    const shuffle = (ids?: readonly string[], label = 'Shuffle', sectionId?: string) => {
      const all = ids === undefined;
      // "Everything" leaves out settings that are shuffled only on their own (Sunset's gradient type).
      const chosen = ids ?? settings.list.filter((s) => !s.shuffleAlone).map((s) => s.id);
      const scope = all ? 'all' : sectionId;
      const { locks, change, design } = store.getState();
      const random = mulberry32(randomSeed());
      const data =
        hooks.shuffle && scope ? hooks.shuffle(design.data, { scope, locks, random, amount: shuffleAmount, ratio: design.ratio }) : design.data;
      if (!all && !canShuffle(settings, chosen, locks) && data === design.data) {
        notify('Everything here is locked, so shuffle has nothing to change.');
        return;
      }
      change(label, (d) => ({
        ...d,
        seed: all ? randomSeed() : d.seed,
        settings: shuffleValues(settings, d.settings, { ids: chosen, locks, random, amount: shuffleAmount }),
        data,
      }));
    };
    const section = settings.sections.find((s) => s.id === shuffleScope);
    return {
      store,
      settings,
      data: hooks,
      quality,
      shuffleAmount,
      setShuffleAmount,
      shuffleScope: section ? shuffleScope : 'all',
      setShuffleScope,
      shuffle,
      shuffleInScope() {
        if (!section) shuffle();
        else shuffle(settings.inSection(section.id).map((s) => s.id), `Shuffle ${section.label}`, section.id);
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
    };
    // `hooks` is the tool's constant object; it is read once per render of the provider.
  }, [store, settings, quality, shuffleAmount, shuffleScope, props.data]);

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
