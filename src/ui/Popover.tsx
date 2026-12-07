/** A button that opens a small panel under it. Closes with Escape, a click outside, or from inside. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Popover({
  button,
  buttonClassName,
  buttonLabel,
  title,
  align = 'end',
  above = false,
  panelClassName,
  children,
}: {
  /** Visible button content. */
  button: ReactNode;
  buttonClassName: string;
  /** Accessible name when the visible content is not enough, for example "Quality: Full. Change". */
  buttonLabel?: string;
  /** Name of the panel for screen readers. */
  title: string;
  align?: 'start' | 'end';
  /** Opens upwards, for buttons near the bottom of the screen. */
  above?: boolean;
  /** Extra class for the panel, for example "pd-menu" for a short list of actions. */
  panelClassName?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    // Move focus into the panel so keyboard users land on its first control.
    panelRef.current?.querySelector<HTMLElement>('input, button, select, [tabindex]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div className="pd-popover-root" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-label={buttonLabel}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {button}
      </button>
      <div
        ref={panelRef}
        id={panelId}
        className={`pd-popover pd-popover--${align}${above ? ' pd-popover--above' : ''}${panelClassName ? ` ${panelClassName}` : ''}`}
        role="dialog"
        aria-label={title}
        hidden={!open}
      >
        {open && children(close)}
      </div>
    </div>
  );
}
