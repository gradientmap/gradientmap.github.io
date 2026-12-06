import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react';
import { TOOLS, cardDots, type ToolEntry } from '../tools/registry.ts';
import { DEFAULT_ANGLE, drawFan, fanAngle, grainTileUrl, lightScale, nearestAngle, GRAIN_TILE } from './light.ts';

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
          {TOOLS.map((tool, index) => (
            <li key={tool.id} className="home-tool">
              {tool.status === 'live' && tool.path ? (
                <LiveCard tool={tool} path={tool.path} seed={index + 1} reducedMotion={reducedMotion} />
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

function LiveCard({
  tool,
  path,
  seed,
  reducedMotion,
}: {
  tool: ToolEntry;
  path: string;
  seed: number;
  reducedMotion: boolean;
}) {
  const fanRef = useRef<HTMLCanvasElement>(null);
  const tapTimer = useRef<number | undefined>(undefined);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [angle, setAngle] = useState(DEFAULT_ANGLE);
  const lit = hovered || focused || tapped;

  useEffect(() => {
    if (fanRef.current) drawFan(fanRef.current, tool.spectrum, seed);
  }, [tool.spectrum, seed]);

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

  /** The cursor is the light source: point the fan away from it. */
  const aim = (event: PointerEvent<HTMLAnchorElement>) => {
    if (reducedMotion) return;
    const box = event.currentTarget.getBoundingClientRect();
    const next = fanAngle(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2));
    setAngle((previous) => nearestAngle(previous, next));
  };

  const isMouse = (event: PointerEvent) => event.pointerType === 'mouse';

  const names = { name: `${tool.id}-name`, sub: `${tool.id}-sub`, desc: `${tool.id}-desc` };
  const fanStyle = { '--fan-angle': `${reducedMotion ? DEFAULT_ANGLE : angle}deg` } as CSSProperties;

  return (
    <div className={`tool-card-wrap${lit ? ' is-lit' : ''}`}>
      <canvas ref={fanRef} className="tool-fan" style={fanStyle} aria-hidden="true" />
      <a
        className="tool-card"
        href={path}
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
    </div>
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
