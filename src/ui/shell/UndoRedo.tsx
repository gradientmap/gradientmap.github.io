/** Undo and redo buttons. The description says what the next undo or redo will change. */
import { useDesign } from '../editor.tsx';
import { useUndoRedo } from '../hooks.ts';
import { RedoIcon, UndoIcon } from '../icons.tsx';
import { TipButton } from '../Tooltip.tsx';

export function UndoRedoButtons({ size = 16 }: { size?: number }) {
  const nextUndo = useDesign((s) => s.past.at(-1)?.label);
  const nextRedo = useDesign((s) => s.future[0]?.label);
  const { undo, redo } = useUndoRedo();
  // aria-disabled instead of disabled keeps keyboard focus on the button when history runs out.
  return (
    <>
      <TipButton
        className="pd-icon-btn"
        label="Undo"
        hint={nextUndo ? `Undo ${nextUndo}.` : 'Nothing to undo yet.'}
        shortcut="Ctrl+Z"
        aria-disabled={!nextUndo}
        onClick={undo}
      >
        <UndoIcon size={size} />
      </TipButton>
      <TipButton
        className="pd-icon-btn"
        label="Redo"
        hint={nextRedo ? `Redo ${nextRedo}.` : 'Nothing to redo.'}
        shortcut="Ctrl+Shift+Z"
        aria-disabled={!nextRedo}
        onClick={redo}
      >
        <RedoIcon size={size} />
      </TipButton>
    </>
  );
}
