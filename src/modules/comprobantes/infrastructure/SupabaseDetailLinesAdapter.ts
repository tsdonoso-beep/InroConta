// The detail lines from the v2 base (supabase-primero): every document, with XML or not. Before,
// the app read the DETALLE tab of the book, which only had the documents with XML
// (tests/data/facturas.test.mts still checks that tab against the base).
//
// Reading the book is ~34 MB of egress, so it is not done blind: the version of each table
// (version_de_tablas, migration v2 019) says which of its ten parts were written since, and only
// those are read again; the others come from the rows this server instance already has. When the
// base cannot tell (the migration not applied yet), every read is a whole one, as before.
import 'server-only';
import { createHash } from 'node:crypto';
import { err, ok, type Result } from 'neverthrow';
import { detailLinesFromV2 } from '../../../shared/lib/export/detail-v2.ts';
import { DETAIL_PARTS, PART_TABLES, readDetailSource, type DetailPart, type DetailSource } from '../../../shared/lib/export/detail-v2-read.ts';
import { serviceClient } from '../../../shared/supabase/service.ts';
import { tableVersions, versionOf } from '../../../shared/supabase/table-versions.ts';
import type { DetailLinesPort, VersionedLines } from '../application/ports/DetailLinesPort.ts';
import { sourceFailed, type ComprobantesError } from '../domain/errors.ts';

type PartVersions = Record<DetailPart, string | undefined>;

export class SupabaseDetailLinesAdapter implements DetailLinesPort {
    private readonly companyRuc: string;
    /** The rows of the last read and the version of each part they were read under. */
    private last: { source: DetailSource; parts: PartVersions } | null = null;

    constructor(companyRuc: string) {
        this.companyRuc = companyRuc;
    }

    async readLines(knownVersion?: string, whole = false): Promise<Result<VersionedLines | 'unchanged', ComprobantesError>> {
        try {
            const versions = await tableVersions();
            const parts = Object.fromEntries(DETAIL_PARTS.map((p) => [p, versionOf(versions, PART_TABLES[p])])) as PartVersions;
            const version = versions ? bookVersion(parts) : undefined;
            if (!whole && version && version === knownVersion && this.last) return ok('unchanged');

            const previous = whole ? null : this.last;
            const changed = previous && version ? DETAIL_PARTS.filter((p) => parts[p] !== previous.parts[p]) : DETAIL_PARTS;
            const source = await readDetailSource(serviceClient(), this.companyRuc, changed, previous?.source);
            // The versions are taken before the read: if a robot wrote in between, the next check
            // sees a new number and reads that part again. One read too many, never a change missed.
            this.last = { source, parts };
            console.info('[comprobantes] book read', { parts: changed.length === DETAIL_PARTS.length ? 'all' : changed });
            return ok({ lines: detailLinesFromV2(source), version });
        } catch (e) {
            const p = e as { code?: string; message?: string };
            console.error('[comprobantes] reading the detail from v2 failed', { code: p.code, message: p.message });
            return err(sourceFailed(e));
        }
    }
}

/** Short, and the same on every server instance (the ETag of /api/comprobantes). */
function bookVersion(parts: PartVersions): string {
    const text = DETAIL_PARTS.map((p) => `${p}=${parts[p] ?? ''}`).join(';');
    return createHash('md5').update(text).digest('hex').slice(0, 16);
}
