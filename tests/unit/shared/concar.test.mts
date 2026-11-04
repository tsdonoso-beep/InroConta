import { describe, expect, it } from 'vitest';

import {
    diferenciasConcar,
    enlazar,
    heredarEnlace,
    lineaDeFila,
    type SumasAsiento,
    periodoDeTabla,
    PASADA_MAXIMA_MS,
    sinCambios,
    tiposSunat,
    type FilaConcar,
    type LineaConcar,
} from '../../../src/shared/lib/concar/registro.ts';

// TAGP 06 as CONCAR has it: the SUNAT code closes the description, padded with spaces.
const TIPOS = tiposSunat([
    { TCLAVE: 'FT', TDESCRI: 'FACTURA                                                   01' },
    { TCLAVE: 'RL', TDESCRI: 'RESUMEN DE LIQUI. ADUANAS                                 50' },
    { TCLAVE: 'BP', TDESCRI: 'BOLETA PAGO SUNAT' },
    { TCLAVE: 'VR', TDESCRI: 'VARIOS                                                      ' },
]);

const fila = (o: Partial<FilaConcar> = {}): FilaConcar => ({
    VT_SUBDIA: '11  ',
    VT_COMPRO: '080001',
    VT_CSECUE: '0002',
    VT_TIPDOC: 'FT',
    VT_SERDOC: 'f015                ',
    VT_NUMDOC: '000475',
    VT_NRODOC: 'F015-000475         ',
    VT_CODANE: '20304293111       ',
    VT_RUC: '20304293111',
    VT_CODMON: 'MN',
    VT_MNTOTAL: 1480.01,
    VT_USIMPOR: 435.3,
    VT_MNAFEC: 1254.25,
    VT_MNINAF: 0,
    VT_MNIGV: 225.76,
    VT_ISC: 0,
    VT_OTTRIB: 0,
    VT_MNICBPE: 0,
    VT_MNBAIMR: 0,
    VT_MNIGVR: 0,
    VT_USAFEC: 368.9,
    VT_USINAF: 0,
    VT_USIGV: 66.4,
    VT_USISC: 0,
    VT_USOTTR: 0,
    VT_USICBPE: 0,
    VT_USBAIMR: 0,
    VT_USIGVR: 0,
    ...o,
});

const COMP = { id: 'c1', emisor_ruc: '20304293111', tipo: '01', serie: 'F015', numero: '475', moneda: 'PEN', total: 1480, igv: 225.76 };

describe('CONCAR purchase register', () => {
    it('reads the SUNAT code from TAGP and skips the documents without one', () => {
        expect(TIPOS.get('FT')).toBe('01');
        expect(TIPOS.get('RL')).toBe('50');
        expect(TIPOS.has('BP')).toBe(false);
        expect(TIPOS.has('VR')).toBe(false);
    });

    it('takes the month from the table name', () => {
        expect(periodoDeTabla('CT0006COMP2608')).toBe(202608);
        expect(() => periodoDeTabla('CT0006COMC26')).toThrow();
    });

    it('builds the line with the registro_compras key and the amount in the document currency', () => {
        const l = lineaDeFila(fila(), 202608, TIPOS);
        expect(l.id).toBe('2608|11|080001|0002|FT|f015|000475|20304293111');
        expect([l.asiento, l.llave, l.moneda, l.total]).toEqual(['11-080001', '20304293111|01|F015|475', 'PEN', 1480.01]);
        const sinPartes = { VT_MNAFEC: 0, VT_MNIGV: 0, VT_USAFEC: 0, VT_USIGV: 0 };
        const usd = lineaDeFila(fila({ ...sinPartes, VT_CODMON: 'US', VT_MNTOTAL: 289, VT_USIMPOR: 85 }), 202608, TIPOS);
        expect([usd.moneda, usd.total]).toEqual(['USD', 85]);
        expect(lineaDeFila(fila({ VT_TIPDOC: 'BP' }), 202608, TIPOS).llave).toBe('20304293111|BP|F015|475');
    });

    it('adds the parts when CONCAR keeps only the IGV as the total (VT_CAL 1)', () => {
        const l = lineaDeFila(fila({ VT_MNTOTAL: 8.17, VT_MNAFEC: 45.39, VT_MNIGV: 8.17 }), 202605, TIPOS);
        expect(l.total).toBe(53.56);
    });

    it('links each line to its comprobante and keeps the amount difference, without sign', () => {
        const ls = [lineaDeFila(fila(), 202608, TIPOS), lineaDeFila(fila({ VT_NUMDOC: '476' }), 202608, TIPOS)];
        enlazar(ls, [COMP]);
        expect([ls[0].comprobanteId, ls[0].diferencia]).toEqual(['c1', 0.01]);
        expect([ls[1].comprobanteId, ls[1].diferencia]).toEqual([null, null]);
        const nota = lineaDeFila(fila({ VT_MNAFEC: -1360, VT_MNIGV: -244.8 }), 202601, TIPOS);
        enlazar([nota], [{ ...COMP, total: 1604.8 }]);
        expect([nota.total, nota.diferencia]).toEqual([-1604.8, 0]);
    });

    it('keeps the link of the lines CONCAR did not change and returns the rest to link', () => {
        const ya = { ...lineaDeFila(fila(), 202608, TIPOS), comprobanteId: 'c1', diferencia: 0.01 };
        const antes = new Map<string, LineaConcar>([[ya.id, ya]]);
        const igual = lineaDeFila(fila(), 202608, TIPOS);
        const otra = lineaDeFila(fila({ VT_NUMDOC: '476' }), 202608, TIPOS);
        expect(heredarEnlace([igual, otra], antes)).toEqual([otra]);
        expect([igual.comprobanteId, igual.diferencia]).toEqual(['c1', 0.01]);
        const cambiada = { ...lineaDeFila(fila(), 202608, TIPOS), total: 1500 };
        expect(heredarEnlace([cambiada], antes)).toEqual([cambiada]);
    });

    it('logs only what changed in CONCAR; deletions only in the months read', () => {
        const a = lineaDeFila(fila(), 202608, TIPOS);
        const b = lineaDeFila(fila({ VT_NUMDOC: '476' }), 202608, TIPOS);
        const viejo = lineaDeFila(fila({ VT_NUMDOC: '9' }), 202601, TIPOS);
        const antes = new Map<string, LineaConcar>([a, b, viejo].map((l) => [l.id, l]));
        const cambiada = { ...a, total: 1500 };
        const enlazada = { ...lineaDeFila(fila({ VT_NUMDOC: '9' }), 202601, TIPOS), comprobanteId: 'c9' };
        const nueva = lineaDeFila(fila({ VT_NUMDOC: '477' }), 202608, TIPOS);
        const d = diferenciasConcar(antes, [cambiada, enlazada, nueva], new Set([202608]));
        expect(d.guardar.map((l) => l.id)).toEqual([cambiada.id, enlazada.id, nueva.id]);
        expect(d.borrar).toEqual([b.id]);
        expect(d.cambios.map((c) => [c.tipo, c.campo])).toEqual([
            ['CAMBIO', 'total'],
            ['NUEVO', null],
            ['ELIMINADO', null],
        ]);
    });

    it('does not fill the change log on the first load', () => {
        const d = diferenciasConcar(new Map(), [lineaDeFila(fila(), 202608, TIPOS)], new Set([202608]));
        expect([d.guardar.length, d.cambios.length]).toEqual([1, 0]);
    });
});

// The document's sums in its entry, as the query returns them (only what each case uses).
const sumas = (o: Partial<SumasAsiento>): Map<string, SumasAsiento> =>
    new Map([['11|080001|FT|F015-000475', { hMn: 0, dMn: 0, hUs: 0, dUs: 0, igvDMn: 0, igvHMn: 0, igvDUs: 0, igvHUs: 0, ...o }]]);

describe('CONCAR entry', () => {
    it('compares the entry, not the register: an exonerated invoice the register shows in 0 is right', () => {
        // BBVA FB29-29229377 (04/11/2026): register 0, account 421201 credits 422, SUNAT 422.
        const sinParte = { VT_MNTOTAL: 0, VT_MNAFEC: 0, VT_MNIGV: 0, VT_USIMPOR: 0, VT_USAFEC: 0, VT_USIGV: 0 };
        const l = lineaDeFila(fila(sinParte), 202609, TIPOS, sumas({ hMn: 422, dMn: 422 }));
        enlazar([l], [{ ...COMP, total: 422, igv: 0 }]);
        expect([l.total, l.totalAsiento, l.igvAsiento, l.diferencia, l.diferenciaIgv]).toEqual([0, 422, 0, 0, 0]);
    });

    it('says how much the entry and its IGV differ from SUNAT', () => {
        // F001-4079 (Volvito): entry 10.59 with IGV 1.62, SUNAT 17.00 with IGV 1.62.
        const l = lineaDeFila(fila(), 202606, TIPOS, sumas({ hMn: 10.59, dMn: 8.97, igvDMn: 1.62 }));
        enlazar([l], [{ ...COMP, total: 17, igv: 1.62 }]);
        expect([l.diferencia, l.diferenciaIgv]).toEqual([-6.41, 0]);
    });

    it('reads a credit note on the other side, and falls back to the register without an entry', () => {
        const nota = lineaDeFila(fila({ VT_TIPDOC: 'NA' }), 202609, tiposSunat([{ TCLAVE: 'NA', TDESCRI: 'NOTA DE CREDITO 07' }]), sumas({}));
        expect(nota.totalAsiento).toBeNull();
        const conAsiento = new Map([['11|080001|NA|F015-000475', { ...sumas({}).get('11|080001|FT|F015-000475')!, dMn: 5799.66, igvHMn: 884.69 }]]);
        const n2 = lineaDeFila(fila({ VT_TIPDOC: 'NA' }), 202609, tiposSunat([{ TCLAVE: 'NA', TDESCRI: 'NOTA DE CREDITO 07' }]), conAsiento);
        expect([n2.totalAsiento, n2.igvAsiento]).toEqual([5799.66, 884.69]);
        const sin = lineaDeFila(fila(), 202608, TIPOS);
        enlazar([sin], [COMP]);
        expect([sin.totalAsiento, sin.diferencia, sin.diferenciaIgv]).toEqual([null, 0.01, null]);
    });

    it('does not log the entry read for the first time as a change in CONCAR', () => {
        const antes = lineaDeFila(fila(), 202608, TIPOS);
        const hoy = lineaDeFila(fila(), 202608, TIPOS, sumas({ hMn: 1480.01, igvDMn: 225.76 }));
        const d = diferenciasConcar(new Map([[antes.id, antes]]), [hoy], new Set([202608]));
        expect([d.guardar.length, d.cambios.length]).toEqual([1, 0]);
    });
});

describe('sinCambios', () => {
    const estado = { pasada: 1_000, huellas: { 202609: 'a', 202610: 'b' } };

    it('stops only with the same months, the same fingerprints and a recent read', () => {
        expect(sinCambios(estado, { 202609: 'a', 202610: 'b' }, 2_000)).toBe(true);
        expect(sinCambios(estado, { 202609: 'a', 202610: 'c' }, 2_000)).toBe(false);
        expect(sinCambios(estado, { 202609: 'a', 202610: 'b', 202611: 'd' }, 2_000)).toBe(false);
        expect(sinCambios(estado, { 202610: 'b' }, 2_000)).toBe(false);
    });

    it('reads again without a state or after the hour', () => {
        expect(sinCambios(null, { 202609: 'a' }, 2_000)).toBe(false);
        expect(sinCambios(estado, { 202609: 'a', 202610: 'b' }, 1_000 + PASADA_MAXIMA_MS)).toBe(false);
    });
});
