import { err, ok, type Result } from 'neverthrow';
import type { DocsSnapshot } from '../../domain/entities/Doc.ts';
import type { ComprobantesError } from '../../domain/errors.ts';
import { documentLines, indexLines, lineKey, type DocumentLines } from '../../domain/policies/document-lines.ts';
import { documentsFromLines } from '../../domain/policies/documents-from-lines.ts';
import { productsFromLines, type ProductList } from '../../domain/policies/products.ts';
import type { MonthBookPort, MonthVersions } from '../ports/MonthBookPort.ts';

/** One month of the documents, and the fingerprint it was read under. */
export interface MonthDocs {
    month: string;
    version: string;
    snapshot: DocsSnapshot;
}

const isMonth = (m: string) => m === '0' || /^20\d\d(0[1-9]|1[0-2])$/.test(m);

/**
 * The documents one month at a time (docs/ESTRATEGIA-DE-CARGA.md): the browser asks the
 * fingerprints (`versions`), keeps every month it has under its fingerprint, and asks again only
 * the months whose fingerprint changed.
 */
export class GetMonthDocs {
    constructor(private readonly book: MonthBookPort) {}

    versions(): Promise<Result<MonthVersions, ComprobantesError>> {
        return this.book.monthVersions();
    }

    async month(month: string): Promise<Result<MonthDocs, ComprobantesError>> {
        if (!isMonth(month)) return err({ kind: 'source-missing', message: `Mes no válido: «${month}».` });
        const versions = await this.book.monthVersions();
        if (versions.isErr()) return err(versions.error);
        const version = versions.value[month];
        const readAt = new Date().toISOString();
        if (!version) return ok({ month, version: 'none', snapshot: { docs: [], lines: 0, readAt, version: 'none' } });
        const lines = await this.book.readMonth(Number(month), version);
        return lines.map((l) => ({ month, version, snapshot: { docs: documentsFromLines(l), lines: l.length, readAt, version } }));
    }

    /** Everything bought, with its price month by month (Precios): every month's lines, each read once. */
    async products(): Promise<Result<ProductList & { readAt: string }, ComprobantesError>> {
        const versions = await this.book.monthVersions();
        if (versions.isErr()) return err(versions.error);
        const months = Object.keys(versions.value).sort();
        const lines: Parameters<typeof productsFromLines>[0] = [];
        // One month after another: at once they slow each other down in the base.
        for (const m of months) {
            const r = await this.book.readMonth(Number(m), versions.value[m]);
            if (r.isErr()) return err(r.error);
            lines.push(...r.value);
        }
        return ok({ ...productsFromLines(lines), readAt: new Date().toISOString() });
    }

    /** The lines of one document (Buscar factura), from its month only. */
    async linesOf(ruc: string, series: string, number: string, month: string): Promise<Result<DocumentLines, ComprobantesError>> {
        if (!isMonth(month)) return err({ kind: 'source-missing', message: `Mes no válido: «${month}».` });
        const versions = await this.book.monthVersions();
        if (versions.isErr()) return err(versions.error);
        const version = versions.value[month];
        if (!version) return err({ kind: 'source-missing', message: 'No se encontró el comprobante.' });
        const lines = await this.book.readMonth(Number(month), version);
        if (lines.isErr()) return err(lines.error);
        const rows = indexLines(lines.value).get(lineKey(ruc, series, number));
        return rows?.length ? ok(documentLines(rows)) : err({ kind: 'source-missing', message: 'No se encontró el comprobante.' });
    }
}
