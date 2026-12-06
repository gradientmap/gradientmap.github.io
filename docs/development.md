# Development notes

For the owner and anyone working on the code. The README is for people using the tools; everything about building lives here.

## What you need

- **Node.js 24** (includes npm) and **Git**.
- A terminal in the project folder. In the Claude desktop app, Claude runs these commands for you.

## First time on a new computer

```
npm ci
```

This installs the exact package versions recorded in `package-lock.json`.

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the dev server at http://localhost:5173/ . Pages reload when files change. |
| `npm run dev -- --host` | Same, but also reachable from your phone on the same Wi-Fi. Use the "Network" address it prints. |
| `npm test` | Runs the tests once. |
| `npm run build` | Type-checks, builds the site into `dist/`, then runs the privacy check. |
| `npm run preview` | Serves the built `dist/` folder at http://localhost:4173/ , like the live site. |

## Pages

The site is a multi-page Vite build. Each page has its own HTML file and entry script:

| Address | HTML | Entry |
| --- | --- | --- |
| `/` | `index.html` | `src/home/main.tsx` |
| `/sunset/` | `sunset/index.html` | `src/tools/sunset/main.tsx` |

A new tool gets a new folder with an `index.html`, an entry in `build.rollupOptions.input` in `vite.config.ts`, and its code in `src/tools/<tool>/`.

## Privacy lock (Content Security Policy)

- The policy is defined once, in `config/csp.ts`. A small plugin in `vite.config.ts` adds it as a `<meta>` tag to every page, in the dev server and in the build, so the dev server already behaves like the live site. Every HTML page must contain `<meta charset="UTF-8" />`; the policy goes right after it.
- `scripts/check-dist.mjs` runs at the end of every build. It fails the build if a page is missing the exact policy, has an inline script, or links to another site, or if a stylesheet loads anything from another site.
- `build.assetsInlineLimit` is 0 so fonts are never turned into `data:` URLs (the policy only allows fonts from the site itself).
- The React fast-refresh plugin is deliberately not used: it needs an inline script, which the policy blocks. Pages reload fully on change instead.

## Fonts

Inter comes from `@fontsource/inter` and is bundled with the site. Its licence is kept at `public/licenses/Inter-OFL.txt` and published at `/licenses/Inter-OFL.txt`. If the font package is updated, copy its `LICENSE` file there again.

## Deploying

- Pushing to the `main` branch on GitHub runs `.github/workflows/deploy.yml`: install, tests, build (with privacy check), then publish to GitHub Pages. If any step fails, nothing is published.
- Progress and errors are on the repository's **Actions** tab.
- The live site is https://gradientmap.github.io/ . After a deploy it can take a minute to update; a hard refresh (Ctrl+F5) helps.

### One-time GitHub setup (already done once per repository)

1. On github.com open the repository, then **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.

### Keeping your email private in commits

The repository is public and every commit shows the author's email. This project sets its own commit email to the GitHub "noreply" address:

```
git config user.email "<id>+<username>@users.noreply.github.com"
```

Find your own noreply address on github.com under **Settings → Emails** ("Keep my email addresses private"). Turning on "Block command line pushes that expose my email" there adds a safety net.

## Shared engine (`src/core`)

The parts every tool builds on. `src/core` and `src/ui` never import from `src/tools/` (a test checks this).

| File | What it does |
| --- | --- |
| `color.ts` | OKLCH colours, hex in and out (always round-trips exactly), pulling out-of-range colours back into sRGB. |
| `settings.ts` | The settings definition. A tool declares each setting once with `number`, `choice`, `toggle` or `color` inside `defineSettings`. Defaults, clean-up of stored values, quality limits and visibility all come from it. |
| `design.ts` | The versioned design format: `defineDesignFormat` with the tool's settings, its data and its upgrade steps. `parse` upgrades and checks any stored design. |
| `store.ts` | `createDesignStore`: a Zustand store with undo and redo (100 steps), gestures that group a drag into one step, resets, and locks (kept outside undo). |
| `storage.ts` | On-device storage in IndexedDB (database `procedural-designs`, keys start with the tool id). `memoryStorage` is the stand-in used by tests. |
| `autosave.ts` | Saves the current design and locks shortly after each change and when the page is hidden; `restoreAutosave` brings it back on open. |
| `library.ts` | Named designs, built-in presets (read-only), saved palettes, and backup export and import (merges by id, newer wins). |

### Changing what a design stores

Users' autosaves, library items and backups hold older designs, so every change to the stored shape needs an upgrade step:

1. Raise `version` in the tool's `defineDesignFormat`.
2. Add an upgrade step keyed by the old version, for example `upgrades: { 3: (doc) => ({ ...doc, settings: { ...renamed } }) }`. It receives a copy of the stored JSON and returns it in the new shape.
3. Add a test that opens a stored document from the old version, written out as JSON (see `src/core/testing/demo-format.ts` and `design.test.ts`).

Missing settings get their default when a design is read, so the step for a newly added setting can return the document unchanged; it still gets a version and a test, as the engine rules say. Renaming or removing a setting must move or convert its value in the step, because settings with unknown ids are dropped when a design is read.

## Tests

Vitest runs every `*.test.ts` file in `src/`, `config/` and `scripts/`. The tests that must exist are listed in `.claude/rules/engine.md`. `src/core/testing/demo-format.ts` is a small made-up tool used only by the core tests.
