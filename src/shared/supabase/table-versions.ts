// How many rows have been written to each table of the v2 base (version_de_tablas, migration v2
// 019): ~1.5 KB that say whether a read kept in memory is still good, instead of reading it again
// (the egress of the free plan, 10/11/2026). Asked at most every CHECK_MS per server instance and
// shared by every read that watches tables (memoResult, GetDocuments).
import 'server-only';
import type { Result } from 'neverthrow';
import { persisted } from '../cache/persist.ts';
import { serviceClient } from './service.ts';

export type TableVersions = Record<string, number>;

const CHECK_MS = 2 * 60 * 1000;
/** Even when no watched table moved, a read is redone after this long: a table left out of a list is stale at most 2 h. */
export const VERSION_CAP_MS = 2 * 60 * 60 * 1000;

let cached: { at: number; value: Promise<TableVersions | null> } | null = null;
let warned = false;
const missing = new Set<string>();

/** null when the base cannot tell (the migration not applied, or the call failed): then the reads go by time, as before. */
export function tableVersions(): Promise<TableVersions | null> {
    if (!cached || Date.now() - cached.at > CHECK_MS) cached = { at: Date.now(), value: read() };
    return cached.value;
}

async function read(): Promise<TableVersions | null> {
    try {
        const { data, error } = await serviceClient().rpc('version_de_tablas');
        if (error) throw new Error(`${error.code}: ${error.message}`);
        return data as TableVersions;
    } catch (e) {
        if (!warned) {
            warned = true;
            console.warn('[table-versions] version_de_tablas failed: the reads go by time (migration v2 019 applied?)', (e as Error).message);
        }
        return null; // kept CHECK_MS like an answer: not one failed call per request
    }
}

/** The version of what is read from `tables`; undefined when the base cannot tell. */
export function versionOf(versions: TableVersions | null, tables: readonly string[]): string | undefined {
    if (!versions) return undefined;
    return tables
        .map((t) => {
            if (!(t in versions) && !missing.has(t) && missing.add(t))
                console.error(`[table-versions] the base has no table «${t}»: it is never seen to change`);
            return `${t}:${versions[t] ?? '?'}`;
        })
        .join('|');
}

/** What memoResult needs to redo a read only when one of `tables` was written (or after VERSION_CAP_MS). */
export const watching = (...tables: string[]) => ({ version: async () => versionOf(await tableVersions(), tables), capMs: VERSION_CAP_MS });

/**
 * The same, and what the read gave is also kept in Next's data cache under `name` and the version
 * (persist.ts): a new server instance takes it from there instead of reading Supabase again. At
 * most VERSION_CAP_MS, because the counters start again if the base restarts.
 */
export const watchingAs = (name: string, ...tables: string[]) => ({
    ...watching(...tables),
    persist: <T, E>(version: string, read: () => Promise<Result<T, E>>) => persisted(name, version, read, VERSION_CAP_MS / 1000),
});
