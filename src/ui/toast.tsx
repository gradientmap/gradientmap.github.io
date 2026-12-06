/** Short messages at the bottom of the screen ("Undone: Grain amount"). Read out by screen readers. */
import { useEffect } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

interface ToastState {
  readonly message: string;
  readonly id: number;
}

const toasts = createStore<ToastState>()(() => ({ message: '', id: 0 }));

export const TOAST_MS = 3200;

export function notify(message: string) {
  toasts.setState((s) => ({ message, id: s.id + 1 }));
}

/** Placeholder message for parts of the interface that later build steps fill in. */
export function comingLater(feature: string, step: string) {
  notify(`${feature} arrive${feature.endsWith('s') ? '' : 's'} in step ${step}.`);
}

export function Toaster() {
  const { message, id } = useStore(toasts);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => toasts.setState({ message: '' }), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message, id]);
  return (
    <div className="pd-toaster" role="status" aria-live="polite">
      {message && (
        <div className="pd-toast" key={id}>
          {message}
        </div>
      )}
    </div>
  );
}
