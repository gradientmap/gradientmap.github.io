/**
 * Sunset: the editor shell from the interface kit, with the gradient types (Freeform, Classic, Blobs and
 * Flow), their presets, the on-canvas editors, the gradient bar, the colour tools, the effects, and the
 * exploring tools: shuffle with its scopes, 9 variations, the history strip, the library and links.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { restoreAutosave, startAutosave } from '../../core/autosave.ts';
import { createLibrary } from '../../core/library.ts';
import { checkWebGL2 } from '../../core/render/gl.ts';
import { encodeImage } from '../../core/render/image.ts';
import { qualityLimits } from '../../core/render/quality.ts';
import type { Renderer } from '../../core/render/renderer.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import { deviceStorage } from '../../core/storage.ts';
import type { ShuffleScope } from '../../core/shuffle.ts';
import { createDesignStore } from '../../core/store.ts';
import { createHistoryStrip } from '../../core/strip.ts';
import { SectionPanel } from '../../ui/controls/SectionPanel.tsx';
import { EditorProvider, type DataHooks } from '../../ui/editor.tsx';
import { useDesignLinks } from '../../ui/links.ts';
import { useQuality } from '../../ui/quality.ts';
import { EditorLayout } from '../../ui/shell/EditorLayout.tsx';
import { notify } from '../../ui/toast.tsx';
import { WebGLMissing } from '../../ui/WebGLMissing.tsx';
import { SunsetProvider } from './context.tsx';
import { colourLock, pointLock, SUNSET_SPECTRUM, sunsetFormat, sunsetScene, type SunsetData } from './design.ts';
import { liveLocks, resetSectionData, sectionLockKeys } from './edit.ts';
import { Inspector, LeftPanel, PointPanel, SunsetCanvas, SunsetDock, SunsetLibrary, TypePicker } from './panels.tsx';
import { SUNSET_PRESETS } from './presets.ts';
import { shuffleSunsetData } from './shuffle.ts';

const TOOL = { name: 'Sunset', spectrum: SUNSET_SPECTRUM };

/** The palette and points join in with shuffle, lock-all and reset, like settings. */
const DATA_HOOKS: DataHooks<SunsetData> = {
  shuffle: shuffleSunsetData,
  colourModes: true,
  liveLocks,
  lockKeys: (sectionId, data) => sectionLockKeys(sectionId, data, { colour: colourLock, point: pointLock }),
  resetSection: resetSectionData,
};

/**
 * What shuffle can change (docs/sunset-spec.md section 5). "Everything" keeps the type; Composition is the
 * points, warp and shape settings; Effects includes the adjustments.
 */
const SCOPES: readonly ShuffleScope[] = [
  { id: 'all', label: 'Everything' },
  { id: 'colours', label: 'Colours', sections: ['colours'] },
  { id: 'composition', label: 'Composition', sections: ['shape'] },
  { id: 'effects', label: 'Effects', sections: ['effects', 'adjust'] },
  { id: 'type', label: 'Type', sections: ['type'] },
];

/** The demo design used before step 1.2 was stored under its own tool id; it is no longer needed. */
const OLD_DEMO_AUTOSAVE = 'sunset-demo:autosave';

export function SunsetApp() {
  const support = useMemo(() => checkWebGL2(), []);
  if (!support.ok) return <WebGLMissing tool="Sunset" message={support.message} />;
  return <SunsetEditor />;
}

function SunsetEditor() {
  const store = useMemo(() => createDesignStore({ format: sunsetFormat }), []);
  const storage = useMemo(() => deviceStorage(), []);
  const library = useMemo(() => createLibrary({ storage, format: sunsetFormat, presets: SUNSET_PRESETS }), [storage]);
  const strip = useMemo(
    () => createHistoryStrip({ storage, format: sunsetFormat, onError: () => notify('The history strip could not be saved: this device’s storage may be full.') }),
    [storage],
  );
  const quality = useQuality();
  const [ready, setReady] = useState(false);
  const rendererRef = useRef<Renderer | null>(null);

  // Bring back the last design from this device, then keep saving it quietly.
  useEffect(() => {
    let autosave: ReturnType<typeof startAutosave> | undefined;
    let cancelled = false;
    void storage.delete(OLD_DEMO_AUTOSAVE).catch(() => undefined);
    void strip.load();
    void restoreAutosave(storage, sunsetFormat)
      .then((result) => {
        if (cancelled) return;
        if (result.kind === 'restored') store.getState().load(result.design, result.locks);
        if (result.kind === 'failed') notify('Your last design could not be opened, so a fresh one was started.');
      })
      .catch(() => undefined)
      .finally(() => {
        if (cancelled) return;
        autosave = startAutosave(store, storage, { tool: sunsetFormat.tool, onError: () => notify('Autosave failed: this device’s storage may be full.') });
        setReady(true);
      });
    return () => {
      cancelled = true;
      void autosave?.stop();
      void strip.flush();
    };
  }, [store, storage, strip]);

  // A design link opens on top of the restored design, as one undo step.
  useDesignLinks(
    sunsetFormat,
    (design) => {
      store.getState().open(design, 'Open link');
      const { locks, setLocks } = store.getState();
      setLocks(liveLocks(locks, design.data));
    },
    ready,
  );

  const design = useStore(store, (s) => s.design);

  async function exportPng() {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const limits = qualityLimits(quality.level);
    const { width, height } = sizeForRatio(design.ratio, limits.maxExportSide);
    try {
      notify(`Exporting ${width} × ${height} PNG…`);
      const pixels = await renderer.renderPixels(sunsetScene(design, quality.level), width, height, { maxTilePixels: limits.tilePixels });
      const url = URL.createObjectURL(await encodeImage(pixels));
      const link = document.createElement('a');
      link.href = url;
      link.download = `sunset-${design.settings.type}-${width}x${height}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify(`Exported ${width} × ${height} PNG. The full export panel arrives in step 1.6.`);
    } catch (error) {
      notify(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    <EditorProvider store={store} settings={sunsetFormat.settings} data={DATA_HOOKS} quality={quality.level} scene={sunsetScene} scopes={SCOPES} strip={strip}>
      <SunsetProvider store={store} library={library}>
        <EditorLayout
          tool={TOOL}
          quality={quality}
          onExport={() => void exportPng()}
          canvas={<SunsetCanvas ready={ready} quality={quality.level} onRenderer={(r) => (rendererRef.current = r)} />}
          left={<LeftPanel />}
          dock={<SunsetDock />}
          inspector={<Inspector />}
          phoneTabs={[
            { id: 'type', label: 'Type', content: (
                <div className="sunset-sheet-pad">
                  <TypePicker headingLevel={3} />
                  <h3 className="pd-panel-title">Library</h3>
                  <SunsetLibrary />
                </div>
              ),
            },
            { id: 'colours', label: 'Colours', content: <SunsetDock compact /> },
            {
              id: 'effects',
              label: 'Effects',
              content: (
                <>
                  <SectionPanel sectionId="effects" hideTitle />
                  <SectionPanel sectionId="adjust" />
                </>
              ),
            },
            {
              id: 'shape',
              label: 'Shape',
              content: (
                <>
                  {design.settings.type === 'freeform' && <PointPanel headingLevel={3} />}
                  <SectionPanel sectionId="shape" hideTitle />
                </>
              ),
            },
          ]}
        />
      </SunsetProvider>
    </EditorProvider>
  );
}
