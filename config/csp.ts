/**
 * Content Security Policy for every page (see .claude/rules/privacy.md).
 *
 * GitHub Pages cannot send headers, so the policy goes into a <meta> tag that
 * vite.config.ts adds to every HTML page, in development and in the build.
 * Loosen a directive only as far as a feature truly needs, and test it.
 */
export const CSP_DIRECTIVES: Record<string, string> = {
  'default-src': "'self'",
  'script-src': "'self'",
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' blob: data:",
  'font-src': "'self'",
  'connect-src': "'self'",
  'worker-src': "'self' blob:",
  'object-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'none'",
};

export const CSP = Object.entries(CSP_DIRECTIVES)
  .map(([name, value]) => `${name} ${value}`)
  .join('; ');

export const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`;
