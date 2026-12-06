import { describe, expect, it } from 'vitest';

/** Engine rule 11: shared code in src/core and src/ui never imports tool code from src/tools. */
const shared = import.meta.glob(['/src/core/**/*.{ts,tsx}', '/src/ui/**/*.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('shared code boundaries', () => {
  it('finds the shared files', () => {
    expect(Object.keys(shared).length).toBeGreaterThan(5);
  });

  it('never imports from src/tools', () => {
    const offenders = Object.entries(shared)
      .filter(([, source]) => /(?:from|import)\s*\(?\s*['"][^'"]*\/tools\//.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });
});
