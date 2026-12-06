/**
 * Sunset's colours: the dock (one swatch per palette colour, the selected colour's hex and picker, add,
 * remove, lock) and its tools: "New palette" (the palette generator), "From image", the eyedropper and
 * saved palettes. Every change goes through the store as one undo step.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { oklchToHex, type Oklch } from '../../core/color.ts';
import type { SavedPalette } from '../../core/library.ts';
import { ANY_MOOD, generatePalette, paletteFromPixels, reorderPalette, shiftHues, type Harmony, type Mood } from '../../core/palette.ts';
import { mulberry32 } from '../../core/render/random.ts';
import { randomSeed } from '../../core/design.ts';
import { ColorField } from '../../ui/controls/ColorField.tsx';
import { SectionTools } from '../../ui/controls/SectionPanel.tsx';
import { ValueSlider } from '../../ui/controls/ValueSlider.tsx';
import { FloatingPanel } from '../../ui/FloatingPanel.tsx';
import { EyedropperIcon, LockIcon, UnlockIcon } from '../../ui/icons.tsx';
import { eyedropperSupported, pickFromScreen, readImagePixels } from '../../ui/pick-colour.ts';
import { Popover } from '../../ui/Popover.tsx';
import { notify } from '../../ui/toast.tsx';
import { useSelected, useSunset, useSunsetActions, useSunsetState } from './context.tsx';
import { colourLock, MAX_COLOURS, MAX_POINTS } from './design.ts';
import { canRemoveColour } from './edit.ts';

/** Black or white, whichever reads better on the colour (for the number on a swatch). */
export function readableInk(hex: string): string {
  const lin = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const y = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return (y + 0.05) / 0.05 > 1.05 / (y + 0.05) ? '#18181B' : '#FFFFFF';
}

const TrashIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </svg>
);

function Segmented<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly { value: V; label: string }[]; onChange: (v: V) => void }) {
  const name = useId();
  const labelId = `${name}-label`;
  return (
    <div className="sunset-field">
      <span className="pd-small pd-quiet" id={labelId}>
        {label}
      </span>
      <div className="pd-segmented" role="radiogroup" aria-labelledby={labelId}>
        {options.map((o) => (
          <label key={o.value} className="pd-seg">
            <input className="visually-hidden" type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** One colour in the dock. Shows a lock badge while locked. */
function DockSwatch({ index, color, locked, selected, onSelect }: { index: number; color: Oklch; locked: boolean; selected: boolean; onSelect: () => void }) {
  const hex = oklchToHex(color).toUpperCase();
  return (
    <button type="button" className="sunset-swatch" aria-pressed={selected} aria-label={`Colour ${index + 1}, ${hex}${locked ? ', locked' : ''}`} onClick={onSelect}>
      <span className="sunset-swatch-color" style={{ background: hex, color: readableInk(hex) }}>
        {index + 1}
        {locked && (
          <span className="sunset-swatch-lock">
            <LockIcon size={10} />
          </span>
        )}
      </span>
      <span className="sunset-swatch-hex">{hex}</span>
    </button>
  );
}

/** Lock and remove buttons for a palette colour. */
export function ColourActions({ colourId, index, removable: allowRemove = true }: { colourId: string; index: number; removable?: boolean }) {
  const actions = useSunsetActions();
  const locked = useSunsetState((s) => s.locks.includes(colourLock(colourId)));
  const removable = useSunsetState((s) => canRemoveColour(s.design.data, colourId));
  return (
    <span className="sunset-colour-actions">
      <button
        type="button"
        className="pd-mini pd-mini--filled pd-lock"
        aria-label={`Lock colour ${index + 1}`}
        aria-pressed={locked}
        title={locked ? 'Locked: shuffle and New palette leave it alone' : 'Lock so shuffle and New palette leave it alone'}
        onClick={() => actions.toggleLock(colourLock(colourId))}
      >
        {locked ? <LockIcon size={13} /> : <UnlockIcon size={13} />}
      </button>
      {allowRemove && (
        <button
          type="button"
          className="pd-mini pd-mini--filled"
          aria-label={`Remove colour ${index + 1}`}
          title={removable ? 'Remove this colour with its points and stops' : 'A design keeps at least one colour'}
          disabled={!removable}
          onClick={() => actions.removeColour(colourId)}
        >
          <TrashIcon />
        </button>
      )}
    </span>
  );
}

/**
 * The palette tools both docks share: section shuffle, lock and reset, New palette, From image, the
 * eyedropper (for the colour shown in the dock) and saved palettes.
 */
export function PaletteTools() {
  const actions = useSunsetActions();
  const { colour, colourIndex } = useSelected();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const paletteButton = useRef<HTMLButtonElement>(null);
  const imageButton = useRef<HTMLButtonElement>(null);

  const pick = async () => {
    const picked = await pickFromScreen();
    if (picked) actions.setColour(colour.id, picked, `Colour ${colourIndex + 1}`);
  };

  const nearButton = (button: { current: HTMLButtonElement | null }) => () => {
    const r = button.current?.getBoundingClientRect();
    return { x: (r?.left ?? 200) - 40, y: (r?.top ?? 400) - 430 };
  };

  return (
    <>
      <SectionTools sectionId="colours" label="Colours" />
      <button ref={paletteButton} type="button" className="pd-btn" aria-expanded={paletteOpen} onClick={() => setPaletteOpen(!paletteOpen)}>
        New palette
      </button>
      <button ref={imageButton} type="button" className="pd-btn" aria-expanded={imageOpen} onClick={() => setImageOpen(!imageOpen)}>
        From image
      </button>
      {eyedropperSupported() && (
        <button type="button" className="pd-icon-btn" aria-label={`Pick colour ${colourIndex + 1} from the screen`} title="Pick a colour from anywhere on the screen" onClick={() => void pick()}>
          <EyedropperIcon />
        </button>
      )}
      <SavedPalettes />
      <FloatingPanel id="palette" title="New palette" width={320} open={paletteOpen} onClose={() => setPaletteOpen(false)} initial={nearButton(paletteButton)}>
        <PaletteGenerator />
      </FloatingPanel>
      <FloatingPanel id="image" title="Colours from an image" open={imageOpen} onClose={() => setImageOpen(false)} initial={nearButton(imageButton)}>
        <ImageColours />
      </FloatingPanel>
    </>
  );
}

/** The Freeform colour dock: one swatch per palette colour, the selected colour, and the palette tools. */
export function ColoursDock({ compact = false }: { compact?: boolean }) {
  const actions = useSunsetActions();
  const { colour, colourIndex, data } = useSelected();
  const locks = useSunsetState((s) => s.locks);
  const full = data.palette.length >= MAX_COLOURS || data.points.length >= MAX_POINTS;
  const titleId = useId();

  return (
    <section className={`sunset-dock${compact ? ' sunset-dock--compact' : ''}`} aria-labelledby={titleId}>
      <div className="sunset-dock-title">
        <h2 id={titleId} className={compact ? 'visually-hidden' : 'pd-section-title'}>
          Colours
        </h2>
        {!compact && <span className="pd-small pd-quiet">Each point on the canvas uses one of these</span>}
      </div>
      <div className="sunset-swatches" role="group" aria-label="Colours in this design">
        {data.palette.map((c, i) => (
          <DockSwatch
            key={c.id}
            index={i}
            color={c.color}
            locked={locks.includes(colourLock(c.id))}
            selected={c.id === colour.id}
            onSelect={() => actions.selectColour(c.id)}
          />
        ))}
        <button
          type="button"
          className="sunset-add"
          aria-label="Add colour"
          title={full ? 'A design holds up to 8 colours and 8 points' : 'Add a colour with its own point'}
          disabled={full}
          onClick={actions.addColour}
        >
          +
        </button>
      </div>
      <div className="sunset-selected">
        <span className="pd-small pd-strong">Colour {colourIndex + 1}</span>
        <ColorField label={`Colour ${colourIndex + 1}`} value={colour.color} onChange={(c) => actions.setColour(colour.id, c, `Colour ${colourIndex + 1}`)} />
        <ColourActions colourId={colour.id} index={colourIndex} />
      </div>
      <div className="sunset-dock-tools">
        <PaletteTools />
      </div>
    </section>
  );
}

// ---------- New palette ----------

const HARMONY_OPTIONS = [
  { value: 'similar', label: 'Similar' },
  { value: 'opposite', label: 'Opposite' },
  { value: 'triadic', label: 'Triadic' },
  { value: 'random', label: 'Random' },
] as const;

// The generator's choices are kept while the page is open, like the floating window's position.
let lastChoice: { harmony: Harmony; mood: Mood } = { harmony: 'similar', mood: ANY_MOOD };

function PaletteGenerator() {
  const { store } = useSunset();
  const actions = useSunsetActions();
  const [choice, setChoice] = useState(lastChoice);
  const [shift, setShift] = useState(0);
  const base = useRef<readonly Oklch[] | null>(null);
  const palette = useSunsetState((s) => s.design.data.palette);
  const locks = useSunsetState((s) => s.locks);
  const locked = palette.map((c) => locks.includes(colourLock(c.id)));
  const anchor = locked.indexOf(true);

  const update = (next: typeof choice) => {
    lastChoice = next;
    setChoice(next);
  };
  const lockedNow = () => {
    const { design, locks: current } = store.getState();
    return { colors: design.data.palette.map((c) => c.color), locked: design.data.palette.map((c) => current.includes(colourLock(c.id))) };
  };
  const generate = () => {
    const { colors, locked: l } = lockedNow();
    if (l.every(Boolean)) return notify('Every colour is locked, so there is nothing to change.');
    actions.setPalette(generatePalette({ colors, locked: l, harmony: choice.harmony, mood: choice.mood, random: mulberry32(randomSeed()) }), 'New palette');
  };
  const reorder = () => {
    const { colors, locked: l } = lockedNow();
    if (l.filter((v) => !v).length < 2) return notify('Unlock at least two colours to change their order.');
    actions.setPalette(reorderPalette(colors, l, mulberry32(randomSeed())), 'Reorder colours');
  };

  return (
    <div className="pd-float-stack">
      <Segmented label="Harmony" value={choice.harmony} options={HARMONY_OPTIONS} onChange={(harmony) => update({ ...choice, harmony })} />
      <Segmented
        label="Warm or cool"
        value={choice.mood.temperature}
        options={[{ value: 'warm', label: 'Warm' }, { value: 'any', label: 'Any' }, { value: 'cool', label: 'Cool' }]}
        onChange={(temperature) => update({ ...choice, mood: { ...choice.mood, temperature } })}
      />
      <Segmented
        label="Dark or light"
        value={choice.mood.tone}
        options={[{ value: 'dark', label: 'Dark' }, { value: 'any', label: 'Any' }, { value: 'light', label: 'Light' }]}
        onChange={(tone) => update({ ...choice, mood: { ...choice.mood, tone } })}
      />
      <Segmented
        label="Muted or vivid"
        value={choice.mood.saturation}
        options={[{ value: 'muted', label: 'Muted' }, { value: 'any', label: 'Any' }, { value: 'vivid', label: 'Vivid' }]}
        onChange={(saturation) => update({ ...choice, mood: { ...choice.mood, saturation } })}
      />
      <p className="pd-small pd-quiet">
        {anchor >= 0
          ? `Built around colour ${anchor + 1}, which is locked. Locked colours never change.`
          : 'Lock a colour to build the palette around it. Locked colours never change.'}
      </p>
      <button type="button" className="pd-btn pd-btn--accent" onClick={generate}>
        New palette
      </button>
      <hr className="sunset-rule" />
      <span className="pd-popover-title">Change this palette</span>
      <button type="button" className="pd-btn" onClick={reorder}>
        Reorder colours
      </button>
      <ValueSlider
        label="Shift hues"
        value={shift}
        min={-180}
        max={180}
        step={5}
        format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
        onGestureStart={() => (base.current = lockedNow().colors)}
        onChange={(v) => {
          setShift(v);
          if (!base.current) base.current = lockedNow().colors;
          actions.setPalette(shiftHues(base.current, lockedNow().locked, v), 'Shift hues');
        }}
        onGestureEnd={() => {
          base.current = null;
          setShift(0);
        }}
      />
    </div>
  );
}

// ---------- From image ----------

function ImageColours() {
  const actions = useSunsetActions();
  const paletteSize = useSunsetState((s) => s.design.data.palette.length);
  const [pixels, setPixels] = useState<Uint8ClampedArray | null>(null);
  const [count, setCount] = useState(Math.max(3, paletteSize));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  // Fixed random numbers: the same picture always gives the same colours.
  const colours = pixels ? paletteFromPixels(pixels, count, mulberry32(1)) : [];

  // The picture's pixels live only in this window's memory and are dropped when it closes.
  useEffect(() => () => setPixels(null), []);

  const open = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      setPixels(await readImagePixels(file));
    } catch (e) {
      setPixels(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pd-float-stack">
      <p className="pd-small pd-quiet">The picture stays on this device and is never saved. Only the colours taken from it are kept.</p>
      <label className="pd-btn sunset-file" htmlFor={inputId}>
        {pixels ? 'Choose another picture' : 'Choose a picture'}
      </label>
      <input
        id={inputId}
        className="visually-hidden"
        type="file"
        accept="image/*"
        onChange={(e) => {
          void open(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      {busy && <p className="pd-small">Reading the picture…</p>}
      {error && (
        <p className="pd-small" role="alert">
          {error}
        </p>
      )}
      {pixels && (
        <>
          <ValueSlider label="Colours" value={count} min={2} max={MAX_COLOURS} step={1} format={(v) => String(Math.round(v))} onChange={(v) => setCount(Math.round(v))} />
          <div className="sunset-strip" role="img" aria-label={`Colours found: ${colours.map((c) => oklchToHex(c).toUpperCase()).join(', ')}`}>
            {colours.map((c, i) => (
              <span key={i} style={{ background: oklchToHex(c) }} />
            ))}
          </div>
          <button type="button" className="pd-btn pd-btn--accent" onClick={() => actions.applyColours(colours, 'Colours from image')}>
            Use these colours
          </button>
          <p className="pd-small pd-quiet">Locked colours stay as they are.</p>
        </>
      )}
    </div>
  );
}

// ---------- Saved palettes ----------

function Strip({ colors }: { colors: readonly Oklch[] }) {
  return (
    <span className="sunset-strip sunset-strip--small" aria-hidden="true">
      {colors.map((c, i) => (
        <span key={i} style={{ background: oklchToHex(c) }} />
      ))}
    </span>
  );
}

function SavedPalettes() {
  return (
    <Popover title="Saved palettes" buttonClassName="pd-btn" button="Saved" buttonLabel="Saved palettes" above align="end">
      {(close) => <SavedPaletteList close={close} />}
    </Popover>
  );
}

function SavedPaletteList({ close }: { close: () => void }) {
  const { library } = useSunset();
  const actions = useSunsetActions();
  const palette = useSunsetState((s) => s.design.data.palette);
  const [list, setList] = useState<SavedPalette[] | null>(null);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const nameId = useId();

  const reload = () =>
    void library
      .listPalettes()
      .then(setList)
      .catch(() => setList([]));
  useEffect(reload, [library]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const saved = await library.savePalette(name || 'My palette', palette.map((c) => c.color));
      notify(`Saved palette “${saved.name}” on this device.`);
      setName('');
      reload();
    } catch {
      notify('The palette could not be saved: this device’s storage may be full.');
    }
  };

  const remove = async (p: SavedPalette) => {
    await library.removePalette(p.id).catch(() => undefined);
    notify(`Deleted palette “${p.name}”.`);
    setConfirm(null);
    reload();
  };

  let body: ReactNode;
  if (list === null) body = <p className="pd-small pd-quiet">Loading…</p>;
  else if (list.length === 0) body = <p className="pd-small pd-quiet">No saved palettes yet.</p>;
  else
    body = (
      <ul className="sunset-saved">
        {list.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="sunset-saved-use"
              aria-label={`Use palette ${p.name}`}
              onClick={() => {
                actions.applyColours(p.colors, `Palette “${p.name}”`);
                close();
              }}
            >
              <Strip colors={p.colors} />
              <span className="sunset-saved-name">{p.name}</span>
            </button>
            {confirm === p.id ? (
              <button type="button" className="pd-btn sunset-saved-confirm" onClick={() => void remove(p)}>
                Delete
              </button>
            ) : (
              <button type="button" className="pd-mini" aria-label={`Delete palette ${p.name}`} title="Delete" onClick={() => setConfirm(p.id)}>
                <TrashIcon />
              </button>
            )}
          </li>
        ))}
      </ul>
    );

  return (
    <div className="pd-popover-body sunset-saved-body">
      <form className="sunset-save-form" onSubmit={(e) => void save(e)}>
        <label className="pd-popover-title" htmlFor={nameId}>
          Save this palette
        </label>
        <div className="pd-popover-row">
          <input id={nameId} className="pd-value sunset-name" type="text" maxLength={80} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="pd-btn pd-btn--accent">
            Save
          </button>
        </div>
      </form>
      {body}
      <p className="pd-small pd-quiet">Saved on this device only. Using a saved palette keeps locked colours.</p>
    </div>
  );
}
