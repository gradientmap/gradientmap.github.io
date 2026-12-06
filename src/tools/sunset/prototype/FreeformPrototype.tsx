/**
 * Temporary Freeform blending prototype (step 1.1). Dev server only: /dev/freeform.html.
 * Shows the blending methods side by side with the same draggable points, so the owner can pick one
 * by eye before the real editor is built around it. Delete this folder once the choice is made.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { hexToOklch, oklchToHex } from '../../../core/color.ts';
import { checkWebGL2 } from '../../../core/render/gl.ts';
import { createRenderer, type Renderer } from '../../../core/render/renderer.ts';
import type { Generator, Scene } from '../../../core/render/types.ts';
import { BLEND_METHODS, freeformPrototypeSettings, type FreeformValues } from '../freeform/blend.ts';
import { MAX_POINTS, SPREAD_MAX, SPREAD_MIN, type FreeformData, type FreeformPoint } from '../freeform/points.ts';
import { recolor, seededPoints, TEST_PALETTES } from './layout.ts';

const RATIOS = [
  { label: '1:1', w: 1, h: 1 },
  { label: '4:5', w: 4, h: 5 },
  { label: '9:16', w: 9, h: 16 },
  { label: '16:9', w: 16, h: 9 },
] as const;

const DESCRIPTIONS: Record<string, string> = {
  'freeform-soft-cells': 'Each colour holds its own area; neighbours meet in soft edges.',
  'freeform-inverse-distance': 'Colours spread out from their points and run into each other.',
  'freeform-smooth-surface': 'One smooth, painted-looking surface through every colour.',
};

type Method = Generator<FreeformValues, FreeformData>;
const PREVIEW_MAX_SIDE = 2048;
const NARROW_QUERY = '(max-width: 760px)';

function fit(maxW: number, maxH: number, ratio: number) {
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { w: Math.max(1, Math.floor(w)), h: Math.max(1, Math.floor(h)) };
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const mq = matchMedia(NARROW_QUERY);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function FreeformPrototype() {
  const support = checkWebGL2();
  const narrow = useNarrow();
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [seed, setSeed] = useState(1);
  const [points, setPoints] = useState<FreeformPoint[]>(() => seededPoints(1, TEST_PALETTES[0]));
  const [softness, setSoftness] = useState(freeformPrototypeSettings.defaults().softness);
  const [ratioIndex, setRatioIndex] = useState(0);
  const [view, setView] = useState<string>(() => (matchMedia(NARROW_QUERY).matches ? BLEND_METHODS[0].id : 'all'));
  const [selectedId, setSelectedId] = useState<string | null>('p0');
  const [showPoints, setShowPoints] = useState(true);
  const [stageWidth, setStageWidth] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(window.innerHeight);
  const stageRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStageWidth(el.clientWidth));
    ro.observe(el);
    setStageWidth(el.clientWidth);
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, []);

  if (!support.ok) return <p className="ff-missing">{support.message}</p>;

  const ratio = RATIOS[ratioIndex];
  const methods = view === 'all' ? BLEND_METHODS : BLEND_METHODS.filter((m) => m.id === view);
  const columns = view === 'all' && !narrow ? 3 : 1;
  const gap = 16;
  const cellW = (stageWidth - gap * (columns - 1)) / columns;
  const maxH = narrow ? viewportHeight * 0.62 : viewportHeight - 150;
  const size = fit(cellW, maxH, ratio.w / ratio.h);
  const selected = points.find((p) => p.id === selectedId) ?? null;
  const palette = TEST_PALETTES[paletteIndex];

  const movePoint = (id: string, x: number, y: number) =>
    setPoints((list) => list.map((p) => (p.id === id ? { ...p, x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } : p)));
  const updateSelected = (change: Partial<FreeformPoint>) =>
    setPoints((list) => list.map((p) => (p.id === selectedId ? { ...p, ...change } : p)));

  const addPoint = () => {
    if (points.length >= MAX_POINTS) return;
    const used = new Set(points.map((p) => p.id));
    let n = 0;
    while (used.has(`p${n}`)) n++;
    const fresh = seededPoints(seed * 31 + points.length, palette, 1)[0];
    const point = { ...fresh, id: `p${n}`, color: hexToOklch(palette.colors[points.length % palette.colors.length])! };
    setPoints([...points, point]);
    setSelectedId(point.id);
  };
  const removeSelected = () => {
    if (!selected || points.length <= 2) return;
    setPoints(points.filter((p) => p.id !== selected.id));
    setSelectedId(null);
  };
  const shufflePoints = () => {
    const next = seed + 1;
    setSeed(next);
    setPoints(seededPoints(next, palette, points.length));
  };
  const choosePalette = (index: number) => {
    setPaletteIndex(index);
    setPoints(recolor(points, TEST_PALETTES[index]));
  };
  const reset = () => {
    setPaletteIndex(0);
    setSeed(1);
    setPoints(seededPoints(1, TEST_PALETTES[0]));
    setSoftness(freeformPrototypeSettings.defaults().softness);
    setSelectedId('p0');
  };

  return (
    <div className="ff-app">
      <aside className="ff-controls">
        <header>
          <h1>Freeform blending</h1>
          <p className="ff-note">Temporary prototype (dev server only). Drag the points and look for dents, bullseyes and hard seams.</p>
        </header>

        <Group label="Method">
          <div className="ff-chips">
            <Chip active={view === 'all'} onClick={() => setView('all')}>All three</Chip>
            {BLEND_METHODS.map((m) => (
              <Chip key={m.id} active={view === m.id} onClick={() => setView(m.id)}>{m.label}</Chip>
            ))}
          </div>
        </Group>

        <Group label="Ratio">
          <div className="ff-chips">
            {RATIOS.map((r, i) => (
              <Chip key={r.label} active={ratioIndex === i} onClick={() => setRatioIndex(i)}>{r.label}</Chip>
            ))}
          </div>
        </Group>

        <Group label={`Softness ${softness.toFixed(2)}`}>
          <input type="range" min={0} max={1} step={0.01} value={softness} aria-label="Softness" onChange={(e) => setSoftness(Number(e.target.value))} />
        </Group>

        <Group label="Palette">
          <div className="ff-chips">
            {TEST_PALETTES.map((p, i) => (
              <Chip key={p.name} active={paletteIndex === i} onClick={() => choosePalette(i)}>{p.name}</Chip>
            ))}
          </div>
        </Group>

        <Group label={`Points (${points.length})`}>
          <div className="ff-swatches">
            {points.map((p) => (
              <button
                key={p.id}
                type="button"
                className="ff-swatch"
                aria-pressed={p.id === selectedId}
                aria-label={`Select point ${oklchToHex(p.color)}`}
                style={{ background: oklchToHex(p.color) }}
                onClick={() => setSelectedId(p.id)}
              />
            ))}
          </div>
          <div className="ff-chips">
            <Chip onClick={addPoint} disabled={points.length >= MAX_POINTS}>Add</Chip>
            <Chip onClick={removeSelected} disabled={!selected || points.length <= 2}>Remove</Chip>
            <Chip onClick={shufflePoints}>Shuffle points</Chip>
            <Chip active={showPoints} onClick={() => setShowPoints(!showPoints)}>{showPoints ? 'Hide points' : 'Show points'}</Chip>
            <Chip onClick={reset}>Reset</Chip>
          </div>
        </Group>

        {selected && (
          <Group label="Selected point">
            <label className="ff-row">
              <span>Colour</span>
              <input type="color" value={oklchToHex(selected.color)} onChange={(e) => updateSelected({ color: hexToOklch(e.target.value)! })} />
              <code>{oklchToHex(selected.color)}</code>
            </label>
            <label className="ff-row">
              <span>Spread {selected.spread.toFixed(2)}</span>
              <input type="range" min={SPREAD_MIN} max={SPREAD_MAX} step={0.05} value={selected.spread} onChange={(e) => updateSelected({ spread: Number(e.target.value) })} />
            </label>
          </Group>
        )}
      </aside>

      <div className="ff-stage" ref={stageRef} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}>
        {stageWidth > 0 &&
          methods.map((m) => (
            <MethodView
              key={m.id}
              method={m}
              points={points}
              softness={softness}
              size={size}
              showPoints={showPoints}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onMove={movePoint}
            />
          ))}
      </div>
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="ff-group">
      <h2>{label}</h2>
      {children}
    </section>
  );
}

function Chip({ active, disabled, onClick, children }: { active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="ff-chip" aria-pressed={active} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

interface MethodViewProps {
  method: Method;
  points: readonly FreeformPoint[];
  softness: number;
  size: { w: number; h: number };
  showPoints: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
}

function MethodView({ method, points, softness, size, showPoints, selectedId, onSelect, onMove }: MethodViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const latest = useRef({ points, softness, size });
  latest.current = { points, softness, size };
  const frameRef = useRef(0);
  const [error, setError] = useState<string | null>(null);

  const draw = () => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      const { points: pts, softness: soft, size: s } = latest.current;
      const scale = Math.min(window.devicePixelRatio || 1, PREVIEW_MAX_SIDE / Math.max(s.w, s.h));
      const width = Math.max(1, Math.round(s.w * scale));
      const height = Math.max(1, Math.round(s.h * scale));
      const scene: Scene = {
        generator: method as Generator,
        input: { settings: { softness: soft }, data: { points: pts }, seed: 1 },
      };
      try {
        renderer.render(scene, width, height);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  };

  useEffect(() => {
    const renderer = createRenderer(canvasRef.current!);
    rendererRef.current = renderer;
    const off = renderer.onContextChange((state) => state === 'restored' && draw());
    draw();
    return () => {
      cancelAnimationFrame(frameRef.current);
      off();
      renderer.dispose();
      rendererRef.current = null;
    };
    // The renderer lives as long as the view; `draw` reads the latest props from a ref.
  }, [method]);

  useEffect(draw, [points, softness, size.w, size.h]);

  const startDrag = (id: string) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    onSelect(id);
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const rect = boxRef.current!.getBoundingClientRect();
      onMove(id, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  const nudge = (point: FreeformPoint) => (event: ReactKeyboardEvent) => {
    const step = event.shiftKey ? 0.05 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[event.key];
    if (!m) return;
    event.preventDefault();
    onMove(point.id, point.x + m[0], point.y + m[1]);
  };

  return (
    <figure className="ff-view">
      <div className="ff-canvas" ref={boxRef} style={{ width: size.w, height: size.h }}>
        <canvas ref={canvasRef} style={{ width: size.w, height: size.h }} />
        {showPoints &&
          points.map((p) => (
            <button
              key={p.id}
              type="button"
              className="ff-handle"
              aria-pressed={p.id === selectedId}
              aria-label={`Point ${oklchToHex(p.color)}; drag or use the arrow keys to move`}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, background: oklchToHex(p.color) }}
              onPointerDown={startDrag(p.id)}
              onKeyDown={nudge(p)}
              onFocus={() => onSelect(p.id)}
            />
          ))}
        {error && <p className="ff-error">{error}</p>}
      </div>
      <figcaption>
        <strong>{method.label}</strong> <span>{DESCRIPTIONS[method.id]}</span>
      </figcaption>
    </figure>
  );
}
