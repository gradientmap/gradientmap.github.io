/**
 * The Library tab of the left panel (docs/sunset-spec.md section 6, mockup docs/ui-draft/Library.dc.html):
 * saved designs with thumbnail, name, type, ratio and date; search; rename, duplicate, replace and delete;
 * saved palettes; the built-in presets (read-only); Copy link; and backup export and import as one JSON
 * file. Everything is kept on this device only.
 */
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import type { Oklch } from '../../core/color.ts';
import { oklchToHex } from '../../core/color.ts';
import type { Library, LibraryItem, SavedPalette, UnreadableItem } from '../../core/library.ts';
import { DesignThumb } from '../DesignThumb.tsx';
import { useDesign, useEditor, type AnyDesign } from '../editor.tsx';
import { ChevronDownIcon, ChevronRightIcon, LinkIcon, MoreIcon, SearchIcon } from '../icons.tsx';
import { copyText, designLink } from '../links.ts';
import { Popover } from '../Popover.tsx';
import { ratioLabel } from '../shell/RatioPicker.tsx';
import { notify } from '../toast.tsx';

export interface LibraryPanelProps {
  readonly library: Library<AnyDesign>;
  /** Short name of a design's kind for the list, for example "Freeform". */
  readonly describe: (design: AnyDesign) => string;
  /** File name for backups, for example "sunset-library-backup.json". */
  readonly backupName: string;
  /** Opens a saved design (default: as one undo step). */
  readonly onOpen?: (design: AnyDesign, label: string) => void;
  /** Opens a built-in preset (Sunset keeps the current ratio). */
  readonly onOpenPreset: (design: AnyDesign, name: string) => void;
  /** Puts a saved palette's colours on the design (locked colours stay). */
  readonly onUsePalette: (colors: readonly Oklch[], name: string) => void;
}

const THUMB = { width: 40, height: 64 };

function when(time: number): string {
  if (!time) return '';
  const day = (t: number) => new Date(t).toDateString();
  const now = Date.now();
  if (day(time) === day(now)) return 'today';
  if (day(time) === day(now - 86400000)) return 'yesterday';
  return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const matches = (query: string, ...texts: string[]) => {
  const q = query.trim().toLowerCase();
  return !q || texts.some((t) => t.toLowerCase().includes(q));
};

function Strip({ colors }: { colors: readonly Oklch[] }) {
  return (
    <span className="pd-lib-strip" aria-hidden="true">
      {colors.map((c, i) => (
        <span key={i} style={{ background: oklchToHex(c) }} />
      ))}
    </span>
  );
}

/** A name box that saves on Enter or leaving it, and gives up on Escape. */
function NameEditor({ initial, label, onSave, onCancel }: { initial: string; label: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="pd-lib-name-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name);
      }}
    >
      <input
        className="pd-input pd-lib-name-input"
        aria-label={label}
        value={name}
        maxLength={80}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        onBlur={() => onSave(name)}
      />
    </form>
  );
}

/** One row: thumbnail (opens it), name and details, and a menu of actions. */
function Row({ thumb, name, meta, openLabel, onOpen, editing, menu }: { thumb: ReactNode; name: ReactNode; meta: string; openLabel: string; onOpen: () => void; editing?: boolean; menu: (close: () => void) => ReactNode }) {
  return (
    <li className="pd-lib-row">
      <button type="button" className="pd-lib-thumb" aria-label={openLabel} title={openLabel} onClick={onOpen}>
        {thumb}
      </button>
      <div className="pd-lib-text">
        {editing ? name : <span className="pd-lib-name">{name}</span>}
        {meta && <span className="pd-small pd-quiet">{meta}</span>}
      </div>
      <Popover button={<MoreIcon size={16} />} buttonClassName="pd-mini" buttonLabel={`More options for ${typeof name === 'string' ? name : 'this item'}`} title="Options" panelClassName="pd-menu">
        {menu}
      </Popover>
    </li>
  );
}

function MenuButton({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" className={`pd-menu-item${danger ? ' pd-menu-item--danger' : ''}`} onClick={onClick}>
      {children}
    </button>
  );
}

/** The two-step delete inside a menu: first ask, then delete. */
function DeleteConfirm({ name, onDelete, onCancel }: { name: string; onDelete: () => void; onCancel: () => void }) {
  return (
    <div className="pd-popover-body">
      <p className="pd-small">Delete “{name}”? This cannot be undone.</p>
      <div className="pd-popover-row">
        <button type="button" className="pd-btn pd-btn--danger" onClick={onDelete}>
          Delete
        </button>
        <button type="button" className="pd-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function CopyLink() {
  const { store } = useEditor();
  const [manual, setManual] = useState<string | null>(null);
  const copy = async () => {
    try {
      const url = await designLink(store.getState().design);
      if (await copyText(url)) {
        setManual(null);
        notify('Link copied. It holds the settings only: no pictures, names or anything about you.');
      } else setManual(url);
    } catch {
      notify('The link could not be made in this browser.');
    }
  };
  return (
    <div className="pd-lib-share">
      <button type="button" className="pd-btn pd-lib-wide" onClick={() => void copy()}>
        <LinkIcon size={15} />
        Copy link
      </button>
      {manual && (
        <label className="pd-field">
          This browser can’t copy here. Select the link and copy it:
          <input className="pd-input" readOnly value={manual} autoFocus onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </div>
  );
}

export function LibraryPanel({ library, describe, backupName, onOpen, onOpenPreset, onUsePalette }: LibraryPanelProps) {
  const { openDesign } = useEditor();
  const current = useDesign((s) => s.design);
  const [designs, setDesigns] = useState<{ items: LibraryItem<AnyDesign>[]; unreadable: UnreadableItem[] } | null>(null);
  const [palettes, setPalettes] = useState<SavedPalette[]>([]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showPresets, setShowPresets] = useState(false);
  const importId = useId();
  const presetsId = useId();
  const open = onOpen ?? openDesign;

  const reload = () => {
    library
      .list()
      .then(setDesigns)
      .catch(() => setDesigns({ items: [], unreadable: [] }));
    library
      .listPalettes()
      .then(setPalettes)
      .catch(() => setPalettes([]));
  };
  useEffect(reload, [library]);

  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      notify(done);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'That did not work: this device’s storage may be full.');
    }
    reload();
  };

  const saveCurrent = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') ?? '');
    setSaving(false);
    void act(() => library.save(name, current), `Saved “${name.trim() || 'Untitled'}” on this device.`);
  };

  const exportBackup = async () => {
    try {
      const backup = await library.exportBackup();
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = backupName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify(`Backup saved: ${backup.designs.length} designs and ${backup.palettes.length} palettes.`);
    } catch {
      notify('The backup could not be made.');
    }
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const report = await library.importBackup(JSON.parse(await file.text()));
      const parts = [`${report.added} added`, `${report.updated} updated`, `${report.unchanged} already here`];
      if (report.skipped) parts.push(`${report.skipped} could not be read`);
      notify(`Backup imported: ${parts.join(', ')}.`);
    } catch (error) {
      notify(error instanceof SyntaxError ? 'This file is not a backup (it is not JSON).' : error instanceof Error ? error.message : 'The backup could not be imported.');
    }
    reload();
  };

  const meta = (design: AnyDesign, time?: number) => [describe(design), ratioLabel(design.ratio), time ? when(time) : ''].filter(Boolean).join(' · ');
  const items = (designs?.items ?? []).filter((d) => matches(query, d.name, describe(d.design)));
  const shownPalettes = palettes.filter((p) => matches(query, p.name));
  const presets = library.presets.filter((p) => matches(query, p.name, describe(p.design)));
  const searching = query.trim() !== '';

  return (
    <div className="pd-lib">
      <label className="pd-lib-search">
        <SearchIcon size={14} />
        <span className="visually-hidden">Search library</span>
        <input type="search" placeholder="Search designs" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <CopyLink />

      <section className="pd-lib-section" aria-labelledby={`${presetsId}-mine`}>
        <div className="pd-lib-head">
          <h2 id={`${presetsId}-mine`} className="pd-lib-title">
            My designs · {designs?.items.length ?? 0}
          </h2>
          {!saving && (
            <button type="button" className="pd-lib-action" onClick={() => setSaving(true)}>
              + Save current
            </button>
          )}
        </div>
        {saving && (
          <form className="pd-lib-save" onSubmit={saveCurrent}>
            <input className="pd-input" name="name" aria-label="Name for the saved design" maxLength={80} defaultValue={`${describe(current)} ${ratioLabel(current.ratio)}`} autoFocus onFocus={(e) => e.currentTarget.select()} />
            <div className="pd-popover-row">
              <button type="submit" className="pd-btn pd-btn--accent">
                Save
              </button>
              <button type="button" className="pd-btn" onClick={() => setSaving(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {designs === null ? (
          <p className="pd-small pd-quiet">Loading…</p>
        ) : items.length === 0 ? (
          <p className="pd-small pd-quiet">{searching ? 'No saved designs match.' : 'No saved designs yet. Save the current design to keep it here.'}</p>
        ) : (
          <ul className="pd-lib-list">
            {items.map((item) => (
              <Row
                key={item.id}
                thumb={<DesignThumb design={item.design} width={THUMB.width} height={THUMB.height} />}
                name={
                  renaming === item.id ? (
                    <NameEditor
                      initial={item.name}
                      label={`New name for ${item.name}`}
                      onCancel={() => setRenaming(null)}
                      onSave={(name) => {
                        setRenaming(null);
                        if (name.trim() && name !== item.name) void act(() => library.rename(item.id, name), 'Renamed.');
                      }}
                    />
                  ) : (
                    item.name
                  )
                }
                editing={renaming === item.id}
                meta={meta(item.design, item.updated)}
                openLabel={`Open ${item.name}`}
                onOpen={() => open(item.design, `Open “${item.name}”`)}
                menu={(close) =>
                  deleting === item.id ? (
                    <DeleteConfirm
                      name={item.name}
                      onCancel={() => setDeleting(null)}
                      onDelete={() => {
                        setDeleting(null);
                        close();
                        void act(() => library.remove(item.id), `Deleted “${item.name}”.`);
                      }}
                    />
                  ) : (
                    <div className="pd-menu-list">
                      <MenuButton onClick={() => (close(), open(item.design, `Open “${item.name}”`))}>Open</MenuButton>
                      <MenuButton onClick={() => (close(), setRenaming(item.id))}>Rename</MenuButton>
                      <MenuButton onClick={() => (close(), void act(() => library.duplicate(item.id), `Made a copy of “${item.name}”.`))}>Duplicate</MenuButton>
                      <MenuButton onClick={() => (close(), void act(() => library.overwrite(item.id, current), `“${item.name}” now holds the current design.`))}>
                        Replace with current design
                      </MenuButton>
                      <MenuButton danger onClick={() => setDeleting(item.id)}>
                        Delete…
                      </MenuButton>
                    </div>
                  )
                }
              />
            ))}
          </ul>
        )}
        {designs && designs.unreadable.length > 0 && (
          <div className="pd-lib-unreadable">
            <p className="pd-small">
              {designs.unreadable.length === 1 ? 'One saved design' : `${designs.unreadable.length} saved designs`} could not be opened:
            </p>
            <ul>
              {designs.unreadable.map((u) => (
                <li key={u.id} className="pd-small">
                  {u.name}: {u.error.message}{' '}
                  <button type="button" className="pd-link pd-small" onClick={() => void act(() => library.remove(u.id), `Deleted “${u.name}”.`)}>
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="pd-lib-section" aria-labelledby={`${presetsId}-palettes`}>
        <h2 id={`${presetsId}-palettes`} className="pd-lib-title">
          Saved palettes
        </h2>
        {shownPalettes.length === 0 ? (
          <p className="pd-small pd-quiet">{searching ? 'No saved palettes match.' : 'Save a palette from the Colours dock (Saved).'}</p>
        ) : (
          <ul className="pd-lib-list">
            {shownPalettes.map((p) => (
              <li key={p.id} className="pd-lib-row pd-lib-row--palette">
                {renaming === p.id ? (
                  <NameEditor
                    initial={p.name}
                    label={`New name for palette ${p.name}`}
                    onCancel={() => setRenaming(null)}
                    onSave={(name) => {
                      setRenaming(null);
                      if (name.trim() && name !== p.name) void act(() => library.renamePalette(p.id, name), 'Renamed.');
                    }}
                  />
                ) : (
                  <button type="button" className="pd-lib-palette" aria-label={`Use palette ${p.name}`} onClick={() => onUsePalette(p.colors, p.name)}>
                    <Strip colors={p.colors} />
                    <span className="pd-lib-name">{p.name}</span>
                  </button>
                )}
                <Popover button={<MoreIcon size={16} />} buttonClassName="pd-mini" buttonLabel={`More options for palette ${p.name}`} title="Options" panelClassName="pd-menu">
                  {(close) =>
                    deleting === p.id ? (
                      <DeleteConfirm
                        name={p.name}
                        onCancel={() => setDeleting(null)}
                        onDelete={() => {
                          setDeleting(null);
                          close();
                          void act(() => library.removePalette(p.id), `Deleted palette “${p.name}”.`);
                        }}
                      />
                    ) : (
                      <div className="pd-menu-list">
                        <MenuButton onClick={() => (close(), onUsePalette(p.colors, p.name))}>Use</MenuButton>
                        <MenuButton onClick={() => (close(), setRenaming(p.id))}>Rename</MenuButton>
                        <MenuButton danger onClick={() => setDeleting(p.id)}>
                          Delete…
                        </MenuButton>
                      </div>
                    )
                  }
                </Popover>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pd-lib-section">
        <button type="button" className="pd-lib-presets-toggle" aria-expanded={showPresets || searching} aria-controls={presetsId} onClick={() => setShowPresets(!showPresets)}>
          <span className="pd-strong">Built-in presets</span>
          <span className="pd-quiet">
            {presets.length} {showPresets || searching ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
          </span>
        </button>
        {(showPresets || searching) && (
          <ul className="pd-lib-list" id={presetsId}>
            {presets.map((p) => (
              <Row
                key={p.id}
                thumb={<DesignThumb design={{ ...p.design, ratio: current.ratio }} width={THUMB.width} height={THUMB.height} />}
                name={p.name}
                meta={`${describe(p.design)} · built-in`}
                openLabel={`Open preset ${p.name}`}
                onOpen={() => onOpenPreset(p.design, p.name)}
                menu={(close) => (
                  <div className="pd-menu-list">
                    <MenuButton onClick={() => (close(), onOpenPreset(p.design, p.name))}>Open</MenuButton>
                    <MenuButton onClick={() => (close(), void act(() => library.duplicate(p.id), `“${p.name}” copied to My designs, where you can rename it.`))}>
                      Copy to My designs
                    </MenuButton>
                  </div>
                )}
              />
            ))}
          </ul>
        )}
      </section>

      <footer className="pd-lib-foot">
        <p className="pd-small pd-quiet">Saved on this device only. Use a backup file to move designs between your PC and phone.</p>
        <div className="pd-lib-backup">
          <button type="button" className="pd-btn" onClick={() => void exportBackup()}>
            Export backup
          </button>
          <label className="pd-btn" htmlFor={importId}>
            Import
          </label>
          <input
            id={importId}
            className="visually-hidden"
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              void importBackup(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </div>
      </footer>
    </div>
  );
}
