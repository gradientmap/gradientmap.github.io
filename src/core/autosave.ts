/**
 * Autosave: keeps the current design (and its locks) on this device without any interface.
 * On opening a tool, `restoreAutosave` brings it back, upgraded to the current format.
 */
import { DesignFormatError, type Design, type DesignFormat } from './design.ts';
import type { SettingValues } from './settings.ts';
import type { KeyValueStorage } from './storage.ts';
import type { DesignStore } from './store.ts';

export const AUTOSAVE_DELAY_MS = 400;

export const autosaveKey = (tool: string) => `${tool}:autosave`;

interface AutosaveRecord {
  readonly design: unknown;
  readonly locks: readonly string[];
}

export type RestoreResult<V extends SettingValues, Data> =
  | { readonly kind: 'restored'; readonly design: Design<V, Data>; readonly locks: readonly string[] }
  | { readonly kind: 'empty' }
  | { readonly kind: 'failed'; readonly error: DesignFormatError };

export async function restoreAutosave<V extends SettingValues, Data>(
  storage: KeyValueStorage,
  format: DesignFormat<V, Data>,
): Promise<RestoreResult<V, Data>> {
  const record = await storage.get(autosaveKey(format.tool));
  if (record === undefined) return { kind: 'empty' };
  const { design, locks } = (typeof record === 'object' && record !== null ? record : {}) as Partial<AutosaveRecord>;
  try {
    return {
      kind: 'restored',
      design: format.parse(design),
      locks: Array.isArray(locks) ? locks.filter((k): k is string => typeof k === 'string') : [],
    };
  } catch (error) {
    if (error instanceof DesignFormatError) return { kind: 'failed', error };
    throw error;
  }
}

export interface Autosave {
  /** Writes any pending change now. */
  flush(): Promise<void>;
  /** Writes any pending change and stops watching the store. */
  stop(): Promise<void>;
}

/**
 * Watches the store and saves shortly after each change. Pending changes are also written when the
 * page is hidden or closed. Saving errors (for example storage full) go to `onError` and never stop editing.
 */
export function startAutosave<V extends SettingValues, Data>(
  store: DesignStore<V, Data>,
  storage: KeyValueStorage,
  options: { readonly tool: string; readonly delay?: number; readonly onError?: (error: unknown) => void },
): Autosave {
  const key = autosaveKey(options.tool);
  const delay = options.delay ?? AUTOSAVE_DELAY_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;

  const write = async () => {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    pending = false;
    const { design, locks } = store.getState();
    const record: AutosaveRecord = { design, locks };
    try {
      await storage.set(key, record);
    } catch (error) {
      options.onError?.(error);
    }
  };

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.design === previous.design && state.locks === previous.locks) return;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => void write(), delay);
  });

  const onPageHide = () => void write();
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') void write();
  };
  const hasWindow = typeof window !== 'undefined';
  if (hasWindow) {
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
  }

  return {
    flush: write,
    async stop() {
      unsubscribe();
      if (hasWindow) {
        window.removeEventListener('pagehide', onPageHide);
        document.removeEventListener('visibilitychange', onVisibility);
      }
      await write();
    },
  };
}
