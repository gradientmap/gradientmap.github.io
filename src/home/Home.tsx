/** Placeholder homepage. The full "prism" homepage is build step 0.5. */
export function Home() {
  return (
    <div className="home">
      <main className="home-main">
        <p className="home-eyebrow">Procedural Designs</p>
        <p className="home-by">by gradientmap</p>
        <h1 className="home-title">Light, split into tools for design.</h1>
        <p className="home-lead">
          Free generators for gradients, textures and motion. Shape them, shuffle them, export them, and drop them
          straight into your designs.
        </p>
        <a className="home-card" href="/sunset/">
          <span className="home-card-name">Sunset</span>
          <span className="home-card-sub">Gradients and motion gradients · being built</span>
        </a>
      </main>
      <footer className="home-footer">
        <p>
          Everything you make stays on your device. No cookies, no tracking. GitHub, which hosts this site, logs
          visitor IP addresses for security.
        </p>
        <p>Everything you export is yours. Code under the PolyForm Shield licence.</p>
      </footer>
    </div>
  );
}
