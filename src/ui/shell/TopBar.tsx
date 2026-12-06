/** The editor's top bar: tool name, ratio picker, undo and redo, theme, quality badge and Export. */
import type { ReactNode } from 'react';
import { useDesign } from '../editor.tsx';
import { useUndoRedo } from '../hooks.ts';
import { RedoIcon, UndoIcon } from '../icons.tsx';
import type { QualityState } from '../quality.ts';
import { QualityBadge } from './QualityBadge.tsx';
import { RatioPicker } from './RatioPicker.tsx';
import { ThemeButton } from './ThemeButton.tsx';

export interface ToolInfo {
  readonly name: string;
  /** The tool's spectrum, used for the small logo square. */
  readonly spectrum: readonly string[];
}

export function ToolLogo({ spectrum }: { spectrum: readonly string[] }) {
  const stops = spectrum.map((c, i) => `${c} ${Math.round((i / Math.max(1, spectrum.length - 1)) * 100)}%`).join(', ');
  return <span className="pd-logo" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${stops})` }} />;
}

export function UndoRedoButtons({ size = 16 }: { size?: number }) {
  const canUndo = useDesign((s) => s.past.length > 0);
  const canRedo = useDesign((s) => s.future.length > 0);
  const nextUndo = useDesign((s) => s.past.at(-1)?.label);
  const nextRedo = useDesign((s) => s.future[0]?.label);
  const { undo, redo } = useUndoRedo();
  // aria-disabled instead of disabled keeps keyboard focus on the button when history runs out.
  return (
    <>
      <button
        type="button"
        className="pd-icon-btn"
        aria-label="Undo"
        aria-disabled={!canUndo}
        title={canUndo ? `Undo ${nextUndo} (Ctrl+Z)` : 'Nothing to undo'}
        onClick={undo}
      >
        <UndoIcon size={size} />
      </button>
      <button
        type="button"
        className="pd-icon-btn"
        aria-label="Redo"
        aria-disabled={!canRedo}
        title={canRedo ? `Redo ${nextRedo} (Ctrl+Shift+Z)` : 'Nothing to redo'}
        onClick={redo}
      >
        <RedoIcon size={size} />
      </button>
    </>
  );
}

export function TopBar({
  tool,
  quality,
  onExport,
  compact,
  extra,
}: {
  tool: ToolInfo;
  quality: QualityState;
  onExport: () => void;
  /** Phone layout: no breadcrumb, ratio as a chip, undo and redo move under the canvas. */
  compact: boolean;
  /** Anything a tool adds before the Export button. */
  extra?: ReactNode;
}) {
  return (
    <header className={`pd-topbar${compact ? ' pd-topbar--compact' : ''}`}>
      <div className="pd-brand">
        <ToolLogo spectrum={tool.spectrum} />
        {!compact && (
          <>
            <a href="/" className="pd-quiet pd-brand-home">
              Procedural Designs
            </a>
            <span aria-hidden="true" className="pd-quiet">
              /
            </span>
          </>
        )}
        <h1 className="pd-brand-tool">{tool.name}</h1>
      </div>
      <RatioPicker compact={compact} />
      <div className="pd-topbar-end">
        {!compact && <UndoRedoButtons />}
        {!compact && <ThemeButton />}
        <QualityBadge quality={quality} compact={compact} />
        {extra}
        <button type="button" className="pd-primary" onClick={onExport}>
          Export
        </button>
      </div>
    </header>
  );
}
