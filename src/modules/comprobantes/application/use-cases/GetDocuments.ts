import { err, ok, type Result } from 'neverthrow';
import type { FilaDetalleCpe } from '../../../../shared/lib/export/items-sunat.ts';
import type { DocsSnapshot } from '../../domain/entities/Doc.ts';
import type { ComprobantesError } from '../../domain/errors.ts';
import { documentLines, indexLines, lineKey, type DocumentLines } from '../../domain/policies/document-lines.ts';
import { documentsFromLines } from '../../domain/policies/documents-from-lines.ts';
import { productsFromLines, type ProductList } from '../../domain/policies/products.ts';
import type { DetailLinesPort } from '../ports/DetailLinesPort.ts';

/** One read of the book: the documents, and the lines behind them for Precios and Buscar factura. */
interface Book {
    snapshot: DocsSnapshot;
    byDocument: Map<string, FilaDetalleCpe[]>;
    lines: FilaDetalleCpe[];
    products?: ProductList & { readAt: string };
    /** When every part was last read whole (Date.now()). */
    wholeAt: number;
}

/**
 * The documents, kept in this server instance's memory. Every `checkMs` the next request asks the
 * base whether the book changed (~1.5 KB): if not, the same book stays; if it did, only the parts
 * that changed are read (SupabaseDetailLinesAdapter); and every `capMs` it is read whole anyway, in
 * case a table was left out of a part. Without a version (the base cannot tell one) the book is
 * read whole every `maxAgeMs`, as before 10/11/2026.
 * Concurrent requests share one check; a failed check keeps the book there is, and a failed first
 * read is not kept, so the next request tries again. The products are computed from the same
 * book, the first time someone asks for them.
 */
export class GetDocuments {
    private cached: { at: number; version?: string; book: Promise<Result<Book, ComprobantesError>> } | null = null;

    constructor(
        private readonly lines: DetailLinesPort,
        private readonly maxAgeMs: number,
        private readonly checkMs: number = maxAgeMs,
        private readonly capMs: number = maxAgeMs,
    ) {}

    async execute(fresh = false): Promise<Result<DocsSnapshot, ComprobantesError>> {
        return (await this.book(fresh)).map((b) => b.snapshot);
    }

    async products(): Promise<Result<ProductList & { readAt: string }, ComprobantesError>> {
        return (await this.book()).map((b) => (b.products ??= { ...productsFromLines(b.lines), readAt: b.snapshot.readAt }));
    }

    async linesOf(ruc: string, series: string, number: string): Promise<Result<DocumentLines, ComprobantesError>> {
        const book = await this.book();
        if (book.isErr()) return err(book.error);
        const rows = book.value.byDocument.get(lineKey(ruc, series, number));
        return rows?.length ? ok(documentLines(rows)) : err({ kind: 'source-missing', message: 'No se encontró el comprobante en la hoja.' });
    }

    private book(fresh = false): Promise<Result<Book, ComprobantesError>> {
        const c = this.cached;
        const wait = c?.version ? this.checkMs : this.maxAgeMs;
        if (c && !fresh && Date.now() - c.at <= wait) return c.book;

        const entry: NonNullable<typeof this.cached> = { at: Date.now(), version: c?.version, book: this.refresh(c?.book, fresh) };
        this.cached = entry;
        void entry.book.then((r) => {
            if (this.cached !== entry) return;
            if (r.isErr()) this.cached = null;
            else entry.version = r.value.snapshot.version;
        });
        return entry.book;
    }

    private async refresh(previous: Promise<Result<Book, ComprobantesError>> | undefined, fresh: boolean): Promise<Result<Book, ComprobantesError>> {
        const before = previous ? await previous : undefined;
        const known = before?.isOk() ? before.value : undefined;
        const whole = fresh || !known || Date.now() - known.wholeAt > this.capMs;
        const read = await this.lines.readLines(whole ? undefined : known?.snapshot.version, whole);
        if (read.isErr()) return known ? ok(known) : err(read.error);
        if (read.value === 'unchanged') return known ? ok(known) : err({ kind: 'source-failed', message: 'El libro no cambió, pero no hay uno guardado.' });
        const { lines, version } = read.value;
        return ok({
            snapshot: { docs: documentsFromLines(lines), lines: lines.length, readAt: new Date().toISOString(), version },
            byDocument: indexLines(lines),
            lines,
            wholeAt: whole || !known ? Date.now() : known.wholeAt,
        });
    }
}
