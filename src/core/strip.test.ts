import { describe, expect, it } from 'vitest';
import { memoryStorage } from './storage.ts';
import { addToStrip, clearUnstarred, createHistoryStrip, findInStrip, loadStrip, stripKey, toggleStar } from './strip.ts';
import { DEMO_V1_JSON, demoFormat } from './testing/demo-format.ts';

const ids = () => {
  let n = 0;
  return () => `h${++n}`;
};
const design = (seed: number) => demoFormat.create({ seed });

describe('history strip', () => {
  it('adds designs at the end and never adds the same design twice', () => {
    const newId = ids();
    let strip = addToStrip([], [{ design: design(1), label: 'Before shuffle' }, { design: design(2), label: 'Shuffle' }], newId);
    strip = addToStrip(strip, [{ design: design(2), label: 'Before shuffle' }, { design: design(3), label: 'Shuffle' }], newId);
    expect(strip.map((e) => [e.id, e.design.seed, e.label])).toEqual([
      ['h1', 1, 'Before shuffle'],
      ['h2', 2, 'Shuffle'],
      ['h3', 3, 'Shuffle'],
    ]);
    expect(findInStrip(strip, design(3))?.id).toBe('h3');
  });

  it('drops the oldest unstarred items when full, and always keeps starred ones', () => {
    const newId = ids();
    let strip = addToStrip([], [1, 2, 3].map((s) => ({ design: design(s), label: 'x' })), newId, 3);
    strip = toggleStar(strip, 'h1');
    strip = addToStrip(strip, [4, 5].map((s) => ({ design: design(s), label: 'x' })), newId, 3);
    expect(strip.map((e) => e.design.seed)).toEqual([1, 3, 4, 5]);
    expect(strip[0].starred).toBe(true);
    expect(clearUnstarred(strip).map((e) => e.design.seed)).toEqual([1]);
    expect(toggleStar(strip, 'h1')[0].starred).toBe(false);
  });

  it('is kept on the device, and older designs in it are upgraded when it is read back', async () => {
    const storage = memoryStorage();
    await storage.set(stripKey('demo'), {
      entries: [
        { id: 'old', design: JSON.parse(DEMO_V1_JSON), label: 'Shuffle', starred: true },
        { id: 'broken', design: { tool: 'demo', version: 99 }, label: 'From the future', starred: false },
        { id: 'other', design: { tool: 'sunset', version: 1 }, label: 'Other tool', starred: false },
      ],
    });
    const entries = await loadStrip(storage, demoFormat);
    expect(entries.map((e) => e.id)).toEqual(['old']);
    expect(entries[0].design.version).toBe(demoFormat.version);
    expect(entries[0].design.settings.grainAmount).toBe(0.35);
    expect(entries[0].starred).toBe(true);
  });

  it('saves after changes, and keeps items added before the stored strip was read', async () => {
    const storage = memoryStorage();
    await storage.set(stripKey('demo'), { entries: [{ id: 'a', design: design(1), label: 'Shuffle', starred: false }] });
    const strip = createHistoryStrip({ storage, format: demoFormat, newId: ids(), delay: 0 });
    strip.getState().add([{ design: design(2), label: 'Shuffle' }]);
    await strip.load();
    expect(strip.getState().entries.map((e) => e.design.seed)).toEqual([1, 2]);
    strip.getState().toggleStar('a');
    await strip.flush();
    const stored = (await storage.get(stripKey('demo'))) as { entries: { id: string; starred: boolean; design: unknown }[] };
    expect(stored.entries.map((e) => [e.id, e.starred])).toEqual([
      ['a', true],
      ['h2', false],
    ]);
    // Designs only: no pictures or anything else are stored.
    expect(Object.keys(stored.entries[0]).sort()).toEqual(['design', 'id', 'label', 'starred']);
  });
});
