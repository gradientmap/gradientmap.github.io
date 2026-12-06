/**
 * Sunset's panels for the editor shell. Most are placeholders for later build steps; the Colours dock and
 * the inspector sections are live, built from the demo settings by the interface kit.
 */
import { useState } from 'react';
import { SettingRow } from '../../ui/controls/SettingRow.tsx';
import { SectionPanel, SectionTools } from '../../ui/controls/SectionPanel.tsx';
import { useDesign, useEditor } from '../../ui/editor.tsx';
import { EyedropperIcon, LockIcon } from '../../ui/icons.tsx';
import { Tabs } from '../../ui/Tabs.tsx';
import { comingLater } from '../../ui/toast.tsx';
import { oklchToHex, type Oklch } from '../../core/color.ts';
import { settingLock } from '../../core/store.ts';

/** The five gradient types with the mockup's mini previews. They arrive in steps 1.1 to 1.3. */
const TYPES = [
  { id: 'classic', label: 'Classic', preview: 'linear-gradient(160deg, #5B2A86, #E8456B 55%, #FFC93C)' },
  {
    id: 'freeform',
    label: 'Freeform',
    preview:
      'radial-gradient(circle at 25% 25%, #C2187A, rgba(194,24,122,0) 55%), radial-gradient(circle at 70% 40%, #E8456B, rgba(232,69,107,0) 55%), radial-gradient(circle at 45% 85%, #FFC93C, rgba(255,201,60,0) 50%), #5B2A86',
  },
  {
    id: 'blobs',
    label: 'Blobs',
    preview: 'radial-gradient(circle at 30% 35%, #E8456B, rgba(232,69,107,0) 50%), radial-gradient(circle at 70% 70%, #F7931E, rgba(247,147,30,0) 50%), #3B1D63',
  },
  { id: 'flow', label: 'Flow', preview: 'linear-gradient(100deg, #1E0B35 0%, #C2187A 28%, #1E0B35 46%, #F7931E 70%, #1E0B35 92%)' },
  { id: 'soft', label: 'Soft shape', preview: 'radial-gradient(ellipse 32% 62% at 50% 55%, #FFC93C, #E8456B 55%, rgba(232,69,107,0) 80%), #4B3FD8' },
];

const PRESETS = ['Dusk', 'Peach glow', 'Neon night', 'Pastel'];

export function TypePicker({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <>
      <div className="sunset-group">
        <Heading className="pd-panel-title">Gradient type</Heading>
        <div className="pd-tiles">
          {TYPES.map((t) => (
            <button key={t.id} type="button" className="pd-tile" aria-pressed={false} onClick={() => comingLater('Gradient types', '1.1 to 1.3')}>
              <span className="pd-tile-preview" aria-hidden="true" style={{ background: t.preview }} />
              {t.label}
            </button>
          ))}
        </div>
        <p className="pd-placeholder">The real gradient types arrive in steps 1.1 to 1.3. For now the canvas shows the engine’s test pattern.</p>
      </div>
      <div className="sunset-group">
        <Heading className="pd-panel-title">Freeform presets</Heading>
        <div className="pd-chips">
          {PRESETS.map((p) => (
            <button key={p} type="button" className="pd-chip" onClick={() => comingLater('Presets', '1.3')}>
              {p}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function LibraryPlaceholder() {
  return <p className="pd-placeholder">Your saved designs and presets will live here (step 1.5). Autosave already keeps your current design on this device.</p>;
}

export function LeftPanel() {
  const [tab, setTab] = useState('types');
  return (
    <Tabs
      label="Left panel"
      variant="pill"
      selected={tab}
      onSelect={setTab}
      tabs={[
        { id: 'types', label: 'Types', content: <TypePicker /> },
        { id: 'library', label: 'Library', content: <LibraryPlaceholder /> },
      ]}
    />
  );
}

/** Black or white, whichever reads better on the colour (for the number on a swatch). */
function readableInk(hex: string): string {
  const lin = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const y = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return (y + 0.05) / 0.05 > 1.05 / (y + 0.05) ? '#18181B' : '#FFFFFF';
}

/** One colour in the dock: selects it for the row next to the strip. Shows a lock badge while locked. */
function DockSwatch({ id, index, selected, onSelect }: { id: string; index: number; selected: boolean; onSelect: () => void }) {
  const { settings } = useEditor();
  const setting = settings.get(id)!;
  const value = useDesign((s) => s.design.settings[id]) as Oklch;
  const locked = useDesign((s) => s.locks.includes(settingLock(id)));
  const hex = oklchToHex(value);
  const ink = readableInk(hex);
  return (
    <button
      type="button"
      className="sunset-swatch"
      aria-pressed={selected}
      aria-label={`${setting.label}, ${hex.toUpperCase()}${locked ? ', locked' : ''}`}
      onClick={onSelect}
    >
      <span className="sunset-swatch-color" style={{ background: hex, color: ink }}>
        {index + 1}
        {locked && (
          <span className="sunset-swatch-lock">
            <LockIcon size={10} />
          </span>
        )}
      </span>
      <span className="sunset-swatch-hex">{hex.toUpperCase()}</span>
    </button>
  );
}

export function ColoursDock({ compact = false }: { compact?: boolean }) {
  const { settings } = useEditor();
  const list = settings.inSection('colours');
  const [selected, setSelected] = useState(list[0].id);
  const current = list.find((s) => s.id === selected) ?? list[0];
  return (
    <section className={`sunset-dock${compact ? ' sunset-dock--compact' : ''}`} aria-labelledby="sunset-colours-title">
      <div className="sunset-dock-title">
        <h2 id="sunset-colours-title" className={compact ? 'visually-hidden' : 'pd-section-title'}>
          Colours
        </h2>
        {!compact && <span className="pd-small pd-quiet">The test pattern blends these five colours</span>}
      </div>
      <div className="sunset-swatches" role="group" aria-label="Colours in this design">
        {list.map((s, i) => (
          <DockSwatch key={s.id} id={s.id} index={i} selected={s.id === current.id} onSelect={() => setSelected(s.id)} />
        ))}
        <button type="button" className="sunset-add" aria-label="Add colour" onClick={() => comingLater('Adding colours', '1.2')}>
          +
        </button>
      </div>
      <div className="sunset-selected">
        <SettingRow setting={current} />
      </div>
      <div className="sunset-dock-tools">
        <SectionTools sectionId="colours" label="Colours" />
        <button type="button" className="pd-btn" onClick={() => comingLater('The palette generator', '1.2')}>
          New palette
        </button>
        <button type="button" className="pd-btn" onClick={() => comingLater('Colours from an image', '1.2')}>
          From image
        </button>
        {!compact && (
          <button type="button" className="pd-icon-btn" aria-label="Pick a colour from the screen" onClick={() => comingLater('The eyedropper', '1.2')}>
            <EyedropperIcon />
          </button>
        )}
      </div>
    </section>
  );
}

export function Inspector() {
  return (
    <>
      <div className="pd-section">
        <p className="pd-placeholder">Select a colour point on the canvas to edit its colour, position and spread (step 1.2).</p>
      </div>
      <SectionPanel sectionId="shape" headingLevel={2} />
      <SectionPanel sectionId="effects" headingLevel={2} />
      <div className="pd-section sunset-adjust">
        <h2 className="pd-section-title">Adjust</h2>
        <button type="button" className="pd-link" onClick={() => comingLater('Adjustments', '1.4')}>
          Hue, saturation, contrast ›
        </button>
      </div>
    </>
  );
}
