/**
 * Sunset: the editor shell from the interface kit (step 0.4), filled with a temporary demo design that
 * drives the engine's test pattern. Step 1.1 swaps in the real gradient types.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { restoreAutosave, startAutosave } from '../../core/autosave.ts';
import { checkWebGL2 } from '../../core/render/gl.ts';
import { encodeImage } from '../../core/render/image.ts';
import { qualityLimits } from '../../core/render/quality.ts';
import type { Renderer } from '../../core/render/renderer.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import { deviceStorage } from '../../core/storage.ts';
import { createDesignStore } from '../../core/store.ts';
import { SectionPanel } from '../../ui/controls/SectionPanel.tsx';
import { EditorProvider } from '../../ui/editor.tsx';
import { useQuality } from '../../ui/quality.ts';
import { CanvasStage, PreviewCanvas } from '../../ui/shell/CanvasStage.tsx';
import { EditorLayout } from '../../ui/shell/EditorLayout.tsx';
import { ratioLabel } from '../../ui/shell/RatioPicker.tsx';
import { notify } from '../../ui/toast.tsx';
import { WebGLMissing } from '../../ui/WebGLMissing.tsx';
import { demoFormat, demoScene, SUNSET_SPECTRUM } from './demo.ts';
import { ColoursDock, Inspector, LeftPanel, TypePicker } from './panels.tsx';

const TOOL = { name: 'Sunset', spectrum: SUNSET_SPECTRUM };
/** Caption size: the longest side used to describe the canvas, as in the mockup (1080 × 1920). */
const CAPTION_SIDE = 1920;

export function SunsetApp() {
  const support = useMemo(() => checkWebGL2(), []);
  if (!support.ok) return <WebGLMissing tool="Sunset" message={support.message} />;
  return <SunsetEditor />;
}

function SunsetEditor() {
  const store = useMemo(() => createDesignStore({ format: demoFormat }), []);
  const storage = useMemo(() => deviceStorage(), []);
  const quality = useQuality();
  const [ready, setReady] = useState(false);
  const rendererRef = useRef<Renderer | null>(null);

  // Bring back the last design from this device, then keep saving it quietly.
  useEffect(() => {
    let autosave: ReturnType<typeof startAutosave> | undefined;
    let cancelled = false;
    void restoreAutosave(storage, demoFormat)
      .then((result) => {
        if (cancelled) return;
        if (result.kind === 'restored') store.getState().load(result.design, result.locks);
        if (result.kind === 'failed') notify('Your last design could not be opened, so a fresh one was started.');
      })
      .catch(() => undefined)
      .finally(() => {
        if (cancelled) return;
        autosave = startAutosave(store, storage, { tool: demoFormat.tool, onError: () => notify('Autosave failed: this device’s storage may be full.') });
        setReady(true);
      });
    return () => {
      cancelled = true;
      void autosave?.stop();
    };
  }, [store, storage]);

  const design = useStore(store, (s) => s.design);
  const scene = useMemo(() => demoScene(design.settings, design.seed, quality.level), [design.settings, design.seed, quality.level]);
  const caption = sizeForRatio(design.ratio, CAPTION_SIDE);

  async function exportPng() {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const limits = qualityLimits(quality.level);
    const { width, height } = sizeForRatio(design.ratio, limits.maxExportSide);
    try {
      notify(`Exporting ${width} × ${height} PNG…`);
      const pixels = await renderer.renderPixels(scene, width, height, { maxTilePixels: limits.tilePixels });
      const url = URL.createObjectURL(await encodeImage(pixels));
      const link = document.createElement('a');
      link.href = url;
      link.download = `sunset-${width}x${height}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify(`Exported ${width} × ${height} PNG. The full export panel arrives in step 1.6.`);
    } catch (error) {
      notify(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const canvas = (
    <CanvasStage
      ratio={design.ratio}
      caption={
        <>
          {caption.width} × {caption.height} · {ratioLabel(design.ratio)} · engine test pattern until step 1.1
        </>
      }
    >
      {ready && (
        <PreviewCanvas
          scene={scene}
          ratio={design.ratio}
          quality={quality.level}
          label="Gradient preview"
          onRenderer={(r) => (rendererRef.current = r)}
        />
      )}
    </CanvasStage>
  );

  return (
    <EditorProvider store={store} settings={demoFormat.settings} quality={quality.level}>
      <EditorLayout
        tool={TOOL}
        quality={quality}
        onExport={() => void exportPng()}
        canvas={canvas}
        left={<LeftPanel />}
        dock={<ColoursDock />}
        inspector={<Inspector />}
        phoneTabs={[
          { id: 'type', label: 'Type', content: <div className="sunset-sheet-pad"><TypePicker headingLevel={3} /></div> },
          { id: 'colours', label: 'Colours', content: <ColoursDock compact /> },
          { id: 'effects', label: 'Effects', content: <SectionPanel sectionId="effects" hideTitle /> },
          { id: 'shape', label: 'Shape', content: <SectionPanel sectionId="shape" hideTitle /> },
        ]}
      />
    </EditorProvider>
  );
}
