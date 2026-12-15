'use client';

// The documents in the browser, shared by every SUNAT screen, one month at a time
// (docs/ESTRATEGIA-DE-CARGA.md): each month is kept in IndexedDB under its version (cajones.ts),
// so what the browser already has is painted at once, even after closing the tab, and only the
// months whose version changed travel. Asking the versions costs ~2 KB; a month never asked twice.
// It lives in the module (not in a component), so it survives navigations. Revalidates when the
// tab comes back after REVALIDATE_MS (stale-while-revalidate + revalidate-on-focus).
import { useSyncExternalStore } from 'react';
import { decodeDocs, limaDay, type Doc, type DocsSnapshot, type WireDocs } from '../../../modules/comprobantes/application/views.ts';
import { borrarCajon, cajones, guardarCajon, type Cajon } from '../_lib/cajones.ts';
import { DOCS_URL } from './docs-url.ts';

const REVALIDATE_MS = 5 * 60 * 1000;
const PREFIX = 'libro:';
/** Months asked at once: more slow each other down in the base. */
const AT_ONCE = 3;
/** Kept once every month arrived: a tab closed halfway must not come back showing part of the book as all of it. */
const WHOLE = 'libro-completo';

interface State {
    snapshot: DocsSnapshot | null;
    /** Every document of the current year, while the older months still travel (Resumen opens on it). */
    year: { year: string; docs: Doc[] } | null;
    error: string | null;
}

const EMPTY: State = { snapshot: null, year: null, error: null };
let state: State = EMPTY;
let checkedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();
/** The months there are, by month, each with its version. */
const months = new Map<string, { version: string; snapshot: DocsSnapshot }>();

function set(next: State) {
    state = next;
    listeners.forEach((l) => l());
}

/** All the months as one snapshot, as the screens have always read it. */
function publish() {
    const all = [...months.entries()].sort(([a], [b]) => b.localeCompare(a));
    set({
        snapshot: {
            docs: all.flatMap(([, m]) => m.snapshot.docs),
            lines: all.reduce((n, [, m]) => n + m.snapshot.lines, 0),
            readAt: all.reduce((t, [, m]) => (m.snapshot.readAt > t ? m.snapshot.readAt : t), ''),
            version: all.map(([k, m]) => `${k}:${m.version}`).join('|'),
        },
        year: null,
        error: null,
    });
}

/** Whether the whole book is in this tab. */
export const hasDocs = () => state.snapshot !== null;

/** The current year on its own, once none of its months is still to come. */
function publishYear(pending: Set<string>) {
    const year = limaDay().slice(0, 4);
    if (state.snapshot || state.year || [...pending].some((m) => m.startsWith(year))) return;
    const docs = [...months.entries()].filter(([m]) => m.startsWith(year)).flatMap(([, m]) => m.snapshot.docs);
    if (docs.length) set({ ...state, year: { year, docs } });
}

async function getJson<T>(url: string): Promise<T> {
    const r = await fetch(url, { credentials: 'include' });
    const body = (await r.json().catch(() => ({ error: `Error ${r.status}` }))) as T | { error: string };
    if (!r.ok || (body && typeof body === 'object' && 'error' in body)) throw new Error((body as { error?: string }).error || `Error ${r.status}`);
    return body as T;
}

/** Runs `work` over `items`, at most `n` at a time. */
async function pool<T>(items: T[], n: number, work: (x: T) => Promise<void>) {
    const queue = [...items];
    await Promise.all(
        Array.from({ length: Math.min(n, queue.length) }, async () => {
            for (let x = queue.shift(); x !== undefined; x = queue.shift()) await work(x);
        }),
    );
}

/** Starts the read if none is running; a revalidation keeps showing what there is meanwhile. */
export function loadDocs(): Promise<void> {
    if (inFlight) return inFlight;
    inFlight = (async () => {
        try {
            // What this browser already kept: on screen at once, before asking anything.
            if (!months.size) {
                const kept = await cajones<WireDocs>(PREFIX);
                for (const c of kept) months.set(c.key.slice(PREFIX.length), { version: c.version, snapshot: decodeDocs(c.data) });
                if (kept.length && (await cajones(WHOLE)).length) publish();
            }
            const { months: versions } = await getJson<{ months: Record<string, string> }>(DOCS_URL);
            checkedAt = Date.now();
            let changed = false;
            for (const m of [...months.keys()])
                if (!(m in versions)) {
                    months.delete(m);
                    void borrarCajon(PREFIX + m);
                    changed = true;
                }
            // The newest months first: they are the ones the screens open on.
            const stale = Object.keys(versions)
                .filter((m) => months.get(m)?.version !== versions[m])
                .sort((a, b) => b.localeCompare(a));
            const pending = new Set(stale);
            publishYear(pending);
            await pool(stale, AT_ONCE, async (m) => {
                const body = await getJson<{ version: string; wire: WireDocs }>(`/api/comprobantes/mes/${m}?v=${encodeURIComponent(versions[m])}`);
                months.set(m, { version: body.version, snapshot: decodeDocs(body.wire) });
                const cajon: Cajon<WireDocs> = { key: PREFIX + m, version: body.version, data: body.wire };
                void guardarCajon(cajon);
                changed = true;
                pending.delete(m);
                publishYear(pending);
            });
            if (changed || !state.snapshot) publish();
            void guardarCajon({ key: WHOLE, version: '1', data: true });
        } catch (e) {
            console.error('[docs] reading the documents failed', e);
            if (!state.snapshot) set({ ...EMPTY, error: e instanceof Error ? e.message : 'No se pudo conectar con el servidor.' });
        } finally {
            inFlight = null;
        }
    })();
    return inFlight;
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    if (!state.snapshot && !inFlight) void loadDocs();
    const onVisible = () => {
        if (document.visibilityState === 'visible' && Date.now() - checkedAt > REVALIDATE_MS) void loadDocs();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
        listeners.delete(listener);
        document.removeEventListener('visibilitychange', onVisible);
    };
}

/** The documents (null while the first read travels) and the error, if the first read failed. */
export function useDocs(): State {
    return useSyncExternalStore(
        subscribe,
        () => state,
        () => EMPTY,
    );
}
