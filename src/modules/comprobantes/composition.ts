// Composition root of the COMPROBANTES context: the SUNAT documents of the book (Resumen,
// Impuestos, Buscar factura, Precios…) and the sales check by month. The only file that knows
// which adapter serves each port; the app (src/app) calls the functions below on the server, and
// uses application/views.ts for everything that also runs in the browser.
//
// The book travels one month at a time (docs/ESTRATEGIA-DE-CARGA.md, 02/12/2026): from the base,
// not from the tab (the tab is a copy for Contabilidad and lacks the documents without XML). What
// a month gave under its fingerprint is kept in Next's data cache (persist.ts), so a new server
// instance does not read it from Supabase again.
import 'server-only';
import { createHash } from 'node:crypto';
import { err, ok } from 'neverthrow';
import { persisted } from '../../shared/cache/persist.ts';
import { COMPANY_RUC } from '../../shared/config/company.ts';
import { GetMonthDocs } from './application/use-cases/GetMonthDocs.ts';
import { GetSalesTax } from './application/use-cases/GetSalesTax.ts';
import { searchDocs } from './domain/policies/search.ts';
import type { Doc } from './domain/entities/Doc.ts';
import { SupabaseDocSearchAdapter } from './infrastructure/SupabaseDocSearchAdapter.ts';
import { SupabaseMonthBookAdapter } from './infrastructure/SupabaseMonthBookAdapter.ts';
import { SupabaseSalesTaxAdapter } from './infrastructure/SupabaseSalesTaxAdapter.ts';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const months = new GetMonthDocs(new SupabaseMonthBookAdapter(COMPANY_RUC));
const docSearch = new SupabaseDocSearchAdapter(COMPANY_RUC);
const salesTax = new GetSalesTax(new SupabaseSalesTaxAdapter(), COMPANY_RUC, FIFTEEN_MINUTES);

/** The fingerprint of each month of the book. */
export const getMonthVersions = () => months.versions();

/** One month of the documents. */
export async function getMonthDocs(month: string) {
    const versions = await months.versions();
    if (versions.isErr()) return err(versions.error);
    const version = versions.value[month];
    return version ? persisted('libro-mes', `${month}:${version}`, () => months.month(month), false) : months.month(month);
}

/** Everything bought, with its price month by month (Precios). */
export async function getProducts() {
    const versions = await months.versions();
    if (versions.isErr()) return err(versions.error);
    const all = Object.entries(versions.value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([m, v]) => `${m}:${v}`)
        .join('|');
    return persisted('productos', createHash('md5').update(all).digest('hex'), () => months.products(), false);
}

/** The lines of one document (Buscar factura), from its month. */
export async function getDocumentLines(ruc: string, series: string, number: string, month: string) {
    const versions = await months.versions();
    if (versions.isErr()) return err(versions.error);
    const version = versions.value[month];
    const read = () => months.linesOf(ruc, series, number, month);
    return version ? persisted('lineas', `${ruc}|${series}|${number}|${month}:${version}`, read, false) : read();
}

/** At most this many documents found travel: the screen shows them in pages of a few. */
const SEARCH_MAX = 500;

/**
 * Buscar factura on the server, for a browser that does not have the months yet (its first
 * visit): only the months the base says may have it (SupabaseDocSearchAdapter), each from the
 * data cache, and the same search as the browser's (search.ts).
 */
export async function searchOnServer(query: string) {
    const [versions, wanted] = await Promise.all([months.versions(), docSearch.months(query)]);
    if (versions.isErr()) return err(versions.error);
    const list = wanted.isOk() && wanted.value ? wanted.value.filter((m) => m in versions.value) : Object.keys(versions.value);
    const docs: Doc[] = [];
    const read = await Promise.all(list.map((m) => getMonthDocs(m)));
    for (const r of read) {
        if (r.isErr()) return err(r.error);
        docs.push(...r.value.snapshot.docs);
    }
    const found = searchDocs(docs, query);
    return ok({ docs: found.found.slice(0, SEARCH_MAX), total: found.total, months: list.length });
}

export const getSalesTax = () => salesTax.execute();
