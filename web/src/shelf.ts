import type { Answer } from "./backend";
import type { Settings } from "./types";

/** What is kept when somebody asks for it. The profile and the password are not in it. */
export interface Kept {
  file: File;
  settings: Settings;
  /** Shown at once while Python starts. Missing if another version of the app wrote it. */
  report: Answer | null;
  savedOn: string;
}

export interface Shelf {
  read(): Promise<Kept | null>;
  write(kept: Kept): Promise<void>;
  remove(): Promise<void>;
}

const NAME = "strapsight";
const STORE = "export";
const KEY = "kept";

/** The address of this file changes with the interface, which may expect another report. */
const VERSION = import.meta.url;

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return done(request);
}

/** The database of the browser for this site, on this device. It exists only while needed. */
export const shelf: Shelf = {
  async read() {
    const known = await indexedDB.databases();
    if (!known.some(({ name }) => name === NAME)) return null;
    const database = await open();
    try {
      const kept = await done(database.transaction(STORE).objectStore(STORE).get(KEY));
      if (!kept) return null;
      const { version, ...rest } = kept;
      return version === VERSION ? rest : { ...rest, report: null };
    } finally {
      database.close();
    }
  },

  async write(kept) {
    // Ask the browser not to delete it when space runs low. It may refuse
    await navigator.storage?.persist?.().catch(() => false);
    const database = await open();
    try {
      const change = database.transaction(STORE, "readwrite");
      const written = new Promise<void>((resolve, reject) => {
        change.oncomplete = () => resolve();
        change.onabort = () => reject(change.error);
      });
      change.objectStore(STORE).put({ ...kept, version: VERSION }, KEY);
      await written;
    } finally {
      database.close();
    }
  },

  async remove() {
    await done(indexedDB.deleteDatabase(NAME));
  },
};
