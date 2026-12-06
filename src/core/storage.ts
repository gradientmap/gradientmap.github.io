/**
 * On-device storage (privacy rule 6). Everything is kept in the browser's IndexedDB on this device;
 * nothing is ever sent anywhere. Keys are prefixed with the tool id, for example "sunset:autosave".
 */
import { createStore, del, get, getMany, keys, set, type UseStore } from 'idb-keyval';

export interface KeyValueStorage {
  get(key: string): Promise<unknown>;
  getMany(keys: readonly string[]): Promise<unknown[]>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** All keys that start with the prefix. */
  keys(prefix: string): Promise<string[]>;
}

/** The site's one IndexedDB database. One database with one object store keeps idb-keyval simple. */
const DATABASE = 'procedural-designs';
const OBJECT_STORE = 'kv';

/** Storage in this browser on this device (IndexedDB). The database opens on first use. */
export function deviceStorage(): KeyValueStorage {
  let store: UseStore | undefined;
  const db = () => (store ??= createStore(DATABASE, OBJECT_STORE));
  return {
    get: (key) => get(key, db()),
    getMany: (list) => getMany([...list], db()),
    set: (key, value) => set(key, value, db()),
    delete: (key) => del(key, db()),
    keys: async (prefix) => (await keys(db())).filter((k): k is string => typeof k === 'string' && k.startsWith(prefix)),
  };
}

/** Storage held in memory only, copying values the way IndexedDB does. Used by tests. */
export function memoryStorage(): KeyValueStorage & { readonly data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  const read = (key: string) => (data.has(key) ? structuredClone(data.get(key)) : undefined);
  return {
    data,
    get: async (key) => read(key),
    getMany: async (list) => list.map(read),
    set: async (key, value) => {
      data.set(key, structuredClone(value));
    },
    delete: async (key) => {
      data.delete(key);
    },
    keys: async (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)),
  };
}
