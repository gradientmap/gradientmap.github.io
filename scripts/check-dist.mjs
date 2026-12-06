// Runs after `vite build`. Fails the build if any page could reach outside the site.
// Checks every built HTML page for the exact Content Security Policy, inline scripts
// and outside links, and every CSS file for outside imports or fonts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CSP } from '../config/csp.ts';

const DIST = 'dist';
const problems = [];

function filesIn(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

const files = filesIn(DIST);
const pages = files.filter((f) => f.endsWith('.html'));
const styles = files.filter((f) => f.endsWith('.css'));
const outside = /(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\//i;

for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const name = relative(DIST, file);
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i);
  if (!meta) problems.push(`${name}: no Content Security Policy`);
  else if (meta[1] !== CSP) problems.push(`${name}: Content Security Policy differs from config/csp.ts`);
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push(`${name}: inline <script> (blocked by the policy)`);
  if (outside.test(html)) problems.push(`${name}: links to another site`);
}

for (const file of styles) {
  const css = readFileSync(file, 'utf8');
  if (/url\(\s*["']?(?:https?:)?\/\//i.test(css) || /@import\s+["']?(?:url\()?\s*["']?(?:https?:)?\/\//i.test(css)) {
    problems.push(`${relative(DIST, file)}: loads something from another site`);
  }
}

if (pages.length === 0) problems.push('no HTML pages found in dist/');

if (problems.length) {
  console.error('\nPrivacy check failed:\n  ' + problems.join('\n  ') + '\n');
  process.exit(1);
}
console.log(`Privacy check passed: ${pages.length} pages, ${styles.length} stylesheets.`);
