import { describe, expect, it } from 'vitest';
import {
  clampExportSide,
  effectiveLevel,
  ensureQuality,
  FULL_QUALITY_SCORE,
  levelForScore,
  localQualityStore,
  QUALITY_KEY,
  qualityLimits,
  retest,
  setOverride,
  type SpeedResult,
} from './quality.ts';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

const fast = async (): Promise<SpeedResult> => ({ score: 500, software: false, level: 'full' });
const slow = async (): Promise<SpeedResult> => ({ score: 10, software: false, level: 'simple' });

describe('quality limits', () => {
  it('caps exports at 2048 in Simple and 4096 in Full', () => {
    expect(qualityLimits('simple').maxExportSide).toBe(2048);
    expect(qualityLimits('full').maxExportSide).toBe(4096);
    expect(clampExportSide(4096, 'simple')).toBe(2048);
    expect(clampExportSide(5000, 'full')).toBe(4096);
    expect(clampExportSide(1080, 'simple')).toBe(1080);
  });

  it('chooses the level from the speed score; software rendering is always Simple', () => {
    expect(levelForScore(FULL_QUALITY_SCORE)).toBe('full');
    expect(levelForScore(FULL_QUALITY_SCORE - 1)).toBe('simple');
    expect(levelForScore(10000, true)).toBe('simple');
  });

  it('runs the speed test once and stores the result on the device', async () => {
    const storage = fakeStorage();
    const store = localQualityStore(storage);
    let runs = 0;
    const test = async () => {
      runs++;
      return fast();
    };
    const first = await ensureQuality(store, test);
    const second = await ensureQuality(store, test);
    expect(runs).toBe(1);
    expect(first).toEqual(second);
    expect(effectiveLevel(first)).toBe('full');
    expect(JSON.parse(storage.data.get(QUALITY_KEY)!).measured).toBe('full');
  });

  it('lets the user override the result, and keeps the override after a re-test', async () => {
    const store = localQualityStore(fakeStorage());
    const record = await ensureQuality(store, fast);
    const overridden = setOverride(store, record, 'simple');
    expect(effectiveLevel(overridden)).toBe('simple');
    const again = await retest(store, slow);
    expect(again.measured).toBe('simple');
    expect(again.override).toBe('simple');
    expect(effectiveLevel(setOverride(store, again, null))).toBe('simple');
    expect(store.load()!.override).toBeNull();
  });

  it('ignores damaged stored data and survives blocked storage', () => {
    const storage = fakeStorage();
    storage.data.set(QUALITY_KEY, '{not json');
    expect(localQualityStore(storage).load()).toBeNull();
    storage.data.set(QUALITY_KEY, JSON.stringify({ version: 1, measured: 'ultra', score: 3 }));
    expect(localQualityStore(storage).load()).toBeNull();
    const fail = () => {
      throw new Error('blocked');
    };
    const blocked = localQualityStore({ getItem: fail, setItem: fail });
    expect(blocked.load()).toBeNull();
    expect(() => blocked.save({ version: 1, measured: 'simple', score: 1, software: false, override: null })).not.toThrow();
  });
});
