/**
 * A whole section of the settings definition: its title with shuffle, lock and reset buttons for the
 * section, then a row per setting. Toggles that other settings depend on become cards (Grain with its
 * amount and size). Advanced settings wait behind "More settings".
 */
import { useId, useState, type ReactNode } from 'react';
import type { AnySetting } from '../../core/settings.ts';
import { settingLock } from '../../core/store.ts';
import { useDesign, useEditor } from '../editor.tsx';
import { LockIcon, ResetIcon, ShuffleIcon, UnlockIcon } from '../icons.tsx';
import { cardParents, shortLabel } from './format.ts';
import { SettingRow } from './SettingRow.tsx';

export function SectionTools({ sectionId, label }: { sectionId: string; label: string }) {
  const { settings, store, shuffle } = useEditor();
  const lockKeys = settings
    .inSection(sectionId)
    .filter((s) => s.lockable)
    .map((s) => settingLock(s.id));
  const allLocked = useDesign((s) => lockKeys.length > 0 && lockKeys.every((k) => s.locks.includes(k)));

  const toggleAll = () => {
    const { locks, setLocks } = store.getState();
    setLocks(allLocked ? locks.filter((k) => !lockKeys.includes(k)) : [...locks, ...lockKeys]);
  };

  return (
    <span className="pd-section-tools">
      <button
        type="button"
        className="pd-mini pd-mini--filled"
        aria-label={`Shuffle ${label}`}
        title={`Shuffle ${label}`}
        onClick={() => shuffle(settings.inSection(sectionId).map((s) => s.id), `Shuffle ${label}`)}
      >
        <ShuffleIcon size={13} />
      </button>
      {lockKeys.length > 0 && (
        <button
          type="button"
          className="pd-mini pd-mini--filled pd-lock"
          aria-label={`Lock all of ${label}`}
          aria-pressed={allLocked}
          title={allLocked ? `Unlock all of ${label}` : `Lock all of ${label}`}
          onClick={toggleAll}
        >
          {allLocked ? <LockIcon size={13} /> : <UnlockIcon size={13} />}
        </button>
      )}
      <button
        type="button"
        className="pd-mini pd-mini--filled"
        aria-label={`Reset ${label}`}
        title={`Reset ${label}`}
        onClick={() => store.getState().resetSection(sectionId)}
      >
        <ResetIcon size={13} />
      </button>
    </span>
  );
}

export function SectionPanel({
  sectionId,
  headingLevel = 3,
  hideTitle = false,
  children,
}: {
  sectionId: string;
  headingLevel?: 2 | 3;
  /** Hide the title visually (it stays for screen readers), for example inside a phone tab of the same name. */
  hideTitle?: boolean;
  /** Extra content under the settings, such as a placeholder for later features. */
  children?: ReactNode;
}) {
  const { settings } = useEditor();
  const values = useDesign((s) => s.design.settings);
  const [more, setMore] = useState(false);
  const moreId = useId();
  const headingId = useId();

  const section = settings.sections.find((s) => s.id === sectionId);
  if (!section) throw new Error(`Unknown section "${sectionId}"`);
  const list = settings.inSection(sectionId);
  const parents = cardParents(list);
  const shown = (s: AnySetting) => (more || !s.advanced) && settings.isVisible(s.id, values);
  const top = list.filter((s) => !(s.when && parents.has(s.when.id)));
  const hasAdvanced = list.some((s) => s.advanced);
  const onCount = [...parents].filter((id) => values[id] === true).length;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  const renderSetting = (s: AnySetting) => {
    if (parents.has(s.id)) {
      const inside = list.filter((c) => c.when?.id === s.id && shown(c));
      return (
        <div key={s.id} className={`pd-card${values[s.id] ? ' is-on' : ''}`}>
          <SettingRow setting={s} variant="card-head" />
          {inside.map((c) => (
            <SettingRow key={c.id} setting={c} label={shortLabel(c.label, s.label)} />
          ))}
        </div>
      );
    }
    return shown(s) ? <SettingRow key={s.id} setting={s} /> : null;
  };

  const advancedTop = top.filter((s) => s.advanced);
  return (
    <section className="pd-section" aria-labelledby={headingId}>
      <div className="pd-section-head">
        <Heading id={headingId} className={hideTitle ? 'visually-hidden' : 'pd-section-title'}>
          {section.label}
        </Heading>
        {parents.size > 0 && <span className="pd-quiet pd-small">{onCount} on</span>}
        <SectionTools sectionId={sectionId} label={section.label} />
      </div>
      <div className="pd-section-body">{top.filter((s) => !s.advanced).map(renderSetting)}</div>
      {hasAdvanced && (
        <>
          <button type="button" className="pd-link" aria-expanded={more} aria-controls={moreId} onClick={() => setMore(!more)}>
            {more ? 'Fewer settings ‹' : 'More settings ›'}
          </button>
          <div id={moreId} className="pd-section-body" hidden={!more || advancedTop.length === 0}>
            {more && advancedTop.map(renderSetting)}
          </div>
        </>
      )}
      {children}
    </section>
  );
}
