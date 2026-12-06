/**
 * Icon buttons with a description that appears on hover or keyboard focus (after a short delay).
 * The button's name is `label`; the description is linked with aria-describedby so screen readers hear it
 * too. Escape hides it until the pointer or focus leaves (WCAG 1.4.13).
 */
import { useId, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react';

export interface TipButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> {
  /** Accessible name and the tooltip's first line, for example "Shuffle". */
  label: string;
  /** Longer explanation under the name, for example "New values for everything that isn't locked". */
  hint?: string;
  /** Keyboard shortcut shown in the tooltip, for example "Space". */
  shortcut?: string;
  /** Where the tooltip opens. */
  side?: 'below' | 'above';
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function TipButton({ label, hint, shortcut, side = 'below', buttonRef, children, className, onKeyDown, ...rest }: TipButtonProps) {
  const tipId = useId();
  const [dismissed, setDismissed] = useState(false);
  return (
    <span
      className={`pd-tip-wrap${dismissed ? ' is-dismissed' : ''}`}
      onPointerLeave={() => setDismissed(false)}
      onBlur={() => setDismissed(false)}
    >
      <button
        ref={buttonRef}
        type="button"
        className={className}
        aria-label={label}
        aria-describedby={hint || shortcut ? tipId : undefined}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setDismissed(true);
          onKeyDown?.(e);
        }}
        {...rest}
      >
        {children}
      </button>
      <span className={`pd-tip pd-tip--${side}`} role="tooltip" id={tipId}>
        <span className="pd-tip-title" aria-hidden="true">
          {label}
          {shortcut && <kbd className="pd-kbd">{shortcut}</kbd>}
        </span>
        {hint && <span className="pd-tip-hint">{hint}</span>}
        {shortcut && <span className="visually-hidden">Shortcut: {shortcut}.</span>}
      </span>
    </span>
  );
}
