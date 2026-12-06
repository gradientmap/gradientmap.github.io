# Privacy rules

These are non-negotiable. If a task seems to need breaking one, stop and ask the owner.

1. **Nothing leaves the device.** There is no server and nothing is uploaded. Images people open (for palettes or colour picking) are processed in the browser only. Library items, history, autosave and links store the colours taken from an image, never the image itself.
2. **No outside connections at runtime.** No analytics, ads, trackers, cookies, CDNs, external fonts, scripts or images. Fonts are bundled through `@fontsource` packages; keep their licence notices. Sunset makes zero network requests.
3. **Lock it technically.** Every page has a Content Security Policy `<meta>` tag that only allows the site itself (GitHub Pages cannot set headers). Start from: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'`. Loosen it only as far as a feature truly needs, and test that the app works with it.
4. **Shareable links stay private.** Settings go after the `#` (never sent to the server), compressed and with a version number. Links never contain images or personal data.
5. **Clean exports.** Exported files carry no hidden data: no names, device, software, timestamps or location. If a recipe is ever embedded in a PNG, it holds gradient settings only and is a visible option, off by default.
6. **Storage stays on the device** (IndexedDB, localStorage). Backups are JSON files the user downloads and imports themselves.
7. **Homepage privacy note**, in these words: "Everything you make stays on your device. No cookies, no tracking. GitHub, which hosts this site, logs visitor IP addresses for security." Next to it: "Everything you export is yours."
8. **Few dependencies.** Ask the owner before adding any package and say why it is needed. Prefer well-known, maintained packages. Commit the lockfile; CI uses `npm ci`.
9. **Minimal deploy workflow.** Official GitHub actions only, permissions limited to `contents: read`, `pages: write`, `id-token: write`. No secrets.
10. **The repo is public.** Never commit personal details (real names, email addresses, file paths from the owner's computer, device details), secrets, or files from outside the project. Personal notes belong in `CLAUDE.local.md`, which is in `.gitignore`.
11. **Mockups are reference only.** Files in `docs/ui-draft/` load a Google Fonts link for preview purposes. Never ship them, serve them, or copy that link into the app.
12. **New kinds of features need a privacy review first.** Accounts, public galleries, comments, cloud saving or visitor statistics would bring other people's data in. Discuss with the owner before planning any of them.
