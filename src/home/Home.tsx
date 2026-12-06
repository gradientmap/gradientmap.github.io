import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react';
import { TOOLS, cardDots, type ToolEntry } from '../tools/registry.ts';
import { angleFromPoint, DEFAULT_POINT, grainTileUrl, lightScale, nearestAngle, spectrumArc, GRAIN_TILE } from './light.ts';

/** The Procedural Designs homepage in the "prism" style (docs/ui-spec.md, "Homepage"). */
export function Home() {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  return (
    <div className="home">
      <Grain />
      <div className="home-inner">
        <header className="home-header">
          <span className="home-name">Procedural Designs</span>
          <span className="home-by">by gradientmap</span>
        </header>

        <div className="home-intro">
          <h1 className="home-title">Light, split into tools for design.</h1>
          <p className="home-lead">
            Free generators for gradients, textures and motion. Shape them, shuffle them, export them, and drop them
            straight into your designs.
          </p>
        </div>

        <ul className="home-tools" aria-label="Tools">
          {TOOLS.map((tool) => (
            <li key={tool.id} className="home-tool">
              {tool.status === 'live' && tool.path ? (
                <LiveCard tool={tool} path={tool.path} reducedMotion={reducedMotion} />
              ) : (
                <LaterCard tool={tool} />
              )}
            </li>
          ))}
        </ul>

        <footer className="home-footer">
          <p className="home-privacy">
            Everything you make stays on your device. No cookies, no tracking. GitHub, which hosts this site, logs
            visitor IP addresses for security.
          </p>
          <p className="home-licence">
            <span className="home-yours">Everything you export is yours.</span>
            <br />
            Code under the PolyForm Shield licence.
          </p>
        </footer>
      </div>
      <CursorLight />
    </div>
  );
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Width and height of the cursor light in CSS pixels (matches .home-cursor-light). */
const CURSOR_LIGHT_SIZE = 320;

/**
 * The cursor is a light: a bright white circle that follows the mouse everywhere on the page.
 * On touch screens it shows under the finger while it is down. Moved directly (no React re-render)
 * once per frame at most.
 */
function CursorLight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const light = ref.current;
    if (!light) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const place = () => {
      frame = 0;
      light.style.transform = `translate3d(${x - CURSOR_LIGHT_SIZE / 2}px, ${y - CURSOR_LIGHT_SIZE / 2}px, 0)`;
    };
    const show = (event: globalThis.PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!light.classList.contains('is-on')) {
        // Appearing: jump straight to the pointer instead of fading in somewhere else.
        cancelAnimationFrame(frame);
        place();
        light.classList.add('is-on');
      } else if (!frame) {
        frame = requestAnimationFrame(place);
      }
    };
    const hide = () => light.classList.remove('is-on');
    const onMove = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'mouse' || event.buttons !== 0) show(event);
    };
    const onUp = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== 'mouse') hide();
    };
    // The mouse left the window.
    const onOut = (event: globalThis.PointerEvent) => {
      if (!event.relatedTarget) hide();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', show, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', hide);
    document.addEventListener('pointerout', onOut);
    window.addEventListener('blur', hide);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', show);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', hide);
      document.removeEventListener('pointerout', onOut);
      window.removeEventListener('blur', hide);
    };
  }, []);
  return <div ref={ref} className="home-cursor-light" aria-hidden="true" />;
}

/** Fine film grain over the whole background, from a small tile drawn once. */
function Grain() {
  const [style, setStyle] = useState<CSSProperties>();
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    void grainTileUrl().then((made) => {
      url = made;
      if (cancelled && made) URL.revokeObjectURL(made);
      else if (made) setStyle({ backgroundImage: `url(${made})`, backgroundSize: `${GRAIN_TILE / lightScale()}px` });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return <div className="home-grain" style={style} aria-hidden="true" />;
}

/** How long the light stays after a tap that did not open the tool (a long press, say). */
const TAP_LIGHT_MS = 900;

/** Card size used to aim the light before a card has been measured (matches home.css). */
const NOMINAL_CARD = { width: 340, height: 220 };

const DEFAULT_ANGLE = angleFromPoint(DEFAULT_POINT.x, DEFAULT_POINT.y, NOMINAL_CARD.width, NOMINAL_CARD.height);

/**
 * A live tool. The cursor is a white light on the glass; on the far side the tool's spectrum shows on
 * the card's thin edge, with a faint shine just inside it.
 */
function LiveCard({ tool, path, reducedMotion }: { tool: ToolEntry; path: string; reducedMotion: boolean }) {
  const tapTimer = useRef<number | undefined>(undefined);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [light, setLight] = useState({ x: DEFAULT_POINT.x, y: DEFAULT_POINT.y, angle: DEFAULT_ANGLE });
  const lit = hovered || focused || tapped;
  const arc = useMemo(() => spectrumArc(tool.spectrum), [tool.spectrum]);

  useEffect(() => {
    // Coming back with the Back button can restore the page as it was left: start dark again.
    const reset = () => {
      setHovered(false);
      setTapped(false);
    };
    window.addEventListener('pageshow', reset);
    return () => {
      window.removeEventListener('pageshow', reset);
      window.clearTimeout(tapTimer.current);
    };
  }, []);

  /** Moves the white light to the pointer; the colour goes to the opposite edge. */
  const aim = (event: PointerEvent<HTMLAnchorElement>) => {
    if (reducedMotion) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    const next = angleFromPoint(x, y, box.width, box.height);
    setLight((previous) => ({ x, y, angle: nearestAngle(previous.angle, next) }));
  };

  const isMouse = (event: PointerEvent) => event.pointerType === 'mouse';

  const names = { name: `${tool.id}-name`, sub: `${tool.id}-sub`, desc: `${tool.id}-desc` };
  const shown = reducedMotion ? { ...DEFAULT_POINT, angle: DEFAULT_ANGLE } : light;
  const lightStyle = {
    '--light-x': `${shown.x * 100}%`,
    '--light-y': `${shown.y * 100}%`,
    '--light-angle': `${shown.angle}deg`,
    '--spectrum-arc': arc,
  } as CSSProperties;

  return (
    <a
      className={`tool-card is-glass${lit ? ' is-lit' : ''}`}
      href={path}
      style={lightStyle}
      aria-labelledby={names.name}
      aria-describedby={`${names.sub} ${names.desc}`}
      onPointerEnter={(e) => {
        if (!isMouse(e)) return;
        aim(e);
        setHovered(true);
      }}
      onPointerMove={(e) => {
        if (isMouse(e)) aim(e);
      }}
      onPointerLeave={(e) => {
        if (isMouse(e)) setHovered(false);
      }}
      onPointerDown={(e) => {
        if (isMouse(e)) return;
        window.clearTimeout(tapTimer.current);
        aim(e);
        setTapped(true);
      }}
      onPointerUp={(e) => {
        if (isMouse(e)) return;
        window.clearTimeout(tapTimer.current);
        tapTimer.current = window.setTimeout(() => setTapped(false), TAP_LIGHT_MS);
      }}
      onPointerCancel={() => setTapped(false)}
      onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <span className="tool-shine" aria-hidden="true" />
      <span className="tool-edge" aria-hidden="true" />
      <Dots colours={cardDots(tool)} />
      <h2 className="tool-name" id={names.name}>
        {tool.name}
      </h2>
      <span className="tool-sub" id={names.sub}>
        {tool.subtitle}
      </span>
      <span className="tool-desc" id={names.desc}>
        {tool.description}
      </span>
      <span className="tool-open">
        Open {tool.name} <span aria-hidden="true">→</span>
      </span>
    </a>
  );
}

function LaterCard({ tool }: { tool: ToolEntry }) {
  return (
    <div className="tool-card is-later">
      <Dots colours={[]} />
      <h2 className="tool-name">{tool.name}</h2>
      <span className="tool-sub">{tool.subtitle}</span>
      <span className="tool-desc">{tool.description}</span>
    </div>
  );
}

/** Three dots in the tool's colours; plain grey dots while a tool has no colours yet. */
function Dots({ colours }: { colours: readonly string[] }) {
  return (
    <span className="tool-dots" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="tool-dot" style={colours[i] ? { background: colours[i] } : undefined} />
      ))}
    </span>
  );
}
