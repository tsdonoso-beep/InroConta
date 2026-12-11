// A read kept in this server instance's memory, shared by concurrent requests. A failed read is
// not kept, so the next request tries again. What GetDocuments and GetSalesTax do by hand, for
// the reads that came after them.
//
// Without `watch`, the read is redone every `maxAgeMs`. With it (shared/supabase/table-versions.ts,
// 10/11/2026), the read is redone only when one of its tables was written, or after `capMs`; if
// the base cannot tell a version, it goes back to `maxAgeMs`. Asking costs ~1.5 KB of egress,
// redoing a read costs what the read costs (the folders, 4 MB).
import type { Result } from 'neverthrow';

/** The version of what a read comes from (undefined: cannot tell), and the most it is kept anyway (table-versions.ts `watching`). */
export interface Watch {
    version: () => Promise<string | undefined>;
    capMs: number;
    /** Where a read is kept under its version beyond this instance (persist.ts, `watchingAs`). */
    persist?: <T, E>(version: string, read: () => Promise<Result<T, E>>) => Promise<Result<T, E>>;
}

export function memoResult<T, E>(read: () => Promise<Result<T, E>>, maxAgeMs: number, watch?: Watch): (fresh?: boolean) => Promise<Result<T, E>> {
    let cached: { at: number; version?: string; value: Promise<Result<T, E>> } | null = null;

    const start = (version?: string) => {
        const value = (watch?.persist && version ? watch.persist(version, read) : read()).then(
            (r) => {
                if (r.isErr() && cached?.value === value) cached = null;
                return r;
            },
            (e: unknown) => {
                if (cached?.value === value) cached = null;
                throw e;
            },
        );
        cached = { at: Date.now(), version, value };
        return value;
    };

    return async (fresh = false) => {
        const c = cached;
        const age = c ? Date.now() - c.at : Infinity;
        if (c && !fresh && !watch && age <= maxAgeMs) return c.value;
        const version = watch ? await watch.version() : undefined;
        if (cached && cached !== c) return cached.value; // another request redid it meanwhile
        if (c && !fresh) {
            const limit = version === undefined ? maxAgeMs : (watch?.capMs ?? maxAgeMs);
            if (age <= limit && (version === undefined || version === c.version)) return c.value;
        }
        return start(version);
    };
}

/** The same, one entry per key (a folder, a RUC), with at most `max` entries kept. */
export function memoByKey<T, E>(read: (key: string) => Promise<Result<T, E>>, maxAgeMs: number, max = 500): (key: string) => Promise<Result<T, E>> {
    const cache = new Map<string, { at: number; value: Promise<Result<T, E>> }>();
    return (key) => {
        const hit = cache.get(key);
        if (hit && Date.now() - hit.at <= maxAgeMs) return hit.value;
        if (cache.size >= max) cache.delete(cache.keys().next().value as string);
        const value = read(key).then((r) => {
            if (r.isErr()) cache.delete(key);
            return r;
        });
        cache.set(key, { at: Date.now(), value });
        return value;
    };
}
