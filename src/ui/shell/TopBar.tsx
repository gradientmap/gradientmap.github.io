/**
 * The editor's top bar. Desktop: tool name and ratio chip | shuffle tools in the centre | undo, redo,
 * theme, quality and Export. Phone: tool name, ratio chip, quality and Export.
 */
import type { ReactNode } from 'react';
import type { QualityState } from '../quality.ts';
import { QualityBadge } from './QualityBadge.tsx';
import { RatioPicker } from './RatioPicker.tsx';
import { ShuffleTools } from './Shuffle.tsx';
import { ThemeButton } from './ThemeButton.tsx';
import { UndoRedoButtons } from './UndoRedo.tsx';

export { UndoRedoButtons };

export interface ToolInfo {
  readonly name: string;
  /** The tool's spectrum, used for the small logo square. */
  readonly spectrum: readonly string[];
}

export function ToolLogo({ spectrum }: { spectrum: readonly string[] }) {
  const stops = spectrum.map((c, i) => `${c} ${Math.round((i / Math.max(1, spectrum.length - 1)) * 100)}%`).join(', ');
  return <span className="pd-logo" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${stops})` }} />;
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
      <div className="pd-topbar-start">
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
      </div>
      {!compact && <ShuffleTools />}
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
