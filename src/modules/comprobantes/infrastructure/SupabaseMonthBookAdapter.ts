// The book one month at a time (docs/ESTRATEGIA-DE-CARGA.md, 02/12/2026). The base says the
// fingerprint of each month (version_de_meses, migration v2 020), and only a month whose
// fingerprint is new to this server instance is read: ~1/30 of the book, not all of it. The
// fingerprints are asked only when version_de_tablas (019) says one of the book's tables was
// written; the OCs, folders and DUAs every month shares are read whole once per version.
import 'server-only';
import { err, ok, type Result } from 'neverthrow';
import { memoResult } from '../../../shared/cache/memo.ts';
import { detailLinesFromV2 } from '../../../shared/lib/export/detail-v2.ts';
import { PART_TABLES, readMonthSource, readSharedSource, SHARED_TABLES, type SharedSource } from '../../../shared/lib/export/detail-v2-read.ts';
import type { FilaDetalleCpe } from '../../../shared/lib/export/items-sunat.ts';
import { serviceClient } from '../../../shared/supabase/service.ts';
import { watchingAs } from '../../../shared/supabase/table-versions.ts';
import type { MonthBookPort, MonthVersions } from '../application/ports/MonthBookPort.ts';
import { sourceFailed, type ComprobantesError } from '../domain/errors.ts';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const BOOK_TABLES = [...new Set(Object.values(PART_TABLES).flat())];
/** Months kept in this instance's memory (each ~1 MB of lines). */
const MAX_MONTHS = 40;

const failed = (what: string) => (e: unknown) => {
    const p = e as { code?: string; message?: string };
    console.error(`[comprobantes] ${what} failed`, { code: p.code, message: p.message });
    return err<never, ComprobantesError>(sourceFailed(e));
};

export class SupabaseMonthBookAdapter implements MonthBookPort {
    private readonly months = new Map<string, Promise<Result<FilaDetalleCpe[], ComprobantesError>>>();
    private readonly versions: () => Promise<Result<MonthVersions, ComprobantesError>>;
    private lastVersions: MonthVersions | null = null;
    private readonly shared: () => Promise<Result<SharedSource, ComprobantesError>>;

    constructor(private readonly companyRuc: string) {
        this.versions = memoResult(
            async () => {
                try {
                    const ask = () => serviceClient().rpc('version_de_meses', { p_empresa_ruc: companyRuc });
                    let { data, error } = await ask();
                    // With the base's memory cold it goes over the 8 s limit; asked again, it takes 2-4 s (15/12/2026).
                    if (error?.code === '57014') ({ data, error } = await ask());
                    if (error) throw Object.assign(new Error(error.message), { code: error.code });
                    return ok(data as MonthVersions);
                } catch (e) {
                    return failed('version_de_meses')(e);
                }
            },
            FIFTEEN_MINUTES,
            // In the data cache too: working them out takes the base 2-8 s, once per change for all instances.
            watchingAs('libro-huellas', ...BOOK_TABLES),
        );
        this.shared = memoResult(
            () => readSharedSource(serviceClient(), companyRuc).then((s) => ok<SharedSource, ComprobantesError>(s), failed('reading the shared parts')),
            FIFTEEN_MINUTES,
            watchingAs('libro-comun', ...SHARED_TABLES),
        );
    }

    /**
     * The fingerprints. Working them out takes the base ~2-5 s when a table of the book was written,
     * so once there is an answer it is given at once while the new one is worked out behind
     * (stale-while-revalidate): a change reaches the browser on its next check, a few minutes later.
     */
    monthVersions(): Promise<Result<MonthVersions, ComprobantesError>> {
        const fresh = this.versions().then((r) => {
            if (r.isOk()) this.lastVersions = r.value;
            return r;
        });
        return this.lastVersions ? Promise.resolve(ok(this.lastVersions)) : fresh;
    }

    /** The lines of `month` as they are under `version` (its fingerprint): read once per instance. */
    readMonth(month: number, version: string): Promise<Result<FilaDetalleCpe[], ComprobantesError>> {
        const key = `${month}:${version}`;
        const hit = this.months.get(key);
        if (hit) return hit;
        for (const k of this.months.keys()) if (k.startsWith(`${month}:`)) this.months.delete(k); // an older fingerprint
        if (this.months.size >= MAX_MONTHS) this.months.delete(this.months.keys().next().value as string);
        const read = this.read(month);
        this.months.set(key, read);
        void read.then((r) => r.isErr() && this.months.get(key) === read && this.months.delete(key));
        return read;
    }

    private async read(month: number): Promise<Result<FilaDetalleCpe[], ComprobantesError>> {
        const shared = await this.shared();
        if (shared.isErr()) return err(shared.error);
        try {
            const source = await readMonthSource(serviceClient(), this.companyRuc, month, shared.value);
            console.info('[comprobantes] month read', { month, docs: source.docs.length });
            return ok(detailLinesFromV2(source));
        } catch (e) {
            return failed(`reading month ${month}`)(e);
        }
    }
}
