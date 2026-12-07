/**
 * Shuffle controls. Desktop: three icon buttons in the centre of the top bar (Shuffle, 9 variations,
 * Shuffle options) with descriptions on hover; the options open a floating Shuffle window with the scope,
 * the intensity (Nudge to Wild) and the colour modes. Phone: the action row under the canvas.
 */
import { useId, useRef, useState, type CSSProperties } from 'react';
import { intensityName, type ColourMode } from '../../core/shuffle.ts';
import type { Harmony, Saturation, Temperature, Tone } from '../../core/palette.ts';
import { Segmented } from '../controls/Segmented.tsx';
import { useEditor } from '../editor.tsx';
import { FloatingPanel } from '../FloatingPanel.tsx';
import { GridIcon, ShuffleIcon, SlidersIcon } from '../icons.tsx';
import { TipButton } from '../Tooltip.tsx';
import { UndoRedoButtons } from './UndoRedo.tsx';

const COLOUR_MODES: readonly { value: ColourMode; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'reorder', label: 'Reorder' },
  { value: 'shift', label: 'Shift hues' },
];

const HARMONIES: readonly { value: Harmony | 'any'; label: string }[] = [
  { value: 'any', label: 'Any harmony' },
  { value: 'similar', label: 'Similar' },
  { value: 'opposite', label: 'Opposite' },
  { value: 'triadic', label: 'Triadic' },
  { value: 'random', label: 'Random hues' },
];

const MODE_HELP: Record<ColourMode, string> = {
  new: 'New colours in a harmony, built around the first locked colour.',
  reorder: 'The same colours in a new order. A nudge swaps two.',
  shift: 'Every colour turns round the colour wheel by the same amount.',
};

/** The intensity slider, Nudge to Wild. Shared by the Shuffle window and the variations dialog. */
export function IntensitySlider({ id }: { id?: string }) {
  const { shuffleAmount, setShuffleAmount } = useEditor();
  const fallback = useId();
  const inputId = id ?? fallback;
  return (
    <div className="pd-inline-field pd-strength">
      <span aria-hidden="true">Nudge</span>
      <input
        id={inputId}
        className="pd-slider"
        type="range"
        min={0.05}
        max={1}
        step={0.05}
        value={shuffleAmount}
        aria-label={id ? undefined : 'Shuffle intensity'}
        aria-valuetext={intensityName(shuffleAmount)}
        onChange={(e) => setShuffleAmount(Number(e.target.value))}
        style={{ '--fill': `${((shuffleAmount - 0.05) / 0.95) * 100}%` } as CSSProperties}
      />
      <span aria-hidden="true">Wild</span>
    </div>
  );
}

/** What shuffle changes, as a dropdown (variations dialog). */
export function ScopeSelect() {
  const { scopes, shuffleScope, setShuffleScope } = useEditor();
  return (
    <label className="pd-inline-field pd-quiet">
      Shuffle
      <select className="pd-select" value={shuffleScope} onChange={(e) => setShuffleScope(e.target.value)}>
        {scopes.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** How the palette changes when colours are shuffled. */
function ColourModeOptions() {
  const { colourShuffle: mode, setColourShuffle } = useEditor();
  const harmonyId = useId();
  return (
    <fieldset className="pd-fieldset pd-float-stack">
      <legend className="pd-popover-title">Colours</legend>
      <Segmented label="Colour mode" value={mode.mode} options={COLOUR_MODES} onChange={(m) => setColourShuffle({ ...mode, mode: m })} />
      <p className="pd-small pd-quiet">{MODE_HELP[mode.mode]}</p>
      {mode.mode === 'new' && (
        <>
          <label className="pd-field-row" htmlFor={harmonyId}>
            <span className="pd-small pd-quiet">Harmony</span>
            <select
              id={harmonyId}
              className="pd-select pd-select--boxed"
              value={mode.harmony}
              onChange={(e) => setColourShuffle({ ...mode, harmony: e.target.value as Harmony | 'any' })}
            >
              {HARMONIES.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
          <Segmented<Temperature>
            row
            label="Warm or cool"
            value={mode.mood.temperature}
            options={[
              { value: 'warm', label: 'Warm' },
              { value: 'any', label: 'Any' },
              { value: 'cool', label: 'Cool' },
            ]}
            onChange={(temperature) => setColourShuffle({ ...mode, mood: { ...mode.mood, temperature } })}
          />
          <Segmented<Tone>
            row
            label="Dark or light"
            value={mode.mood.tone}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'any', label: 'Any' },
              { value: 'light', label: 'Light' },
            ]}
            onChange={(tone) => setColourShuffle({ ...mode, mood: { ...mode.mood, tone } })}
          />
          <Segmented<Saturation>
            row
            label="Muted or vivid"
            value={mode.mood.saturation}
            options={[
              { value: 'muted', label: 'Muted' },
              { value: 'any', label: 'Any' },
              { value: 'vivid', label: 'Vivid' },
            ]}
            onChange={(saturation) => setColourShuffle({ ...mode, mood: { ...mode.mood, saturation } })}
          />
        </>
      )}
    </fieldset>
  );
}

/** Scope, strength and colour modes: what shuffle changes and how far. Lives in the floating Shuffle window. */
function ShuffleOptions() {
  const { scopes, shuffleScope, setShuffleScope, shuffleInScope, data } = useEditor();
  return (
    <div className="pd-float-stack">
      <fieldset className="pd-fieldset">
        <legend className="pd-popover-title">What to shuffle</legend>
        <div className="pd-radio-list pd-radio-list--two">
          {scopes.map((s) => (
            <label key={s.id} className="pd-radio">
              <input type="radio" name="pd-shuffle-scope" checked={shuffleScope === s.id} onChange={() => setShuffleScope(s.id)} />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="pd-popover-title" htmlFor="pd-shuffle-strength">
          How far
        </label>
        <IntensitySlider id="pd-shuffle-strength" />
      </div>
      {data.colourModes && <ColourModeOptions />}
      <p className="pd-small pd-quiet">
        Locked settings, colours and points never change. Results that look like recent ones are skipped. Press{' '}
        <kbd className="pd-kbd">Space</kbd> on the canvas to shuffle.
      </p>
      <button type="button" className="pd-btn pd-btn--accent" onClick={shuffleInScope}>
        <ShuffleIcon />
        Shuffle now
      </button>
    </div>
  );
}

export function ShuffleTools() {
  const { shuffleInScope, scopeFor, shuffleScope, setVariationsOpen } = useEditor();
  const scope = scopeFor(shuffleScope);
  const name = scope.sections ? scope.label.toLowerCase() : '';
  const [open, setOpen] = useState(false);
  const optionsRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="pd-shuffle-tools" role="group" aria-label="Shuffle">
      <TipButton
        className="pd-icon-btn pd-icon-btn--strong"
        label={name ? `Shuffle ${name}` : 'Shuffle'}
        hint={`New values for ${name ? `the ${name}` : 'everything'} that isn’t locked.`}
        shortcut="Space"
        onClick={shuffleInScope}
      >
        <ShuffleIcon />
      </TipButton>
      <TipButton className="pd-icon-btn" label="9 variations" hint="Nine takes on this design to pick from." onClick={() => setVariationsOpen(true)}>
        <GridIcon />
      </TipButton>
      <TipButton
        buttonRef={optionsRef}
        className="pd-icon-btn"
        label="Shuffle options"
        hint="Choose what shuffles, how far, and how colours change."
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <SlidersIcon />
      </TipButton>
      <FloatingPanel
        id="shuffle"
        title="Shuffle"
        width={304}
        open={open}
        onClose={() => setOpen(false)}
        initial={() => {
          const r = optionsRef.current?.getBoundingClientRect();
          return { x: (r?.left ?? 200) - 120, y: (r?.bottom ?? 56) + 10 };
        }}
      >
        <ShuffleOptions />
      </FloatingPanel>
    </div>
  );
}

export function PhoneActions() {
  const { shuffleInScope, setVariationsOpen } = useEditor();
  return (
    <div className="pd-phone-actions">
      <button type="button" className="pd-btn pd-btn--strong pd-btn--wide" onClick={shuffleInScope}>
        <ShuffleIcon size={18} />
        Shuffle
      </button>
      <button type="button" className="pd-icon-btn" aria-label="9 variations" onClick={() => setVariationsOpen(true)}>
        <GridIcon size={17} />
      </button>
      <UndoRedoButtons size={17} />
    </div>
  );
}
