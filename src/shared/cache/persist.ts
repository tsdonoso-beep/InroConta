// What a read gave under a version, kept in Next's data cache: on Vercel it is shared by every
// server instance and survives cold starts and deploys, so a new instance takes it from there
// instead of reading Supabase again (docs/ESTRATEGIA-DE-CARGA.md, 02/12/2026). The memory of one
// instance (memo.ts) is lost on every cold start; this is not.
//
// Only a good answer is kept (an error is thrown out of the cache, never stored). It is kept
// gzipped (base64): an entry may weigh at most 2 MB, and the book's products (2.4 MB) or the
// whole kardex (~16 MB) fit like that. One that still does not just goes on as before. Outside a request (tests,
// scripts) the cache is not there and the read runs as is.
import 'server-only';
import { ok, type Result } from 'neverthrow';
import { unstable_cache } from 'next/cache';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Vercel keeps no entry over 2 MB (and Next logs an error trying): bigger answers skip the cache. */
const MAX_BYTES = 1.9 * 1024 * 1024;
/** Name + version whose answer was too big: not offered to the cache again in this instance. */
const tooBig = new Set<string>();

/** The code that shapes the data (next.config.ts), not the deploy: a change of screens keeps what was read. */
const BUILD = process.env.DATA_CODE ?? 'local';

/**
 * `read()` kept under `name` + `version`. `revalidateS`: false = for good (a version that is a
 * fingerprint of the content); a number = at most that long (a version made of write counters,
 * which start again if the base restarts).
 */
export async function persisted<T, E>(name: string, version: string, read: () => Promise<Result<T, E>>, revalidateS: number | false): Promise<Result<T, E>> {
    const key = `${name}|${version}`;
    if (tooBig.has(key)) return read();
    const run: { ran: boolean; failed: Result<T, E> | null; big: T | null } = { ran: false, failed: null, big: null };
    try {
        const value = await unstable_cache(
            async () => {
                run.ran = true;
                const r = await read();
                if (r.isErr()) {
                    run.failed = r;
                    throw new Error('not kept');
                }
                const packed = gzipSync(JSON.stringify(r.value)).toString('base64');
                if (packed.length > MAX_BYTES) {
                    tooBig.add(key);
                    run.big = r.value;
                    throw new Error('too big to keep');
                }
                return packed;
            },
            [name, version, BUILD],
            { revalidate: revalidateS, tags: [name] },
        )();
        return ok(JSON.parse(gunzipSync(Buffer.from(value, 'base64')).toString('utf8')) as T);
    } catch (e) {
        if (run.failed) return run.failed;
        if (run.big !== null) return ok(run.big);
        if (run.ran) throw e; // the read itself threw: as without the cache
        // No data cache here (outside a request): the read as is.
        return read();
    }
}
