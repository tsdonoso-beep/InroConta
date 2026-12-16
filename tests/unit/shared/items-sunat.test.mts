// The DETALLE tab (src/shared/lib/export/items-sunat.ts): «RUC cliente | Cliente» sit next to «Proveedor», and
// what INROPRIN did not issue is a purchase, so its customer is INROPRIN.
import { describe, expect, it } from 'vitest';
import {
    ADUANAS,
    CABECERAS_ITEMS,
    clienteDe,
    filasItemsSunat,
    proveedorDe,
    TIPOS_ITEMS,
    type FilaDetalleCpe,
} from '../../../src/shared/lib/export/items-sunat.ts';

const fila = (extra: Partial<FilaDetalleCpe>) => ({ proveedorRuc: '20100000001', proveedorNombre: 'ACME S.A.C.', ...extra }) as FilaDetalleCpe;

describe('clienteDe', () => {
    it('is INROPRIN on a purchase without a receiver', () => {
        expect(clienteDe(fila({}))).toEqual({ ruc: '20512201611', nombre: 'INDUSTRIAS ROLAND PRINT S.A.C.' });
    });

    it('keeps the receiver the XML names', () => {
        expect(clienteDe(fila({ proveedorRuc: '20512201611', clienteRuc: '20600000002', clienteNombre: 'CLIENTE S.A.' }))).toEqual({
            ruc: '20600000002',
            nombre: 'CLIENTE S.A.',
        });
    });

    it('stays empty on a sale without a receiver', () => {
        expect(clienteDe(fila({ proveedorRuc: '20512201611' }))).toEqual({ ruc: '', nombre: '' });
        expect(clienteDe(fila({ origen: 'EMITIDO', proveedorRuc: '20557777645' }))).toEqual({ ruc: '', nombre: '' });
    });
});

describe('filasItemsSunat', () => {
    it('puts «RUC cliente | Cliente» right after «Proveedor», once, with a type per column', () => {
        const [cabecera, primera] = filasItemsSunat([fila({})]);
        const i = cabecera.indexOf('Proveedor');
        expect(cabecera.slice(i - 1, i + 3)).toEqual(['RUC proveedor', 'Proveedor', 'RUC cliente', 'Cliente']);
        expect(cabecera.filter((c) => c === 'RUC cliente')).toHaveLength(1);
        expect(primera[i + 1]).toBe('20512201611');
        expect(primera[i + 2]).toBe('INDUSTRIAS ROLAND PRINT S.A.C.');
        expect(primera).toHaveLength(CABECERAS_ITEMS.length);
        expect(TIPOS_ITEMS).toHaveLength(CABECERAS_ITEMS.length);
    });
});

describe('proveedorDe', () => {
    it('is Aduanas on a DUA, and INROPRIN is its customer', () => {
        const dua = fila({ tipoComprobante: '53', proveedorRuc: '0', proveedorNombre: 'INDUSTRIAS ROLAND PRINT S.A.C' });
        expect(proveedorDe(dua)).toEqual(ADUANAS);
        expect(clienteDe(dua).ruc).toBe('20512201611');
    });

    it('is Aduanas on a DUA that SUNAT sends with INROPRIN as issuer', () => {
        const dua = fila({ tipoComprobante: '53', proveedorRuc: '20512201611', proveedorNombre: 'INROPRIN' });
        expect(proveedorDe(dua)).toEqual(ADUANAS);
        expect(clienteDe(dua).ruc).toBe('20512201611');
    });

    it('keeps the issuer on any other document', () => {
        expect(proveedorDe(fila({}))).toEqual({ ruc: '20100000001', nombre: 'ACME S.A.C.' });
    });
});
