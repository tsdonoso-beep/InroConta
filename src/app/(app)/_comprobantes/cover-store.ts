'use client';

// The cover of Resumen (api/comprobantes/portada) in the browser: asked once per tab, and only used
// while the documents travel. Once they are here, it asks the server to make today's: every month is
// in its cache by then, so the next person opens on fresh figures and the base is not read again.
import { useEffect, useSyncExternalStore } from 'react';
import { limaDay, type Cover } from '../../../modules/comprobantes/application/views.ts';
import { hasDocs, loadDocs } from './docs-store.ts';

const URL = '/api/comprobantes/portada';

let cover: Cover | null = null;
let started = false;
const listeners = new Set<() => void>();

async function start() {
    if (started) return;
    started = true;
    const asked = fetch(URL, { credentials: 'include' })
        .then(async (r) => {
            if (!r.ok) return;
            cover = ((await r.json()) as { cover: Cover | null }).cover;
            listeners.forEach((l) => l());
        })
        // Without it the screen waits for the documents, as always.
        .catch((e: unknown) => console.warn('[cover] not read', e));
    await Promise.all([asked, loadDocs()]);
    if (hasDocs() && cover?.day !== limaDay())
        await fetch(URL, { method: 'POST', credentials: 'include' }).catch((e: unknown) => console.warn('[cover] not made', e));
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The cover, or null while it is not here (or when `on` is false: only Resumen asks for it). */
export function useCover(on: boolean): Cover | null {
    useEffect(() => {
        if (on) void start();
    }, [on]);
    const value = useSyncExternalStore(
        subscribe,
        () => cover,
        () => null,
    );
    return on ? value : null;
}
