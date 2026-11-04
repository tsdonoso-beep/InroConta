// A list of documents (Consulta RUC, Buscar factura) filtered by date of issue, kind, origin,
// currency and amount, and sorted. Pure and in memory: the documents are already in the browser
// (the docs store), so a filter answers at once; the screen draws one page (shared/ui/pager.tsx).
import { dateInPeriod, isoOf, parsePeriod } from '../../../../shared/period.ts';
import type { Doc, DocKind, Origin } from '../entities/Doc.ts';

export type DocSort = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc' | 'number';
/** with: names a vehicle plate · fuel: fuel, with or without · fuel-without: fuel that names none (it does not support the expense). */
export type PlateFilter = '' | 'with' | 'fuel' | 'fuel-without';
/** in: registered in CONCAR · missing: a purchase not registered yet · diff: registered with another amount · round: only CONCAR's IGV rounding. */
export type ConcarFilter = '' | 'in' | 'missing' | 'diff' | 'round';

export interface DocListFilter {
    /** A period code (src/shared/period.ts), applied to the date of issue; '' = every date. */
    period: string;
    kind: DocKind | '';
    origin: Origin | '';
    currency: string;
    /** Bounds of the amount in its own currency, sign aside (a credit note of -50 is 50); null = open. */
    min: number | null;
    max: number | null;
    plate: PlateFilter;
    concar: ConcarFilter;
    sort: DocSort;
}

export const DOC_LIST_DEFAULT: DocListFilter = {
    period: '',
    kind: '',
    origin: '',
    currency: '',
    min: null,
    max: null,
    plate: '',
    concar: '',
    sort: 'date-desc',
};

const byNumber = (a: Doc, b: Doc) => a.number.localeCompare(b.number, 'es', { numeric: true });

const COMPARE: Record<DocSort, (a: Doc, b: Doc) => number> = {
    'date-desc': (a, b) => isoOf(b.issuedOn).localeCompare(isoOf(a.issuedOn)) || byNumber(b, a),
    'date-asc': (a, b) => isoOf(a.issuedOn).localeCompare(isoOf(b.issuedOn)) || byNumber(a, b),
    'amount-desc': (a, b) => Math.abs(b.total) - Math.abs(a.total),
    'amount-asc': (a, b) => Math.abs(a.total) - Math.abs(b.total),
    number: byNumber,
};

/** Whether the filter narrows anything (the screen offers «Quitar filtros» then). */
export const isFiltered = (f: DocListFilter) => !!(f.period || f.kind || f.origin || f.currency || f.plate || f.concar || f.min !== null || f.max !== null);

function plateOk(d: Doc, f: PlateFilter): boolean {
    switch (f) {
        case 'with':
            return !!d.plate;
        case 'fuel':
            return d.fuel;
        case 'fuel-without':
            return d.fuel && !d.plate;
        default:
            return true;
    }
}

const cents = (x: number) => Math.round(x * 100) / 100;

/**
 * CONCAR does not copy the supplier's IGV: it divides the total by 1 + the rate, rounds the base and
 * leaves the rest as IGV, so it can be a cent off the XML (1425 → 1207.63 + 217.37 where the
 * supplier wrote 1207.62 + 217.38). True when the total matches and the entry's IGV is exactly
 * that recalculation: not tolerance, the same rule CONCAR applies. 151 of 222 in 2026 (04/11).
 */
export function concarRounding(d: Doc): boolean {
    // Rounding the base once moves the IGV one cent at most: more is something else (a bag tax in the total…).
    if (d.concarDiff !== 0 || !d.concarIgvDiff || Math.abs(d.concarIgvDiff) > 0.01 || d.igv === null) return false;
    const total = Math.abs(d.total);
    const igv = Math.abs(d.igv);
    // The supplier's own rate: CONCAR using another one (10 % on an 18 % invoice) is an error, not rounding.
    const rate = [0.18, 0.105, 0.1].reduce((a, r) => (Math.abs(igv / (total - igv) - r) < Math.abs(igv / (total - igv) - a) ? r : a));
    return cents(total - cents(total / (1 + rate))) === cents(igv + d.concarIgvDiff);
}

/** The entry in CONCAR and SUNAT differ in total or IGV, beyond CONCAR's own rounding. No tolerance (Gabo, 04/11/2026). */
export const concarDiffers = (d: Doc) => !!d.concarDiff || (!!d.concarIgvDiff && !concarRounding(d));

function concarOk(d: Doc, f: ConcarFilter): boolean {
    switch (f) {
        case 'in':
            return !!d.concar;
        case 'missing':
            return d.origin === 'compra' && !d.concar;
        case 'diff':
            return concarDiffers(d);
        case 'round':
            return concarRounding(d);
        default:
            return true;
    }
}

export function filterDocs(docs: Doc[], f: DocListFilter): Doc[] {
    const p = parsePeriod(f.period);
    return docs.filter((d) => {
        const amount = Math.abs(d.total);
        return (
            (!f.kind || d.kind === f.kind) &&
            (!f.origin || d.origin === f.origin) &&
            (!f.currency || d.currency === f.currency) &&
            (f.min === null || amount >= f.min - 0.005) &&
            (f.max === null || amount <= f.max + 0.005) &&
            plateOk(d, f.plate) &&
            concarOk(d, f.concar) &&
            dateInPeriod(p, isoOf(d.issuedOn))
        );
    });
}

/** The documents that pass the filter, in its order. */
export const listDocs = (docs: Doc[], f: DocListFilter): Doc[] => filterDocs(docs, f).sort(COMPARE[f.sort]);

/** What the documents add up to, per currency (signed: a credit note subtracts), PEN first. */
export function sumsByCurrency(docs: Doc[]): { currency: string; amount: number }[] {
    const sums = new Map<string, number>();
    for (const d of docs) sums.set(d.currency, (sums.get(d.currency) ?? 0) + d.total);
    const order = currenciesOf(docs);
    return order.map((currency) => ({ currency, amount: sums.get(currency) ?? 0 }));
}

/** The months (YYYYMM) of the dates of issue, for the period picker. */
export const issueMonths = (docs: Doc[]) => [...new Set(docs.map((d) => isoOf(d.issuedOn).slice(0, 7).replace('-', '')).filter(Boolean))];

/** The currencies present, PEN first. */
export const currenciesOf = (docs: Doc[]) =>
    [...new Set(docs.map((d) => d.currency))].sort((a, b) => (a === 'PEN' ? -1 : b === 'PEN' ? 1 : a.localeCompare(b)));
