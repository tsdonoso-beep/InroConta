// The months of the v2 base that may have what Buscar factura is asked for (search-candidates.ts):
// only the column `periodo` of the documents that match travels, a few KB.
import 'server-only';
import { err, ok, type Result } from 'neverthrow';
import { serviceClient } from '../../../shared/supabase/service.ts';
import { sourceFailed, type ComprobantesError } from '../domain/errors.ts';
import { candidates } from '../domain/policies/search-candidates.ts';

/** Enough to know the months: a search that matches more is a broad one, and goes to every month. */
const LIMIT = 2000;

type Rows = { data: { periodo: number | null }[] | null; error: { message: string } | null };

export class SupabaseDocSearchAdapter {
    constructor(private readonly companyRuc: string) {}

    /** The months (AAAAMM, '0' without a date) where `query` may be; null = it may be in any. */
    async months(query: string): Promise<Result<string[] | null, ComprobantesError>> {
        const c = candidates(query);
        if (c.kind === 'all') return ok(null);
        const base = () => serviceClient().from('comprobante').select('periodo').eq('empresa_ruc', this.companyRuc).limit(LIMIT);
        const reads: PromiseLike<Rows>[] = [];
        if (c.kind === 'or') reads.push(base().or(c.filter));
        else {
            const longest = [...c.words].sort((a, b) => b.length - a.length)[0];
            reads.push(base().or(['serie', 'numero', 'emisor_ruc', 'receptor_ruc', 'placa'].map((col) => `${col}.ilike.*${longest}*`).join(',')));
            for (const party of ['emisor', 'receptor']) {
                let q = serviceClient()
                    .from('comprobante')
                    .select(`periodo,p:${party}_ruc!inner(razon_social)`)
                    .eq('empresa_ruc', this.companyRuc)
                    .limit(LIMIT);
                for (const w of c.words) q = q.ilike('p.razon_social', `%${w}%`);
                reads.push(q as unknown as PromiseLike<Rows>);
            }
        }
        try {
            const answers = await Promise.all(reads);
            const failed = answers.find((a) => a.error);
            if (failed?.error) throw new Error(failed.error.message);
            if (answers.some((a) => (a.data?.length ?? 0) >= LIMIT)) return ok(null);
            return ok([...new Set(answers.flatMap((a) => (a.data ?? []).map((r) => String(r.periodo ?? 0))))].sort().reverse());
        } catch (e) {
            console.error('[comprobantes] searching the months failed', (e as Error).message);
            return err(sourceFailed(e));
        }
    }
}
