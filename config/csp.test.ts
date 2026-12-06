import { describe, expect, it } from 'vitest';
import { CSP, CSP_DIRECTIVES } from './csp.ts';

describe('Content Security Policy', () => {
  it('matches the policy in the privacy rules', () => {
    expect(CSP).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; " +
        "worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'",
    );
  });

  it('allows no outside hosts', () => {
    for (const value of Object.values(CSP_DIRECTIVES)) {
      expect(value).not.toMatch(/https?:|\*|\.[a-z]{2,}/i);
    }
  });

  it('never allows inline or evaluated scripts', () => {
    expect(CSP_DIRECTIVES['script-src']).not.toMatch(/unsafe-inline|unsafe-eval/);
  });
});
