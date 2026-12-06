/**
 * Temporary Sunset page: a live demo of the rendering engine (step 0.3) until the editor is built in
 * phase 1. It uses the engine's test generators, not Sunset's real gradient types.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { randomSeed } from '../../core/design.ts';
import { checkWebGL2 } from '../../core/render/gl.ts';
import { encodeImage } from '../../core/render/image.ts';
import {
  effectiveLevel,
  ensureQuality,
  localQualityStore,
  qualityLimits,
  retest,
  setOverride,
  type QualityLevel,
  type QualityRecord,
} from '../../core/render/quality.ts';
import { createRenderer, type Renderer } from '../../core/render/renderer.ts';
import { sizeForRatio } from '../../core/render/tiles.ts';
import { TEST_GENERATORS, testScene, testSettings, type TestValues } from '../../core/testing/scenes.ts';
import { WebGLMissing } from '../../ui/WebGLMissing.tsx';

const RATIO = { w: 4, h: 5 };

export function SunsetApp() {
  const support = useMemo(() => checkWebGL2(), []);
  if (!support.ok) return <WebGLMissing tool="Sunset" message={support.message} />;
  return <EngineDemo />;
}

function EngineDemo() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const store = useMemo(() => localQualityStore(), []);

  const [generatorIndex, setGeneratorIndex] = useState(0);
  const [seed, setSeed] = useState(() => randomSeed());
  const [effects, setEffects] = useState({ grain: true, vignette: false, blur: false });
  const [quality, setQuality] = useState<QualityRecord | null>(null);
  const [testing, setTesting] = useState(true);
  const [cssWidth, setCssWidth] = useState(0);
  const [redraw, setRedraw] = useState(0);
  const [note, setNote] = useState('');
  const [exporting, setExporting] = useState('');

  const level: QualityLevel = quality ? effectiveLevel(quality) : 'simple';
  const limits = qualityLimits(level);

  // Renderer and lost-context handling.
  useEffect(() => {
    const renderer = createRenderer(canvasRef.current!);
    rendererRef.current = renderer;
    const off = renderer.onContextChange((state) => {
      setNote(state === 'lost' ? 'Graphics context lost. Restoring…' : 'Graphics context restored and redrawn.');
      if (state === 'restored') setRedraw((n) => n + 1);
    });
    return () => {
      off();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Speed test on first visit; stored on this device afterwards.
  useEffect(() => {
    let cancelled = false;
    ensureQuality(store)
      .then((record) => !cancelled && setQuality(record))
      .finally(() => !cancelled && setTesting(false));
    return () => {
      cancelled = true;
    };
  }, [store]);

  // Preview size follows the page.
  useEffect(() => {
    const stage = stageRef.current!;
    const observer = new ResizeObserver(([entry]) => setCssWidth(entry.contentRect.width));
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const scene = useMemo(() => {
    const settings = testSettings.applyQuality({ ...testSettings.defaults(), ...effects }, level) as TestValues;
    return testScene(TEST_GENERATORS[generatorIndex], seed, settings);
  }, [generatorIndex, seed, effects, level]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || cssWidth === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, limits.previewPixelRatio);
    const longest = Math.min(limits.previewMaxSide, Math.round((cssWidth * ratio * RATIO.h) / RATIO.w));
    const { width, height } = sizeForRatio(RATIO, longest);
    const frame = requestAnimationFrame(() => renderer.render(scene, width, height));
    return () => cancelAnimationFrame(frame);
  }, [scene, cssWidth, limits.previewPixelRatio, limits.previewMaxSide, redraw]);

  async function runRetest() {
    setTesting(true);
    try {
      setQuality(await retest(store));
    } finally {
      setTesting(false);
    }
  }

  function chooseLevel(value: string) {
    if (!quality) return;
    setQuality(setOverride(store, quality, value === 'auto' ? null : (value as QualityLevel)));
  }

  async function exportPng() {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const { width, height } = sizeForRatio(RATIO, limits.maxExportSide);
    const start = performance.now();
    try {
      const pixels = await renderer.renderPixels(scene, width, height, {
        maxTilePixels: limits.tilePixels,
        onProgress: (done, total) => setExporting(`Drawing piece ${done} of ${total}…`),
      });
      setExporting('Saving PNG…');
      const blob = await encodeImage(pixels);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sunset-test-${width}x${height}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setExporting(`Exported ${width} × ${height} in ${((performance.now() - start) / 1000).toFixed(1)} s.`);
    } catch (error) {
      setExporting(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const busy = exporting.endsWith('…');

  return (
    <main className="sunset-demo">
      <header className="sunset-demo-head">
        <h1>Sunset</h1>
        <p>This tool is being built. Below is a live test of the drawing engine, not the finished gradients.</p>
      </header>

      <div className="sunset-stage" ref={stageRef}>
        <canvas ref={canvasRef} aria-label="Test gradient" />
      </div>

      <div className="sunset-controls">
        <label>
          Test type{' '}
          <select value={generatorIndex} onChange={(e) => setGeneratorIndex(Number(e.target.value))}>
            {TEST_GENERATORS.map((g, i) => (
              <option key={g.id} value={i}>
                {g.label.replace('Test: ', '')}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setSeed(randomSeed())}>
          New seed
        </button>
        <span className="sunset-quiet">Seed {seed}</span>
      </div>

      <div className="sunset-controls">
        {(['grain', 'vignette', 'blur'] as const).map((id) => (
          <label key={id}>
            <input type="checkbox" checked={effects[id]} onChange={(e) => setEffects({ ...effects, [id]: e.target.checked })} />{' '}
            {id[0].toUpperCase() + id.slice(1)}
          </label>
        ))}
      </div>

      <div className="sunset-controls">
        <label>
          Quality{' '}
          <select value={quality?.override ?? 'auto'} onChange={(e) => chooseLevel(e.target.value)} disabled={!quality}>
            <option value="auto">Automatic{quality ? ` (${quality.measured === 'full' ? 'Full' : 'Simple'})` : ''}</option>
            <option value="simple">Simple</option>
            <option value="full">Full</option>
          </select>
        </label>
        <button type="button" onClick={runRetest} disabled={testing}>
          {testing ? 'Testing speed…' : 'Re-test speed'}
        </button>
        {quality && (
          <span className="sunset-quiet">
            Speed score {quality.score}
            {quality.software ? ' (no graphics card in use)' : ''}
          </span>
        )}
      </div>

      <div className="sunset-controls">
        <button type="button" onClick={exportPng} disabled={busy}>
          Export PNG ({limits.maxExportSide} px)
        </button>
        <button type="button" onClick={() => rendererRef.current?.simulateContextLoss(1000) || setNote('This browser cannot simulate a graphics reset.')}>
          Test a graphics reset
        </button>
      </div>
      <p className="sunset-quiet" aria-live="polite">
        {exporting || note || ' '}
      </p>

      <a href="/">Back to Procedural Designs</a>
    </main>
  );
}
