import { describe, expect, it } from 'vitest';
import { oklch } from './color.ts';
import { canRedo, canUndo, createDesignStore, HISTORY_LIMIT, isLocked, settingLock } from './store.ts';
import { demoFormat } from './testing/demo-format.ts';

const makeStore = (historyLimit?: number) => createDesignStore({ format: demoFormat, initial: demoFormat.create({ seed: 1 }), historyLimit });

describe('design store', () => {
  it('makes one undo step per change, with its label', () => {
    const store = makeStore();
    const { setSetting } = store.getState();
    setSetting('grainAmount', 0.5);
    setSetting('shape', 'conic');
    expect(store.getState().past.map((e) => e.label)).toEqual(['Grain amount', 'Shape']);
    store.getState().undo();
    expect(store.getState().design.settings.shape).toBe('linear');
    expect(store.getState().design.settings.grainAmount).toBe(0.5);
    store.getState().undo();
    expect(store.getState().design.settings.grainAmount).toBe(0.2);
    expect(canUndo(store.getState())).toBe(false);
    store.getState().redo();
    store.getState().redo();
    expect(store.getState().design.settings).toMatchObject({ grainAmount: 0.5, shape: 'conic' });
    expect(canRedo(store.getState())).toBe(false);
  });

  it('groups a whole drag into one undo step', () => {
    const store = makeStore();
    const s = store.getState();
    s.beginGesture('Grain amount');
    for (let step = 21; step <= 80; step++) store.getState().setSetting('grainAmount', step / 100);
    expect(store.getState().past).toHaveLength(0);
    store.getState().endGesture();
    expect(store.getState().past).toHaveLength(1);
    expect(store.getState().design.settings.grainAmount).toBeCloseTo(0.8);
    store.getState().undo();
    expect(store.getState().design.settings.grainAmount).toBe(0.2);
  });

  it('makes no step for a drag that ends where it started, or a value that did not change', () => {
    const store = makeStore();
    store.getState().beginGesture('Angle');
    store.getState().setSetting('angle', 120);
    store.getState().setSetting('angle', 90);
    store.getState().endGesture();
    store.getState().setSetting('angle', 90);
    store.getState().setSetting('background', oklch(0.2, 0.05, 280));
    expect(store.getState().past).toHaveLength(0);
  });

  it('closes an open gesture before undoing', () => {
    const store = makeStore();
    store.getState().beginGesture('Angle');
    store.getState().setSetting('angle', 10);
    store.getState().undo();
    expect(store.getState().gesture).toBeNull();
    expect(store.getState().design.settings.angle).toBe(90);
    expect(store.getState().future).toHaveLength(1);
  });

  it('clears redo after a new change', () => {
    const store = makeStore();
    store.getState().setSetting('angle', 10);
    store.getState().undo();
    store.getState().setSetting('angle', 20);
    expect(canRedo(store.getState())).toBe(false);
  });

  it(`keeps at most ${HISTORY_LIMIT} undo steps`, () => {
    const store = makeStore();
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) store.getState().setSetting('angle', i);
    expect(store.getState().past).toHaveLength(HISTORY_LIMIT);
    while (canUndo(store.getState())) store.getState().undo();
    expect(store.getState().design.settings.angle).toBe(20);
  });

  it('cleans values on the way in', () => {
    const store = makeStore();
    store.getState().setSetting('grainAmount', 7);
    expect(store.getState().design.settings.grainAmount).toBe(1);
    expect(() => store.getState().setSetting('nope' as 'angle', 1)).toThrow(/Unknown setting/);
  });

  it('resets a setting, a section and the whole design, each as one undoable step', () => {
    const store = makeStore();
    const s = store.getState();
    s.setSetting('grainAmount', 0.9);
    s.setSetting('grainSize', 3);
    s.setSetting('shape', 'radial');
    s.setRatio({ w: 9, h: 16 });
    s.setData('Palette', (data) => ({ palette: data.palette.slice(0, 1) }));

    s.resetSetting('grainAmount');
    expect(store.getState().design.settings).toMatchObject({ grainAmount: 0.2, grainSize: 3 });
    s.resetSection('grain');
    expect(store.getState().design.settings).toMatchObject({ grainSize: 1, shape: 'radial' });
    s.resetAll();
    const design = store.getState().design;
    expect(design.settings).toEqual(demoFormat.create().settings);
    expect(design.data).toEqual(demoFormat.create().data);
    expect(design.ratio).toEqual({ w: 9, h: 16 });
    expect(design.seed).toBe(1);
    expect(store.getState().past.slice(-3).map((e) => e.label)).toEqual(['Reset Grain amount', 'Reset Grain', 'Reset design']);

    s.undo();
    expect(store.getState().design.data.palette).toHaveLength(1);
    expect(store.getState().design.settings.shape).toBe('radial');
  });

  it('opens a design as an undoable step and loads one with fresh history', () => {
    const store = makeStore();
    const other = demoFormat.create({ seed: 99 });
    store.getState().open(other, 'Open library item');
    expect(store.getState().design).toBe(other);
    store.getState().undo();
    expect(store.getState().design.seed).toBe(1);
    store.getState().load(other, ['setting:angle']);
    expect(store.getState()).toMatchObject({ design: other, past: [], future: [], locks: ['setting:angle'] });
  });

  it('keeps locks outside undo history', () => {
    const store = makeStore();
    store.getState().setSetting('angle', 10);
    store.getState().toggleLock(settingLock('angle'));
    expect(isLocked(store.getState(), 'setting:angle')).toBe(true);
    store.getState().undo();
    expect(isLocked(store.getState(), 'setting:angle')).toBe(true);
    store.getState().toggleLock('setting:angle');
    expect(store.getState().locks).toEqual([]);
    store.getState().setLocks(['color:1', 'color:1', 'point:a']);
    expect(store.getState().locks).toEqual(['color:1', 'point:a']);
  });

  it('stores seeds as 32-bit whole numbers', () => {
    const store = makeStore();
    store.getState().setSeed(-1);
    expect(store.getState().design.seed).toBe(0xffffffff);
  });
});
