/** Small React hooks shared by the interface kit. */
import { useEffect, useSyncExternalStore } from 'react';
import { canRedo, canUndo } from '../core/store.ts';
import { useEditor } from './editor.tsx';
import { notify } from './toast.tsx';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Widths below this use the phone layout. Matches the breakpoint in kit.css. */
export const PHONE_QUERY = '(max-width: 759px)';

function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'color', 'button'].includes(target.type);
}

/** Undo and redo with their labels, for buttons and for the "Undone: …" message. */
export function useUndoRedo() {
  const { store } = useEditor();
  return {
    undo() {
      const state = store.getState();
      const entry = state.past.at(-1);
      if (!canUndo(state) || !entry) return notify('Nothing to undo.');
      state.undo();
      notify(`Undone: ${entry.label}`);
    },
    redo() {
      const state = store.getState();
      const entry = state.future[0];
      if (!canRedo(state) || !entry) return notify('Nothing to redo.');
      state.redo();
      notify(`Redone: ${entry.label}`);
    },
  };
}

/**
 * Keyboard shortcuts for the whole editor: Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo (Cmd on Mac), and
 * Space to shuffle (what the scope menu says). Text fields keep their own undo and their own Space.
 */
export function useEditorShortcuts() {
  const { shuffleInScope, variationsOpen } = useEditor();
  const { undo, redo } = useUndoRedo();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog (9 variations) has its own keys; the editor behind it waits.
      if (e.defaultPrevented || typingTarget(e.target) || variationsOpen) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && !e.altKey && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && !e.altKey && key === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === ' ' && !mod && !e.altKey) {
        // Space keeps its normal job on buttons, switches and other controls.
        const t = e.target as HTMLElement | null;
        if (t && t !== document.body && t.closest('button, input, select, a, [role="tab"], [tabindex]:not([tabindex="-1"])')) return;
        e.preventDefault();
        shuffleInScope();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
