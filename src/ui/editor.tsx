/**
 * The editor context: one tool's store and settings definition, shared by every control in the
 * interface kit. Controls read the definition (engine rule 1) and change the design only through the
 * store (engine rule 3), so undo, reset, locks and shuffle work the same in every tool.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { randomSeed } from '../core/design.ts';
import { mulberry32 } from '../core/render/random.ts';
import type { QualityLevel, SettingValues, SettingsDefinition } from '../core/settings.ts';
import { canShuffle, shuffleValues } from '../core/shuffle.ts';
import type { DesignState, DesignStore } from '../core/store.ts';
import { notify } from './toast.tsx';

type AnyState = DesignState<SettingValues, unknown>;

export interface EditorContextValue {
  readonly store: DesignStore<SettingValues, unknown>;
  readonly settings: SettingsDefinition;
  /** Quality level in use; controls show where Simple quality limits a setting. */
  readonly quality: QualityLevel;
  /** Shuffle strength from 0 (nudge) to 1 (wild). */
  readonly shuffleAmount: number;
  setShuffleAmount(amount: number): void;
  /** What the main Shuffle button and Space change: "all" or a section id. */
  readonly shuffleScope: string;
  setShuffleScope(scope: string): void;
  /** Shuffles the given settings (default: all, plus a new seed) as one undo step. Locked settings stay. */
  shuffle(ids?: readonly string[], label?: string): void;
  /** Shuffles what the scope menu says. Used by the Shuffle button and the Space key. */
  shuffleInScope(): void;
}

const EditorContext = createContext<EditorContextValue | null>(null);

export function EditorProvider<V extends SettingValues, Data>(props: {
  readonly store: DesignStore<V, Data>;
  readonly settings: SettingsDefinition<V>;
  readonly quality: QualityLevel;
  readonly children: ReactNode;
}) {
  const { quality, children } = props;
  // Controls are tool-neutral; the tool's own types are erased here and kept in the tool's code.
  const store = props.store as unknown as DesignStore<SettingValues, unknown>;
  const settings = props.settings as unknown as SettingsDefinition;
  const [shuffleAmount, setShuffleAmount] = useState(0.5);
  const [shuffleScope, setShuffleScope] = useState('all');

  const value = useMemo<EditorContextValue>(() => {
    const shuffle = (ids?: readonly string[], label = 'Shuffle') => {
      const all = ids === undefined;
      const chosen = ids ?? settings.list.map((s) => s.id);
      const { locks, change } = store.getState();
      if (!all && !canShuffle(settings, chosen, locks)) {
        notify('Everything here is locked, so shuffle has nothing to change.');
        return;
      }
      change(label, (design) => ({
        ...design,
        seed: all ? randomSeed() : design.seed,
        settings: shuffleValues(settings, design.settings, {
          ids: chosen,
          locks,
          random: mulberry32(randomSeed()),
          amount: shuffleAmount,
        }),
      }));
    };
    const section = settings.sections.find((s) => s.id === shuffleScope);
    return {
      store,
      settings,
      quality,
      shuffleAmount,
      setShuffleAmount,
      shuffleScope: section ? shuffleScope : 'all',
      setShuffleScope,
      shuffle,
      shuffleInScope() {
        if (!section) shuffle();
        else shuffle(settings.inSection(section.id).map((s) => s.id), `Shuffle ${section.label}`);
      },
    };
  }, [store, settings, quality, shuffleAmount, shuffleScope]);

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
