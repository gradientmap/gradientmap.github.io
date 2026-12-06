/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { CSP_META } from './config/csp.ts';

/** Adds the Content Security Policy right after the charset tag of every page. */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        const charset = /<meta charset="UTF-8" \/>/;
        if (!charset.test(html)) throw new Error(`${path}: needs <meta charset="UTF-8" /> for the CSP to follow`);
        return html.replace(charset, (tag) => `${tag}\n    ${CSP_META}`);
      },
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [contentSecurityPolicy()],
  build: {
    // No inline data: URLs for fonts or images; every file is served by the site itself.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        home: 'index.html',
        sunset: 'sunset/index.html',
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'config/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
