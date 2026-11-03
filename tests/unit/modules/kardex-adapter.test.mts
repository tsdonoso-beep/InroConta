// The Kardex adapter (src/modules/kardex/infrastructure/SupabaseKardexAdapter.ts) over fake reads:
// a change of the base (cambio, entidad 'kardex') and a row (kardex_movimiento) as the screen gets
// them, the quantities of the changes noted since 03/11/2026, and the first and last readings.
import { ok } from 'neverthrow';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const ROWS: Record<string, Record<string, unknown>[]> = {
    kardex_mes: [{ mes: '2026-10', movimientos: 306, vales: 29, ingresos: '52874.0000', salidas: '87740.0000', anulados: 0 }],
    'cambio (kardex)': [
        {
            id: 12,
            clave: 'K1',
            tipo: 'CAMBIO',
            campo: 'salida',
            antes: '4',
            despues: '6',
            ocurrido_en: '2026-11-03T16:47:00+00:00',
            detalle: {
                mes: '2026-09',
                mesCerrado: true,
                vale: 'VS-1',
                movimiento: 'SALIDA',
                sku: 'SKU-1',
                producto: 'PINTURA',
                proyecto: '',
                responsable: 'JOSÉ',
                operacion: 'VENTA',
                ingreso: null,
                salida: 6,
            },
        },
        // Noted before the quantities were kept.
        {
            id: 3,
            clave: 'K2',
            tipo: 'NUEVO',
            campo: null,
            antes: null,
            despues: null,
            ocurrido_en: '2026-10-30T06:17:00+00:00',
            detalle: { mes: '2026-10', mesCerrado: false },
        },
    ],
    kardex_movimiento: [
        {
            id: 'K1',
            vale: 'VS-1',
            fecha_registro: '2026-09-10',
            fecha_operacion: '2026-09-10',
            movimiento: 'SALIDA',
            operacion: 'VENTA',
            anexo: null,
            numero_documento: null,
            numero_orden: null,
            proyecto: null,
            sede: 'LIMA',
            responsable: 'JOSÉ',
            sku: 'SKU-1',
            producto: 'PINTURA',
            unidad: 'GLN',
            ingreso: null,
            salida: '6.0000',
        },
    ],
};

vi.mock('../../../src/shared/supabase/tables.ts', () => ({
    all: async (what: string) => ok(ROWS[what] ?? []),
    // The last reading first (descending), then the first one.
    one: vi
        .fn()
        .mockResolvedValueOnce(ok([{ terminada_en: '2026-11-03T16:47:00+00:00' }]))
        .mockResolvedValueOnce(ok([{ terminada_en: '2026-10-29T06:17:00+00:00' }])),
}));

const { SupabaseKardexAdapter } = await import('../../../src/modules/kardex/infrastructure/SupabaseKardexAdapter.ts');

describe('SupabaseKardexAdapter', () => {
    it('reads the months, the changes with their quantities when they have them, and the first and last readings', async () => {
        const r = (await new SupabaseKardexAdapter().read('20512201611', 365))._unsafeUnwrap();
        expect(r.months).toEqual([{ month: '2026-10', movements: 306, vouchers: 29, inQty: 52874, outQty: 87740, voided: 0 }]);
        expect(r.changes[0]).toMatchObject({
            id: 12,
            key: 'K1',
            type: 'CAMBIO',
            field: 'salida',
            month: '2026-09',
            closedMonth: true,
            operation: 'VENTA',
            inQty: null,
            outQty: 6,
        });
        expect(r.changes[1]).toMatchObject({ key: 'K2', type: 'NUEVO', field: '', voucher: '', operation: '', inQty: null, outQty: null, closedMonth: false });
        expect([r.lastReadAt, r.firstReadAt]).toEqual(['2026-11-03T16:47:00+00:00', '2026-10-29T06:17:00+00:00']);
    });

    it('reads the whole kardex as rows, quantities as numbers and nulls as empty', async () => {
        const rows = (await new SupabaseKardexAdapter().rows('20512201611'))._unsafeUnwrap();
        expect(rows).toEqual([
            {
                id: 'K1',
                voucher: 'VS-1',
                registeredOn: '2026-09-10',
                operatedOn: '2026-09-10',
                movement: 'SALIDA',
                operation: 'VENTA',
                annex: '',
                document: '',
                order: '',
                project: '',
                site: 'LIMA',
                responsible: 'JOSÉ',
                sku: 'SKU-1',
                product: 'PINTURA',
                unit: 'GLN',
                inQty: 0,
                outQty: 6,
            },
        ]);
    });
});
