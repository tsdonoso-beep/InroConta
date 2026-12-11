'use client';

// Level 1 of the loading order (docs/ESTRATEGIA-DE-CARGA.md): once the documents of the screen are
// here and the browser has nothing to do, the first view of the other sections, so moving to one
// does not wait. Only what a section shows on entering — never what appears after a click (a
// folder's detail, an invoice's lines) — and only the lighter lists: Kardex (~5 MB) and Precios read
// theirs when opened. One after the other, lightest first (at once they slow each other down), and
// none on a connection that asks to save data or while the tab is hidden. The server keeps each
// one in its data cache, so this costs Supabase nothing until the data changes.
import { useEffect } from 'react';
import { loadDocs } from '../_comprobantes/docs-store.ts';
import { changesStore, detractionsStore, foldersStore, noOcStore, retentionsStore, rucStore } from '../_lib/stores.ts';

const FIRST_VIEWS = [changesStore, retentionsStore, detractionsStore, noOcStore, rucStore, foldersStore];

const idle = (fn: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 1500));

export function FirstViews() {
    useEffect(() => {
        const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (saveData) return;
        let live = true;
        const next = (i: number) => {
            if (!live || i >= FIRST_VIEWS.length) return;
            if (document.visibilityState === 'hidden') {
                const go = () => {
                    document.removeEventListener('visibilitychange', go);
                    idle(() => next(i));
                };
                document.addEventListener('visibilitychange', go);
                return;
            }
            void FIRST_VIEWS[i].warm().then(() => idle(() => next(i + 1)));
        };
        void loadDocs().then(() => idle(() => next(0)));
        return () => {
            live = false;
        };
    }, []);
    return null;
}
