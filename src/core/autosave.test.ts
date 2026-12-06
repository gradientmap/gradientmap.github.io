import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOSAVE_DELAY_MS, autosaveKey, restoreAutosave, startAutosave } from './autosave.ts';
import { memoryStorage } from './storage.ts';
import { createDesignStore } from './store.ts';
import { DEMO_V1_JSON, demoFormat } from './testing/demo-format.ts';

describe('autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves shortly after changes, once for a burst of changes', async () => {
    const storage = memoryStorage();
    const setSpy = vi.spyOn(storage, 'set');
    const store = createDesignStore({ format: demoFormat, initial: demoFormat.create({ seed: 5 }) });
    const autosave = startAutosave(store, storage, { tool: 'demo' });

    for (let i = 0; i < 10; i++) store.getState().setSetting('angle', i);
    store.getState().toggleLock('setting:angle');
    expect(setSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(setSpy).toHaveBeenCalledTimes(1);

    const restored = await restoreAutosave(storage, demoFormat);
    expect(restored).toMatchObject({ kind: 'restored', locks: ['setting:angle'] });
    if (restored.kind === 'restored') expect(restored.design).toEqual(store.getState().design);
    await autosave.stop();
  });

  it('writes pending changes on flush and stop, and nothing after stop', async () => {
    const storage = memoryStorage();
    const store = createDesignStore({ format: demoFormat });
    const autosave = startAutosave(store, storage, { tool: 'demo' });
    store.getState().setSetting('angle', 33);
    await autosave.flush();
    expect(storage.data.has(autosaveKey('demo'))).toBe(true);

    store.getState().setSetting('angle', 44);
    await autosave.stop();
    store.getState().setSetting('angle', 55);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
    const restored = await restoreAutosave(storage, demoFormat);
    expect(restored.kind === 'restored' && restored.design.settings.angle).toBe(44);
  });

  it('does nothing when nothing changed', async () => {
    const storage = memoryStorage();
    const store = createDesignStore({ format: demoFormat });
    const autosave = startAutosave(store, storage, { tool: 'demo' });
    await autosave.stop();
    expect(storage.data.size).toBe(0);
    expect(await restoreAutosave(storage, demoFormat)).toEqual({ kind: 'empty' });
  });

  it('restores an autosave from an older version, upgraded', async () => {
    const storage = memoryStorage();
    await storage.set(autosaveKey('demo'), { design: JSON.parse(DEMO_V1_JSON), locks: ['setting:shape', 3] });
    const restored = await restoreAutosave(storage, demoFormat);
    expect(restored.kind).toBe('restored');
    if (restored.kind !== 'restored') return;
    expect(restored.design.version).toBe(3);
    expect(restored.design.settings.grainAmount).toBe(0.35);
    expect(restored.locks).toEqual(['setting:shape']);
  });

  it('reports an autosave it cannot open instead of crashing', async () => {
    const storage = memoryStorage();
    await storage.set(autosaveKey('demo'), { design: { tool: 'demo', version: 99 } });
    const restored = await restoreAutosave(storage, demoFormat);
    expect(restored.kind === 'failed' && restored.error.reason).toBe('newer-version');
    await storage.set(autosaveKey('demo'), 'garbage');
    expect((await restoreAutosave(storage, demoFormat)).kind).toBe('failed');
  });

  it('passes saving errors to onError and keeps going', async () => {
    const storage = memoryStorage();
    vi.spyOn(storage, 'set').mockRejectedValueOnce(new Error('storage full'));
    const onError = vi.fn();
    const store = createDesignStore({ format: demoFormat });
    const autosave = startAutosave(store, storage, { tool: 'demo', onError });
    store.getState().setSetting('angle', 1);
    await autosave.flush();
    expect(onError).toHaveBeenCalledOnce();
    store.getState().setSetting('angle', 2);
    await autosave.flush();
    expect(storage.data.has(autosaveKey('demo'))).toBe(true);
    await autosave.stop();
  });
});
