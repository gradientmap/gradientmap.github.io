/**
 * The editor layout shells from docs/ui-spec.md. Tools fill the slots; the shell places them.
 *
 * Desktop: top bar (with the shuffle tools); left panel | canvas, history strip and bottom dock | right inspector.
 * Phone: top bar; canvas; Shuffle, Variations, Undo, Redo; bottom sheet with tabs.
 * The phone layout is chosen by width (see PHONE_QUERY), never by quality level.
 */
import { useState, type ReactNode } from 'react';
import { PHONE_QUERY, useEditorShortcuts, useMediaQuery } from '../hooks.ts';
import type { QualityState } from '../quality.ts';
import { Tabs, type TabItem } from '../Tabs.tsx';
import { Toaster } from '../toast.tsx';
import { HistoryStrip } from './HistoryStrip.tsx';
import { PhoneActions } from './Shuffle.tsx';
import { VariationsDialog } from './Variations.tsx';
import { TopBar, type ToolInfo } from './TopBar.tsx';

export interface EditorSlots {
  readonly tool: ToolInfo;
  readonly quality: QualityState;
  readonly onExport: () => void;
  /** The canvas stage (the same element is used in both layouts). */
  readonly canvas: ReactNode;
  /** Desktop left panel (Types | Library). */
  readonly left: ReactNode;
  /** Desktop bottom dock (Colours). */
  readonly dock: ReactNode;
  /** Desktop right panel: the inspector. */
  readonly inspector: ReactNode;
  /** Phone bottom sheet tabs, for example Type, Colours, Effects, Shape. */
  readonly phoneTabs: readonly TabItem[];
}

function DesktopLayout(slots: EditorSlots) {
  return (
    <div className="pd-editor">
      <TopBar tool={slots.tool} quality={slots.quality} onExport={slots.onExport} compact={false} />
      <div className="pd-editor-body">
        <aside className="pd-panel pd-panel--left" aria-label="Types and library">
          {slots.left}
        </aside>
        <main className="pd-main">
          {slots.canvas}
          <HistoryStrip />
          <div className="pd-dock">{slots.dock}</div>
        </main>
        <aside className="pd-panel pd-panel--right" aria-label="Settings">
          {slots.inspector}
        </aside>
      </div>
    </div>
  );
}

function PhoneLayout(slots: EditorSlots) {
  const [tab, setTab] = useState(slots.phoneTabs[0]?.id ?? '');
  return (
    <div className="pd-editor pd-phone">
      <TopBar tool={slots.tool} quality={slots.quality} onExport={slots.onExport} compact />
      <main className="pd-phone-main">
        {slots.canvas}
        <PhoneActions />
      </main>
      <section className="pd-sheet" aria-label="Controls">
        <Tabs label="Controls" variant="line" tabs={slots.phoneTabs} selected={tab} onSelect={setTab} />
      </section>
    </div>
  );
}

export function EditorLayout(slots: EditorSlots) {
  const phone = useMediaQuery(PHONE_QUERY);
  useEditorShortcuts();
  return (
    <>
      {phone ? <PhoneLayout {...slots} /> : <DesktopLayout {...slots} />}
      <VariationsDialog />
      <Toaster />
    </>
  );
}
