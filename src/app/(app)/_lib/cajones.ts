'use client';

// What the browser keeps between visits (docs/ESTRATEGIA-DE-CARGA.md): each «cajón» (a month of
// the book…) under its version, in IndexedDB, so the same version is never asked twice, not even
// after closing the tab. When IndexedDB is not there (a private window, blocked storage), every
// call answers as if it were empty and the app reads from the server as before.

export interface Cajon<T> {
    key: string;
    version: string;
    data: T;
}

const DB = 'inroconta';
const STORE = 'cajones';

let opened: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
    opened ??= new Promise((resolve) => {
        try {
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
    return opened;
}

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    return db().then(
        (d) =>
            new Promise<T | null>((resolve) => {
                if (!d) return resolve(null);
                try {
                    const req = work(d.transaction(STORE, mode).objectStore(STORE));
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => resolve(null);
                } catch {
                    resolve(null);
                }
            }),
    );
}

/** Every cajón whose key starts with `prefix`. */
export async function cajones<T>(prefix: string): Promise<Cajon<T>[]> {
    const range = IDBKeyRange.bound(prefix, `${prefix}￿`);
    return ((await run('readonly', (s) => s.getAll(range))) ?? []) as Cajon<T>[];
}

export function guardarCajon<T>(c: Cajon<T>): Promise<unknown> {
    return run('readwrite', (s) => s.put(c));
}

export function borrarCajon(key: string): Promise<unknown> {
    return run('readwrite', (s) => s.delete(key));
}
