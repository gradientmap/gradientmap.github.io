/**
 * One setting as one row: label, the control for its kind, and reset and lock buttons. Everything is
 * read from the settings definition; nothing about a particular setting is written here (engine rule 1).
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { hexToOklch, oklchToHex, type Oklch } from '../../core/color.ts';
import type { AnySetting, ChoiceSetting, ColorSetting, NumberSetting, SettingValue, ToggleSetting } from '../../core/settings.ts';
import { isLocked, settingLock } from '../../core/store.ts';
import { useDesign, useEditor } from '../editor.tsx';
import { LockIcon, ResetIcon, UnlockIcon } from '../icons.tsx';
import { choiceAsButtons, formatNumber, parseNumber } from './format.ts';

interface ControlProps<S extends AnySetting> {
  readonly setting: S;
  readonly value: SettingValue;
  /** Visible label; may be shortened inside a card. The full label stays the accessible name. */
  readonly label: string;
  readonly inputId: string;
  readonly labelId: string;
  /** Id of the help text under the row, if any. */
  readonly describedBy?: string;
}

/** Groups everything between press and release into one undo step. */
function useGesture(label: string) {
  const { store } = useEditor();
  return {
    begin() {
      if (!store.getState().gesture) store.getState().beginGesture(label);
    },
    end() {
      store.getState().endGesture();
    },
  };
}

const STEP_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

function NumberControl({ setting, value, label, inputId, describedBy }: ControlProps<NumberSetting>) {
  const { store } = useEditor();
  const gesture = useGesture(setting.label);
  const [draft, setDraft] = useState<string | null>(null);
  const number = value as number;
  const named = label !== setting.label ? setting.label : undefined;

  const set = (next: number) => store.getState().setSetting(setting.id, next);

  const onPointerDown = () => {
    gesture.begin();
    const done = () => {
      gesture.end();
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
    };
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
  };

  const commit = () => {
    if (draft === null) return;
    const parsed = parseNumber(draft);
    if (parsed !== null) set(parsed);
    setDraft(null);
  };

  const onFieldKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') setDraft(null);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      setDraft(null);
      const steps = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
      set(number + steps * setting.step);
    }
  };

  return (
    <>
      <input
        id={inputId}
        className="pd-slider"
        type="range"
        min={setting.min}
        max={setting.max}
        step={setting.step}
        value={number}
        aria-label={named}
        aria-describedby={describedBy}
        aria-valuetext={formatNumber(number, setting)}
        onChange={(e) => set(Number(e.target.value))}
        onPointerDown={onPointerDown}
        onKeyDown={(e) => STEP_KEYS.has(e.key) && gesture.begin()}
        onKeyUp={gesture.end}
        onBlur={gesture.end}
        style={{ '--fill': `${((number - setting.min) / (setting.max - setting.min)) * 100}%` } as CSSProperties}
      />
      <input
        className="pd-value"
        type="text"
        inputMode="decimal"
        aria-label={`${setting.label}, exact value`}
        value={draft ?? formatNumber(number, setting)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onFieldKey}
      />
    </>
  );
}

function ToggleControl({ setting, value, label, inputId, describedBy }: ControlProps<ToggleSetting>) {
  const { store } = useEditor();
  return (
    <input
      id={inputId}
      className="pd-switch"
      type="checkbox"
      role="switch"
      checked={value as boolean}
      aria-label={label !== setting.label ? setting.label : undefined}
      aria-describedby={describedBy}
      onChange={(e) => store.getState().setSetting(setting.id, e.target.checked)}
    />
  );
}

function ChoiceControl({ setting, value, inputId, labelId }: ControlProps<ChoiceSetting>) {
  const { store } = useEditor();
  const set = (next: string) => store.getState().setSetting(setting.id, next);
  if (!choiceAsButtons(setting)) {
    return (
      <select id={inputId} className="pd-select" value={value as string} onChange={(e) => set(e.target.value)}>
        {setting.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="pd-segmented" role="radiogroup" aria-labelledby={labelId} id={inputId}>
      {setting.options.map((o) => (
        <label key={o.value} className="pd-seg">
          <input className="visually-hidden" type="radio" name={inputId} value={o.value} checked={value === o.value} onChange={() => set(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * The system colour picker for one colour setting, as an invisible input laid over a swatch. Everything
 * picked while the picker is open is one undo step. Transparency is kept (the picker only knows solid colours).
 */
export function ColorPickerInput({ setting, id, label }: { setting: ColorSetting; id?: string; label: string }) {
  const { store } = useEditor();
  const gesture = useGesture(setting.label);
  const pickerRef = useRef<HTMLInputElement>(null);
  const value = useDesign((s) => s.design.settings[setting.id]) as Oklch;
  const hex = oklchToHex(value);

  // The picker sends many "input" events while dragging and one "change" when it closes.
  useEffect(() => {
    const picker = pickerRef.current!;
    const end = () => gesture.end();
    picker.addEventListener('change', end);
    return () => picker.removeEventListener('change', end);
  });

  return (
    <input
      ref={pickerRef}
      id={id}
      type="color"
      value={hex.slice(0, 7)}
      aria-label={label}
      onInput={(e) => {
        const picked = hexToOklch(e.currentTarget.value);
        if (!picked) return;
        gesture.begin();
        store.getState().setSetting(setting.id, { ...picked, alpha: value.alpha });
      }}
      onBlur={gesture.end}
    />
  );
}

function ColorControl({ setting, value, inputId }: ControlProps<ColorSetting>) {
  const { store } = useEditor();
  const hex = oklchToHex(value as Oklch);
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const parsed = draft === null ? null : hexToOklch(draft.startsWith('#') ? draft : `#${draft}`);
    if (parsed) store.getState().setSetting(setting.id, parsed);
    setDraft(null);
  };

  return (
    <span className="pd-color">
      <span className="pd-swatch" style={{ background: hex }}>
        <ColorPickerInput setting={setting} id={inputId} label={`${setting.label}, choose colour`} />
      </span>
      <input
        className="pd-value pd-hex"
        type="text"
        spellCheck={false}
        autoComplete="off"
        aria-label={`${setting.label}, hex code`}
        value={draft ?? hex.toUpperCase()}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setDraft(null);
        }}
      />
    </span>
  );
}

/** Reset and lock buttons for one setting. On computers they appear when the row is pointed at or focused. */
export function RowActions({ setting, changed, locked }: { setting: AnySetting; changed: boolean; locked: boolean }) {
  const { store } = useEditor();
  return (
    <span className="pd-row-actions">
      <button
        type="button"
        className="pd-mini"
        aria-label={`Reset ${setting.label}`}
        title="Back to default"
        hidden={!changed}
        onClick={() => store.getState().resetSetting(setting.id)}
      >
        <ResetIcon size={13} />
      </button>
      {setting.lockable && (
        <button
          type="button"
          className="pd-mini pd-lock"
          aria-label={`Lock ${setting.label}`}
          aria-pressed={locked}
          title={locked ? 'Locked: shuffle leaves it alone' : 'Lock so shuffle leaves it alone'}
          onClick={() => store.getState().toggleLock(settingLock(setting.id))}
        >
          {locked ? <LockIcon size={13} /> : <UnlockIcon size={13} />}
        </button>
      )}
    </span>
  );
}

function qualityNote(setting: AnySetting, value: SettingValue, quality: string): string | null {
  if (quality !== 'simple') return null;
  if (setting.kind === 'toggle' && setting.simpleOff && value === true) return 'Off in Simple quality';
  if (setting.kind === 'number' && setting.simpleMax !== undefined && (value as number) > setting.simpleMax) {
    return `Limited to ${formatNumber(setting.simpleMax, setting)} in Simple quality`;
  }
  return null;
}

export function SettingRow({ setting, label = setting.label, variant }: { setting: AnySetting; label?: string; variant?: 'card-head' }) {
  const { quality } = useEditor();
  const value = useDesign((s) => s.design.settings[setting.id]);
  const locked = useDesign((s) => isLocked(s, settingLock(setting.id)));
  const { settings } = useEditor();
  const changed = !settings.isDefault(setting.id, value);
  const inputId = useId();
  const labelId = `${inputId}-label`;
  const helpId = `${inputId}-help`;
  const note = qualityNote(setting, value, quality);
  const describedBy = setting.help || note ? helpId : undefined;
  const props = { value, label, inputId, labelId, describedBy };

  const classes = ['pd-row', `pd-row--${setting.kind}`, variant === 'card-head' && 'pd-card-head', locked && 'is-locked', changed && 'is-changed']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <label className="pd-row-label" id={labelId} htmlFor={inputId}>
        {label}
      </label>
      <span className="pd-row-control">
        {setting.kind === 'number' && <NumberControl setting={setting} {...props} />}
        {setting.kind === 'toggle' && <ToggleControl setting={setting} {...props} />}
        {setting.kind === 'choice' && <ChoiceControl setting={setting} {...props} />}
        {setting.kind === 'color' && <ColorControl setting={setting} {...props} />}
      </span>
      <RowActions setting={setting} changed={changed} locked={locked} />
      {describedBy && (
        <p className="pd-row-help" id={helpId}>
          {note ?? setting.help}
        </p>
      )}
    </div>
  );
}
