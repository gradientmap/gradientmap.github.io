import { describe, expect, it } from 'vitest';
import { hexToOklch, oklch } from './color.ts';
import { BACKUP_KIND, cleanName, createLibrary } from './library.ts';
import { memoryStorage } from './storage.ts';
import { DEMO_V1_JSON, demoFormat } from './testing/demo-format.ts';

function setup() {
  const storage = memoryStorage();
  let time = 1000;
  let n = 0;
  const preset = { id: 'preset-dusk', name: 'Dusk', design: demoFormat.create({ seed: 10 }) };
  const library = createLibrary({
    storage,
    format: demoFormat,
    presets: [preset],
    now: () => (time += 1000),
    newId: () => `id-${++n}`,
  });
  return { storage, library, preset };
}

describe('library', () => {
  it('saves, lists newest first, renames, duplicates and removes designs', async () => {
    const { library } = setup();
    const a = await library.save('  First   design ', demoFormat.create({ seed: 1 }));
    const b = await library.save('', demoFormat.create({ seed: 2 }));
    expect(a.name).toBe('First design');
    expect(b.name).toBe('Untitled');
    expect((await library.list()).items.map((i) => i.id)).toEqual([b.id, a.id]);

    const renamed = await library.rename(a.id, 'Sunset glow');
    expect(renamed).toMatchObject({ name: 'Sunset glow', created: a.created });
    expect(renamed.updated).toBeGreaterThan(a.updated);
    expect((await library.list()).items[0].id).toBe(a.id);

    const copy = await library.duplicate(a.id);
    expect(copy).toMatchObject({ name: 'Sunset glow copy', builtIn: false });
    expect(copy.design).toEqual(a.design);

    const changed = { ...a.design, seed: 77 };
    expect((await library.overwrite(a.id, changed)).design.seed).toBe(77);

    await library.remove(b.id);
    expect(await library.get(b.id)).toBeUndefined();
    expect((await library.list()).items).toHaveLength(2);
  });

  it('keeps built-in presets read-only but lets you duplicate them', async () => {
    const { library, preset } = setup();
    expect(library.presets).toEqual([{ ...preset, created: 0, updated: 0, builtIn: true }]);
    expect((await library.get('preset-dusk'))?.builtIn).toBe(true);
    await expect(library.rename('preset-dusk', 'x')).rejects.toThrow(/Duplicate/);
    await expect(library.remove('preset-dusk')).rejects.toThrow(/Duplicate/);
    await expect(library.overwrite('preset-dusk', preset.design)).rejects.toThrow(/Duplicate/);
    const copy = await library.duplicate('preset-dusk');
    expect(copy).toMatchObject({ name: 'Dusk copy', builtIn: false });
    expect((await library.list()).items).toHaveLength(1);
  });

  it('opens items saved by an older version, upgraded (upgrade test)', async () => {
    const { storage, library } = setup();
    await storage.set('demo:design:old-one', { id: 'old-one', name: 'From v1', created: 5, updated: 5, design: JSON.parse(DEMO_V1_JSON) });
    const item = await library.get('old-one');
    expect(item?.design.version).toBe(3);
    expect(item?.design.settings.grainAmount).toBe(0.35);
    expect((await library.list()).items.map((i) => i.name)).toEqual(['From v1']);
  });

  it('lists items it cannot open separately, so they can still be deleted', async () => {
    const { storage, library } = setup();
    await storage.set('demo:design:future', { id: 'future', name: 'Too new', created: 1, updated: 1, design: { tool: 'demo', version: 50 } });
    const { items, unreadable } = await library.list();
    expect(items).toEqual([]);
    expect(unreadable.map((u) => [u.name, u.error.reason])).toEqual([['Too new', 'newer-version']]);
    await library.remove('future');
    expect((await library.list()).unreadable).toEqual([]);
  });

  it('saves, renames and removes palettes', async () => {
    const { library } = setup();
    const p = await library.savePalette('Warm', [hexToOklch('#ff7a59')!, oklch(0.5, 0.1, 400)]);
    expect(p.colors[1].h).toBe(40);
    await library.renamePalette(p.id, 'Warm sunset');
    expect((await library.listPalettes()).map((x) => x.name)).toEqual(['Warm sunset']);
    await library.removePalette(p.id);
    expect(await library.listPalettes()).toEqual([]);
    await expect(library.savePalette('Bad', [{ l: 1 } as never])).rejects.toThrow(/OKLCH/);
  });

  it('exports a backup and imports it elsewhere, merging by id', async () => {
    const source = setup();
    const kept = await source.library.save('Kept', demoFormat.create({ seed: 1 }));
    await source.library.savePalette('Cool', [oklch(0.6, 0.1, 230)]);
    const backup = JSON.parse(JSON.stringify(await source.library.exportBackup()));
    expect(backup).toMatchObject({ kind: BACKUP_KIND, version: 1, tool: 'demo' });
    expect(backup.designs).toHaveLength(1);

    const target = setup();
    expect(await target.library.importBackup(backup)).toEqual({ added: 2, updated: 0, unchanged: 0, skipped: 0 });
    expect((await target.library.get(kept.id))?.design).toEqual(kept.design);
    expect(await target.library.importBackup(backup)).toEqual({ added: 0, updated: 0, unchanged: 2, skipped: 0 });

    const newer = { ...backup, designs: [{ ...backup.designs[0], name: 'Kept v2', updated: 10 ** 12 }], palettes: [] };
    expect(await target.library.importBackup(newer)).toEqual({ added: 0, updated: 1, unchanged: 0, skipped: 0 });
    expect((await target.library.get(kept.id))?.name).toBe('Kept v2');
  });

  it('upgrades old designs on import and skips broken ones', async () => {
    const { library } = setup();
    const report = await library.importBackup({
      kind: BACKUP_KIND,
      version: 1,
      tool: 'demo',
      designs: [
        { id: 'v1', name: 'Old', created: 1, updated: 1, design: JSON.parse(DEMO_V1_JSON) },
        { id: 'bad', name: 'Bad', created: 1, updated: 1, design: { tool: 'demo' } },
        { id: 'has spaces', name: 'Bad id', design: {} },
        { id: 'preset-dusk', name: 'Clash', created: 1, updated: 1, design: demoFormat.create() },
      ],
      palettes: [{ id: 'p', name: 'P', colors: ['#fff'] }],
    });
    expect(report).toEqual({ added: 2, updated: 0, unchanged: 0, skipped: 3 });
    expect((await library.get('v1'))?.design.version).toBe(3);
    expect((await library.get('preset-dusk'))?.builtIn).toBe(true);
    expect((await library.list()).items.map((i) => i.name).sort()).toEqual(['Clash', 'Old']);
  });

  it('refuses files that are not backups for this tool', async () => {
    const { library } = setup();
    await expect(library.importBackup({ hello: 1 })).rejects.toThrow(/not a Procedural Designs backup/);
    await expect(library.importBackup({ kind: BACKUP_KIND, version: 2, tool: 'demo' })).rejects.toThrow(/newer version/);
    await expect(library.importBackup({ kind: BACKUP_KIND, version: 1, tool: 'other' })).rejects.toThrow(/another tool/);
  });

  it('cleans names', () => {
    expect(cleanName('  a \n b  ')).toBe('a b');
    expect(cleanName('x'.repeat(200))).toHaveLength(80);
    expect(cleanName('   ')).toBe('Untitled');
  });
});
