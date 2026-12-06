/** The device's quality level for React: runs the speed test on the first visit, then reads the stored result. */
import { useEffect, useMemo, useState } from 'react';
import {
  effectiveLevel,
  ensureQuality,
  localQualityStore,
  retest,
  setOverride,
  type QualityLevel,
  type QualityRecord,
} from '../core/render/quality.ts';

export interface QualityState {
  readonly record: QualityRecord | null;
  /** Simple until the speed test has finished. */
  readonly level: QualityLevel;
  readonly testing: boolean;
  retest(): Promise<void>;
  /** null goes back to the measured level. */
  override(level: QualityLevel | null): void;
}

export function useQuality(): QualityState {
  const store = useMemo(() => localQualityStore(), []);
  const [record, setRecord] = useState<QualityRecord | null>(null);
  const [testing, setTesting] = useState(true);

  useEffect(() => {
    let cancelled = false;
    ensureQuality(store)
      .then((r) => !cancelled && setRecord(r))
      .catch(() => undefined)
      .finally(() => !cancelled && setTesting(false));
    return () => {
      cancelled = true;
    };
  }, [store]);

  return {
    record,
    level: record ? effectiveLevel(record) : 'simple',
    testing,
    async retest() {
      setTesting(true);
      try {
        setRecord(await retest(store));
      } finally {
        setTesting(false);
      }
    },
    override(level) {
      if (record) setRecord(setOverride(store, record, level));
    },
  };
}
