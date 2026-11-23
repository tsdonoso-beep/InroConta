// A comprobante (invoice, receipt, note) as the app shows it: one per document, not per item.

export type Origin = 'compra' | 'venta' | 'otro';
/** F factura · B boleta · C nota de crédito · D nota de débito · U DUA (importación, tipo 50) · O otro. */
export type DocKind = 'F' | 'B' | 'C' | 'D' | 'U' | 'O';

export interface DetractionProof {
    constancia: string;
    paidOn: string;
    deposited: number | null;
    pdf: string;
    html: string;
    status: string;
}

export interface Doc {
    period: string;
    origin: Origin;
    /** The other party: the supplier of a purchase, the customer of a sale. */
    ruc: string;
    name: string;
    /** Who issued it (INROPRIN on a sale): the key of its lines. */
    issuerRuc: string;
    /** Its SUNAT type in words: «Factura», «Recibo de servicios públicos», «DUA de importación»… */
    typeName: string;
    kind: DocKind;
    currency: string;
    /** In its own currency; a credit note is negative (it subtracts). */
    total: number;
    detraction: number;
    oc: string;
    ocLegajo: string;
    ocPayment: string;
    ocFolder: string;
    costCenter: string;
    /** A local expense tied to an import PO (COMEX area, or an OC like 123-2026). */
    isImport: boolean;
    /** «F001-123», without the zeros on the left of the number. */
    number: string;
    issuedOn: string;
    pdf: string;
    xml: string;
    /** Everything in soles (null when there is no exchange rate); signed like `total`. */
    totalPen: number | null;
    taxBase: number | null;
    igv: number | null;
    untaxed: number | null;
    /** What is wrong with its detraction, empty when nothing. */
    detractionIssue: string;
    exchangeRate: number | null;
    detractionProof: DetractionProof | null;
    /** The vehicle plate(s) the invoice names, without the dash («ABC123 / D4E567»); '' when none. */
    plate: string;
    /** A purchase with a fuel item (diesel, gasohol…): without a plate it does not support the expense. */
    fuel: boolean;
    /** That item's description, to show why it counts as fuel; '' when not fuel. */
    fuelItem: string;
    /** Where it is in CONCAR («11-080001 (ago 2026)»); '' when it is not there yet (or it is a sale). */
    concar: string;
    /** |CONCAR entry total| minus |SUNAT total|, same currency; null when it can't be compared. */
    concarDiff: number | null;
    /** |CONCAR entry IGV| minus |SUNAT IGV|. */
    concarIgvDiff: number | null;
    /** What CONCAR's purchase register shows when it is not the entry's total (0 for the exonerated); null otherwise. */
    concarRegister: number | null;
    /** A DUA's full number, aduana-año-régimen-número («118-2026-10-132827»); '' for anything else. */
    duaNumber: string;
}

/** The documents of the book and when they were read. */
export interface DocsSnapshot {
    docs: Doc[];
    /** Detail lines (items) they came from. */
    lines: number;
    /** ISO instant they were read. */
    readAt: string;
    /** What the book was when read (libro_huella): equal on every server instance; undefined if the base cannot tell. */
    version?: string;
}

export function kindOf(typeName: string): DocKind {
    // The SIRE's type 50: a customs declaration of an import, not an invoice. Its «supplier» is the
    // foreign exporter (an ID that is not a RUC) and its series is the customs office (118 = Callao).
    if (/^(50|52|53|DUA)$/i.test(typeName.trim()) || /aduan/i.test(typeName)) return 'U';
    if (/cr[eé]dito/i.test(typeName)) return 'C';
    if (/d[eé]bito/i.test(typeName)) return 'D';
    if (/boleta/i.test(typeName)) return 'B';
    if (/factura/i.test(typeName)) return 'F';
    return 'O';
}

/** The id of a Drive link (…/file/d/ID/…, …?id=ID), or '' if it is not one. */
export function driveId(url: string | null | undefined): string {
    const u = url ?? '';
    const m = /\/d\/([\w-]{20,})/.exec(u) || /[?&]id=([\w-]{20,})/.exec(u);
    return m ? m[1] : '';
}

/** The months with documents, oldest first (YYYYMM). */
export function monthsOf(docs: Doc[]): string[] {
    return [...new Set(docs.map((d) => d.period))].filter((p) => /^\d{6}$/.test(p)).sort();
}
