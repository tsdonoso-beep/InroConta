// The documents list of Consulta RUC (src/modules/comprobantes/domain/policies/doc-list.ts):
// filters, order and sums.
import { describe, expect, it } from 'vitest';
import type { Doc } from '../../../src/modules/comprobantes/domain/entities/Doc.ts';
import {
    concarDiffers,
    concarRounding,
    DOC_LIST_DEFAULT,
    filterDocs,
    isFiltered,
    issueMonths,
    listDocs,
    sumsByCurrency,
} from '../../../src/modules/comprobantes/domain/policies/doc-list.ts';

const doc = (p: Partial<Doc>): Doc => ({
    period: '202609',
    origin: 'compra',
    ruc: '20100000001',
    name: 'ACME SAC',
    kind: 'F',
    currency: 'PEN',
    total: 100,
    detraction: 0,
    oc: '',
    ocLegajo: '',
    ocPayment: '',
    ocFolder: '',
    costCenter: '',
    isImport: false,
    number: 'F001-1',
    issuedOn: '01/09/2026',
    pdf: '',
    xml: '',
    totalPen: 100,
    taxBase: null,
    igv: null,
    untaxed: null,
    detractionIssue: '',
    exchangeRate: 1,
    detractionProof: null,
    plate: '',
    fuel: false,
    fuelItem: '',
    issuerRuc: '',
    typeName: '',
    concar: '',
    concarDiff: null,
    concarIgvDiff: null,
    concarRegister: null,
    duaNumber: '',
    ...p,
});

const DOCS = [
    doc({ number: 'F001-2', issuedOn: '14/10/2026', total: 2 }),
    doc({ number: 'F001-10', issuedOn: '01/10/2026', total: 250, currency: 'USD' }),
    doc({ number: 'F001-3', issuedOn: '30/09/2026', total: 50 }),
    doc({ number: 'FC01-1', kind: 'C', issuedOn: '30/09/2026', total: -50 }),
    doc({ number: 'B001-7', kind: 'B', origin: 'venta', issuedOn: '05/08/2026', total: 4 }),
];
const numbers = (ds: Doc[]) => ds.map((d) => d.number);

describe('listDocs', () => {
    it('sorts newest first by default, the higher number first on the same day', () => {
        expect(numbers(listDocs(DOCS, DOC_LIST_DEFAULT))).toEqual(['F001-2', 'F001-10', 'FC01-1', 'F001-3', 'B001-7']);
    });

    it('sorts by amount without the sign and by number in natural order', () => {
        expect(numbers(listDocs(DOCS, { ...DOC_LIST_DEFAULT, sort: 'amount-desc' })).slice(0, 1)).toEqual(['F001-10']);
        expect(numbers(listDocs(DOCS, { ...DOC_LIST_DEFAULT, sort: 'number' }))).toEqual(['B001-7', 'F001-2', 'F001-3', 'F001-10', 'FC01-1']);
    });

    it('adds up per currency, PEN first and the credit note subtracting', () => {
        expect(sumsByCurrency(DOCS)).toEqual([
            { currency: 'PEN', amount: 6 },
            { currency: 'USD', amount: 250 },
        ]);
    });
});

describe('filterDocs', () => {
    it('filters by date of issue with any period code', () => {
        expect(numbers(filterDocs(DOCS, { ...DOC_LIST_DEFAULT, period: 'm202609' }))).toEqual(['F001-3', 'FC01-1']);
        expect(numbers(filterDocs(DOCS, { ...DOC_LIST_DEFAULT, period: 'r2026-09-30_2026-10-01' }))).toEqual(['F001-10', 'F001-3', 'FC01-1']);
    });

    it('filters by kind, origin, currency and amount bounds (sign aside)', () => {
        expect(numbers(filterDocs(DOCS, { ...DOC_LIST_DEFAULT, kind: 'C' }))).toEqual(['FC01-1']);
        expect(numbers(filterDocs(DOCS, { ...DOC_LIST_DEFAULT, origin: 'venta' }))).toEqual(['B001-7']);
        expect(numbers(filterDocs(DOCS, { ...DOC_LIST_DEFAULT, currency: 'USD' }))).toEqual(['F001-10']);
        expect(numbers(filterDocs(DOCS, { ...DOC_LIST_DEFAULT, min: 50, max: 50 }))).toEqual(['F001-3', 'FC01-1']);
    });

    it('knows when something is filtered, and the months of issue', () => {
        expect(isFiltered(DOC_LIST_DEFAULT)).toBe(false);
        expect(isFiltered({ ...DOC_LIST_DEFAULT, min: 0 })).toBe(true);
        expect(issueMonths(DOCS).sort()).toEqual(['202608', '202609', '202610']);
    });
});

describe('filterDocs: the vehicle plate', () => {
    const fuel = [
        doc({ number: 'F010-1', fuel: true, plate: 'ABC123' }),
        doc({ number: 'F010-2', fuel: true }),
        doc({ number: 'F010-3', plate: 'BZA857' }),
        doc({ number: 'F010-4' }),
    ];
    it('keeps the ones with a plate, the fuel, and the fuel without a plate', () => {
        expect(numbers(filterDocs(fuel, { ...DOC_LIST_DEFAULT, plate: 'with' }))).toEqual(['F010-1', 'F010-3']);
        expect(numbers(filterDocs(fuel, { ...DOC_LIST_DEFAULT, plate: 'fuel' }))).toEqual(['F010-1', 'F010-2']);
        expect(numbers(filterDocs(fuel, { ...DOC_LIST_DEFAULT, plate: 'fuel-without' }))).toEqual(['F010-2']);
        expect(isFiltered({ ...DOC_LIST_DEFAULT, plate: 'with' })).toBe(true);
    });
});

describe('filterDocs: CONCAR', () => {
    const docs = [
        doc({ number: 'F020-1', concar: '11-080001 (ago 2026)', concarDiff: 0 }),
        doc({ number: 'F020-2', concar: '11-080002 (ago 2026)', concarDiff: -45.39 }),
        doc({ number: 'F020-3' }),
        doc({ number: 'F020-4', origin: 'venta' }),
    ];
    it('keeps the ones in CONCAR, the purchases still to register, and the ones with another amount', () => {
        expect(numbers(filterDocs(docs, { ...DOC_LIST_DEFAULT, concar: 'in' }))).toEqual(['F020-1', 'F020-2']);
        expect(numbers(filterDocs(docs, { ...DOC_LIST_DEFAULT, concar: 'missing' }))).toEqual(['F020-3']);
        expect(numbers(filterDocs(docs, { ...DOC_LIST_DEFAULT, concar: 'diff' }))).toEqual(['F020-2']);
        expect(isFiltered({ ...DOC_LIST_DEFAULT, concar: 'missing' })).toBe(true);
    });
});

describe('CONCAR rounding', () => {
    it('recognizes the IGV CONCAR recalculates from the total, and nothing else', () => {
        // F001-18178: the supplier wrote 1207.62 + 217.38; CONCAR divides by 1.18 and keeps 217.37.
        const rounded = doc({ total: 1425, igv: 217.38, concar: '11-010237 (ene 2026)', concarDiff: 0, concarIgvDiff: -0.01 });
        // FW01-1232, a restaurant at 10 %: 480 → 436.36 + 43.64 in CONCAR, 43.63 in the XML.
        const restaurant = doc({ total: 480, igv: 43.63, concar: '11-010491 (ene 2026)', concarDiff: 0, concarIgvDiff: 0.01 });
        // F001-6494: CONCAR took 10 % on an 18 % invoice; F001-4079 (Volvito): the total itself differs.
        const wrongIgv = doc({ total: 22, igv: 3.36, concar: '11-1 (oct 2026)', concarDiff: 0, concarIgvDiff: -1.36 });
        const volvito = doc({ total: 17, igv: 1.62, concar: '11-060491 (jun 2026)', concarDiff: -6.41, concarIgvDiff: 0 });
        expect([rounded, restaurant, wrongIgv, volvito].map(concarRounding)).toEqual([true, true, false, false]);
        expect([rounded, restaurant, wrongIgv, volvito].map(concarDiffers)).toEqual([false, false, true, true]);
    });
});
