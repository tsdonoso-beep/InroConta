// The kardex comparisons (src/modules/kardex/domain/policies): the Excel Contabilidad downloads
// read by its headers, against the robot's kardex; the robot's changes since a date, net per row;
// the analytics of both; the late registrations; and the rows on the wire.
import { describe, expect, it } from 'vitest';
import { decodeKardexRows, encodeKardexRows } from '../../../src/modules/kardex/application/wire.ts';
import type { KardexChange, KardexRow } from '../../../src/modules/kardex/domain/entities/Kardex.ts';
import { analyzeKardex, lateRegistrations } from '../../../src/modules/kardex/domain/policies/analytics.ts';
import { compareKardex, diffsFromChanges, previousMonth, withClosing } from '../../../src/modules/kardex/domain/policies/compare.ts';
import { cellDate, headerKey, kardexFromSheet, pickKardexSheet } from '../../../src/modules/kardex/domain/policies/excel.ts';

// The headers as Contabilidad's download has them (KARDEX_INROPRIN_2026.xlsx), in their order, with
// their accents and stray spaces.
const HEAD = [
    'VALE DE ALMACEN',
    'FECHA REGISTRO',
    'FECHA OPERACIÓN',
    'TIPO DE MOVIMIENTO',
    'TIPO DE OPERACIÓN',
    'TIPO ANEXO',
    'DESCRIPCION',
    'TIPO DOCUMENTO',
    'NUMERO DOCUMENTO',
    'TIPO DE ORDEN',
    'NUMERO ORDEN',
    'PROYECTO',
    'SEDE        ',
    'RESPONSABLE DE REGISTRO',
    'RECEPCIONADO POR',
    'I.E',
    'CODIGO ANTERIOR  ',
    'CODIGO SIDIGE',
    'DESCRIPCIÓN DE SKU',
    'UNDIDAD DE MEDIDA',
    'NOMBRE DE CONTROL',
    'CODIGO DE PROYECTO',
    'OBSERVACIONES',
    'UBICACIÓN',
    'INGRESO',
    'SALIDA',
    'NETO',
];
const line = (vale: string, reg: Date | number | string, op: Date | number | string, mov: string, sku: string, ing: number | null, sal: number | null) => {
    const r: (string | number | Date | null)[] = HEAD.map(() => null);
    const put = (h: string, v: string | number | Date | null) => (r[HEAD.indexOf(h)] = v);
    put('VALE DE ALMACEN', vale);
    put('FECHA REGISTRO', reg);
    put('FECHA OPERACIÓN', op);
    put('TIPO DE MOVIMIENTO', mov);
    put('TIPO DE OPERACIÓN', mov === 'INGRESO' ? 'COMPRA NACIONAL' : 'VENTA');
    put('PROYECTO', 'PRONIED');
    put('RESPONSABLE DE REGISTRO', 'CARLOS ARCE');
    put('CODIGO SIDIGE', sku);
    put('DESCRIPCIÓN DE SKU', `PRODUCTO ${sku}`);
    put('INGRESO', ing);
    put('SALIDA', sal);
    return r;
};

const row = (p: Partial<KardexRow>): KardexRow => ({
    id: '',
    voucher: 'VS-1',
    registeredOn: '2026-09-10',
    operatedOn: '2026-09-10',
    movement: 'SALIDA',
    operation: 'VENTA',
    annex: '',
    document: '',
    order: '',
    project: 'PRONIED',
    site: '',
    responsible: 'CARLOS ARCE',
    sku: 'SKU-1',
    product: 'PRODUCTO SKU-1',
    unit: '',
    inQty: 0,
    outQty: 4,
    ...p,
});

describe('the Excel by its headers', () => {
    it('finds the columns by name, wherever they are, under a title row', () => {
        const swapped = [...HEAD].reverse();
        const reversed = (r: unknown[]) => [...r].reverse();
        const sheet = [
            ['KARDEX DE ALMACÉN'],
            swapped,
            reversed(line('VS-1', new Date(Date.UTC(2026, 9, 2, 14, 28, 26)), '10/09/2026', 'SALIDA', 'SKU-1', null, 4)),
        ];
        const k = kardexFromSheet(sheet as never);
        expect(k.missing).toEqual([]);
        expect(k.downloadedAt).toBe('2026-10-02T14:28:26');
        expect(k.rows[0]).toMatchObject({
            voucher: 'VS-1',
            operatedOn: '2026-09-10',
            movement: 'SALIDA',
            sku: 'SKU-1',
            inQty: 0,
            outQty: 4,
            responsible: 'CARLOS ARCE',
        });
    });
    it('says which required columns are missing, and skips the rows without voucher or code', () => {
        expect(kardexFromSheet([['VALE DE ALMACEN', 'CODIGO SIDIGE', 'INGRESO']]).missing).toEqual(['FECHA OPERACIÓN', 'TIPO DE MOVIMIENTO', 'SALIDA']);
        const k = kardexFromSheet([HEAD, line('VS-1', 46275, 46275, 'SALIDA', 'SKU-1', null, 4), line('', 46275, 46275, 'SALIDA', '', null, 1), []] as never);
        expect([k.rows.length, k.skipped]).toEqual([1, 1]);
    });
    it('reads dates as Date, serial or text, and keys headers without accents or spaces', () => {
        expect([cellDate(46275), cellDate('02/11/2026 14:28'), cellDate('2026-11-02'), cellDate('no'), headerKey(' Fecha  Operación ')]).toEqual([
            '2026-09-10',
            '2026-11-02T14:28:00',
            '2026-11-02',
            '',
            'FECHA OPERACION',
        ]);
    });
    it('picks the KARDEX tab of the workbook, else the first with the headers', () => {
        const sheets = [
            { sheet: 'LINEAMIENTOS', data: [['LINEAMIENTOS']] },
            { sheet: 'LISTADO', data: [['CODIGO SIDIGE', 'STOCK']] },
            { sheet: 'KARDEX', data: [HEAD] },
        ];
        expect(pickKardexSheet(sheets as never)?.sheet).toBe('KARDEX');
        expect(pickKardexSheet(sheets.slice(0, 2) as never)).toBeNull();
    });
});

describe('compareKardex (the file then, the robot now)', () => {
    const file = [
        row({}),
        row({ voucher: 'VS-2', outQty: 10 }),
        row({ voucher: 'VS-2', outQty: 3 }), // the same code twice in a voucher
        row({ voucher: 'VS-3', sku: 'SKU-9', operatedOn: '2026-08-01' }),
        row({ voucher: 'OLD', operatedOn: '2024-05-05' }), // a month the robot does not have
        row({ voucher: 'VS-7', operatedOn: '2026-08-15' }),
    ];
    const now = [
        row({ id: 'K1' }),
        row({ id: 'K2', voucher: 'VS-2', outQty: 3 }),
        row({ id: 'K3', voucher: 'VS-2', outQty: 12 }),
        row({ id: 'K4', voucher: 'VS-4', operatedOn: '2026-10-30', registeredOn: '2026-11-01' }),
        row({ id: 'K5', voucher: 'VS-7', operatedOn: '2026-08-15' }),
    ];
    const r = compareKardex(file, now, '2026-11-03');

    it('pairs within voucher and code: equal rows cancel, the leftover with the most alike is a change', () => {
        expect(r.same).toBe(3);
        const changed = r.diffs.find((d) => d.kind === 'CAMBIO')!;
        expect([changed.voucher, changed.fields, changed.outDelta, changed.closedMonth]).toEqual([
            'VS-2',
            [{ field: 'Salida', before: '10', after: '12' }],
            2,
            true,
        ]);
    });
    it('says what is new and what was deleted, and leaves out the months the robot does not have', () => {
        expect(r.diffs.map((d) => [d.kind, d.voucher, d.month, d.closedMonth, d.inDelta, d.outDelta])).toEqual([
            ['NUEVO', 'VS-4', '2026-10', true, 0, 4],
            ['CAMBIO', 'VS-2', '2026-09', true, 0, 2],
            ['ELIMINADO', 'VS-3', '2026-08', true, 0, -4],
        ]);
        expect([r.notInBase, r.skippedRows]).toEqual([['2024-05'], 1]);
    });
});

describe('diffsFromChanges (since a date, net per row)', () => {
    const ch = (id: number, p: Partial<KardexChange>): KardexChange => ({
        id,
        key: 'K1',
        type: 'CAMBIO',
        field: 'salida',
        before: '4',
        after: '6',
        month: '2026-09',
        closedMonth: true,
        voucher: 'VS-1',
        movement: 'SALIDA',
        sku: 'SKU-1',
        product: 'PINTURA',
        project: 'PRONIED',
        responsible: 'ALMACÉN',
        at: `2026-11-0${id}T15:00:00.000Z`,
        operation: 'VENTA',
        inQty: 0,
        outQty: 6,
        ...p,
    });
    const changes = [
        ch(1, {}),
        ch(2, { before: '6', after: '9' }),
        ch(3, { key: 'K2', type: 'NUEVO', field: '', before: '', after: '', outQty: 2 }),
        ch(4, { key: 'K2', type: 'ELIMINADO', field: '', before: '', after: '', outQty: 2 }),
        ch(5, { key: 'K3', type: 'ELIMINADO', field: '', before: '', after: '', outQty: 7 }),
        ch(6, { key: 'K4', field: 'proyecto', before: 'A', after: 'B' }),
        ch(7, { key: 'K4', field: 'proyecto', before: 'B', after: 'A' }),
    ];
    it('keeps the first before and the last after, and drops what came and went', () => {
        const d = diffsFromChanges(changes, '2026-11-01T00:00:00.000Z');
        expect(d.map((x) => [x.kind, x.voucher, x.fields, x.outDelta])).toEqual([
            ['CAMBIO', 'VS-1', [{ field: 'Salida', before: '4', after: '9' }], 5],
            ['ELIMINADO', 'VS-1', [], -7],
        ]);
    });
    it('counts only what was seen since the date', () => {
        expect(diffsFromChanges(changes, '2026-11-02T00:00:00.000Z')[0].fields).toEqual([{ field: 'Salida', before: '6', after: '9' }]);
    });
});

describe('analyzeKardex and lateRegistrations', () => {
    it('adds up per month, product, person and operation', () => {
        const r = compareKardex(
            [row({}), row({ voucher: 'VS-5', sku: 'SKU-2', outQty: 1 })],
            [row({ outQty: 9 }), row({ voucher: 'VS-6', operatedOn: '2026-11-02' })],
            '2026-11-03',
        );
        const a = analyzeKardex(r.diffs);
        expect([a.totals.total, a.totals.new, a.totals.changed, a.totals.deleted, a.totals.closed, a.totals.closedMonths]).toEqual([3, 1, 1, 1, 2, 1]);
        expect(a.months.map((m) => [m.month, m.closed, m.outDelta])).toEqual([
            ['2026-11', false, 4],
            ['2026-09', true, 4],
        ]);
        expect(a.skus.map((s) => [s.sku, s.net])).toEqual([
            ['SKU-1', -5],
            ['SKU-2', 1],
        ]);
        expect(a.responsibles).toEqual([expect.objectContaining({ name: 'CARLOS ARCE', total: 3 })]);
    });
    it('finds the rows registered in a later month than their operation', () => {
        const l = lateRegistrations([
            row({ operatedOn: '2026-03-20', registeredOn: '2026-05-02T10:00:00' }),
            row({ operatedOn: '2026-03-21', registeredOn: '2026-04-01' }),
            row({ operatedOn: '2026-03-22', registeredOn: '2026-03-22' }),
            row({ operatedOn: '', registeredOn: '2026-03-22' }),
        ]);
        expect([l.total, l.late]).toEqual([4, 2]);
        expect(l.months).toEqual([
            {
                month: '2026-03',
                rows: 3,
                late: 2,
                maxGap: 2,
                registeredIn: [
                    { month: '2026-04', rows: 1 },
                    { month: '2026-05', rows: 1 },
                ],
            },
        ]);
    });
});

describe('the rows on the wire', () => {
    it('decodes what it encodes', () => {
        const rows = [row({ id: 'K1' }), row({ id: 'K2', voucher: 'VS-2', inQty: 1.5, outQty: 0 })];
        expect(decodeKardexRows(encodeKardexRows(rows, 'x')).rows).toEqual(rows);
    });
});

describe('«mes cerrado» as Contabilidad closes, and no mixed units', () => {
    it('re-marks the months up to the last closing, and knows the month before', () => {
        const items = [
            { month: '2026-10', closedMonth: true },
            { month: '2026-09', closedMonth: false },
            { month: '', closedMonth: true },
        ];
        expect(withClosing(items, '2026-09').map((x) => x.closedMonth)).toEqual([false, true, false]);
        expect([previousMonth('2026-11-03'), previousMonth('2027-01-02')]).toEqual(['2026-10', '2026-12']);
    });
    it('counts products and vouchers per month, and keeps each product with its unit', () => {
        const r = compareKardex(
            [row({ unit: 'GLN' }), row({ voucher: 'VS-5', sku: 'SKU-2', unit: 'KG', outQty: 1 })],
            [row({ unit: 'GLN', outQty: 9 }), row({ voucher: 'VS-5', sku: 'SKU-2', unit: 'KG', outQty: 2 })],
            '2026-11-03',
        );
        const a = analyzeKardex(r.diffs);
        expect([a.totals.products, a.totals.vouchers, a.months[0].products, a.months[0].vouchers]).toEqual([2, 2, 2, 2]);
        expect(a.skus.map((s) => [s.sku, s.unit, s.net])).toEqual([
            ['SKU-1', 'GLN', -5],
            ['SKU-2', 'KG', -1],
        ]);
    });
});
