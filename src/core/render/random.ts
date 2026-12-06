/**
 * Seeded random numbers for the CPU side (engine rule 6). The same seed always gives the same numbers,
 * on every device and in every browser, because only 32-bit integer maths is used.
 *
 * Changing anything in this file changes every saved design's look. The tests pin known values.
 */

/** mulberry32: a small, fast 32-bit generator. Returns numbers from 0 (included) to 1 (not included). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a text, as a 32-bit unsigned whole number. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mixes the bits of a 32-bit number thoroughly (the "lowbias32" finaliser). */
export function mix32(x: number): number {
  x = x >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/**
 * A separate seed for one purpose, for example `deriveSeed(design.seed, 'blobs')`. Each purpose gets its
 * own stream of numbers, so adding randomness for one thing never changes another.
 */
export function deriveSeed(seed: number, purpose: string): number {
  return mix32((seed >>> 0) ^ mix32(hashString(purpose)));
}

export interface Random {
  /** 0 (included) to 1 (not included). */
  next(): number;
  /** A number from min (included) to max (not included). */
  range(min: number, max: number): number;
  /** A whole number from min to max, both included. */
  int(min: number, max: number): number;
  /** One item of a list that is not empty. */
  pick<T>(items: readonly T[]): T;
  /** True with the given chance (0–1). */
  chance(probability: number): boolean;
  /** A new 32-bit seed, for handing to another generator or shader. */
  seed(): number;
}

export function createRandom(seed: number): Random {
  const next = mulberry32(seed);
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => {
      if (items.length === 0) throw new Error('pick needs at least one item');
      return items[Math.floor(next() * items.length)];
    },
    chance: (probability) => next() < probability,
    seed: () => Math.floor(next() * 4294967296) >>> 0,
  };
}
