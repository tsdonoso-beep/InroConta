'use client';

// What the Kardex screen remembers of its user in this browser (localStorage), so the comparison
// starts where they left it:
//   closedThrough  the last month they closed (yyyy-mm): «mes cerrado» means up to it. By default
//                  the month before today's, but on the 3rd October may still be open.
//   lastDownload   when their last kardex download was (the moment of the last Excel they
//                  uploaded, Lima «yyyy-mm-ddTHH:MM»): «desde mi última descarga» starts there.
// Only conveniences: without storage (private window) everything works with the defaults.
import { useSyncExternalStore } from 'react';

const KEYS = { closedThrough: 'kardex.cierre', lastDownload: 'kardex.ultimaDescarga' } as const;
type Key = keyof typeof KEYS;

const listeners = new Set<() => void>();
const read = (k: Key) => {
    try {
        return window.localStorage.getItem(KEYS[k]) ?? '';
    } catch {
        return '';
    }
};

export function remember(k: Key, value: string) {
    try {
        if (value) window.localStorage.setItem(KEYS[k], value);
        else window.localStorage.removeItem(KEYS[k]);
    } catch {
        // Without storage it is simply not remembered.
    }
    listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
};

/** The remembered value ('' on the server and when nothing is stored). */
export function useRemembered(k: Key): string {
    return useSyncExternalStore(
        subscribe,
        () => read(k),
        () => '',
    );
}
