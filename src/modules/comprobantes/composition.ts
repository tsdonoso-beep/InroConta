// Composition root of the COMPROBANTES context: the SUNAT documents of the book (Resumen,
// Impuestos, and the sections still to come) and the sales check by month. The only file that
// knows which adapter serves each port; the app (src/app) calls the functions below on the
// server, and uses application/views.ts for everything that also runs in the browser.
import 'server-only';
import { COMPANY_RUC } from '../../shared/config/company.ts';
import { VERSION_CAP_MS } from '../../shared/supabase/table-versions.ts';
import { GetDocuments } from './application/use-cases/GetDocuments.ts';
import { GetMonthDocs } from './application/use-cases/GetMonthDocs.ts';
import { GetSalesTax } from './application/use-cases/GetSalesTax.ts';
import { SupabaseDetailLinesAdapter } from './infrastructure/SupabaseDetailLinesAdapter.ts';
import { SupabaseMonthBookAdapter } from './infrastructure/SupabaseMonthBookAdapter.ts';
import { SupabaseSalesTaxAdapter } from './infrastructure/SupabaseSalesTaxAdapter.ts';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const TWO_MINUTES = 2 * 60 * 1000;

// From the base, not from the tab: the tab is a copy for Contabilidad and lacks the documents without XML.
// Whether the book changed is asked every 2 min (~1.5 KB); a part is read only when it did, and all
// of it every 2 h (VERSION_CAP_MS).
const documents = new GetDocuments(new SupabaseDetailLinesAdapter(COMPANY_RUC), FIFTEEN_MINUTES, TWO_MINUTES, VERSION_CAP_MS);
// The book one month at a time (docs/ESTRATEGIA-DE-CARGA.md): what the screens read since 02/12/2026.
const months = new GetMonthDocs(new SupabaseMonthBookAdapter(COMPANY_RUC));
const salesTax = new GetSalesTax(new SupabaseSalesTaxAdapter(), COMPANY_RUC, FIFTEEN_MINUTES);

export const getDocuments = (fresh = false) => documents.execute(fresh);
/** Everything bought, with its price month by month (Precios). */
export const getProducts = () => documents.products();
/** The fingerprint of each month of the book. */
export const getMonthVersions = () => months.versions();
/** One month of the documents. */
export const getMonthDocs = (month: string) => months.month(month);
/** The lines of one document (Buscar factura), from its month. */
export const getDocumentLines = (ruc: string, series: string, number: string, month: string) => months.linesOf(ruc, series, number, month);
export const getSalesTax = () => salesTax.execute();
