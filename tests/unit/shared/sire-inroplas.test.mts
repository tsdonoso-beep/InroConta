import { describe, expect, it } from 'vitest';
import { leerPropuestaRce, unirNombrePartido } from '../../../src/shared/lib/sunat/rce.ts';
import { readSales } from '../../../src/shared/lib/sunat/rvie.ts';
import { urlArchivo, urlEstadoTicket, urlExportarPropuesta } from '../../../src/shared/lib/sunat/sire.ts';

const RUC = '20557777645';

describe('a supplier name split by its own comma', () => {
    const titles =
        'RUC,Fecha de emisión,Tipo CP/Doc.,Serie del CDP,Nro CP o Doc. Nro Inicial (Rango),Nro Doc Identidad,Apellidos Nombres/ Razón  Social,BI Gravado DG,IGV / IPM DG,Total CP,Moneda,Tipo de Cambio';

    it('is joined back, and the amounts return to their columns', () => {
        const { filas } = leerPropuestaRce(`${titles}\n${RUC},16/05/2026,54,118,177040,72205520,MOULD CO., LTD.,0.00,0.00,58.00,PEN,1.000`);
        expect(filas[0]).toMatchObject({ razonSocial: 'MOULD CO., LTD.', total: 58, moneda: 'PEN', tipoCambio: 1 });
        expect(filas[0].impuestos.baseDg).toBe(0);
    });

    it('leaves a good row, and one it cannot understand, as they came', () => {
        const good = ['X S.A.', '10', 'PEN', '1'];
        expect(unirNombrePartido(good, 0, 2)).toBe(good);
        const odd = ['X', '10', '20', '30'];
        expect(unirNombrePartido(odd, 0, 2)).toBe(odd);
    });
});

describe('the SIRE asks for each register by its own route and code', () => {
    it('purchases by default, sales when told', () => {
        const file = { nombre: 'a.zip', tipo: '1', periodo: '202611', codProceso: '1', numTicket: '9' };
        expect(urlExportarPropuesta('202611')).toContain('/rce/propuesta/web/propuesta/202611/exportacioncomprobantepropuesta');
        expect(urlExportarPropuesta('202611', 'csv', 'ventas')).toContain('/rvie/propuesta/web/propuesta/202611/exportapropuesta');
        expect([urlEstadoTicket('202611', '9'), urlArchivo(file)].every((u) => u.includes('codLibro=080000'))).toBe(true);
        expect([urlEstadoTicket('202611', '9', 'ventas'), urlArchivo(file, 'ventas')].every((u) => u.includes('codLibro=140000'))).toBe(true);
    });
});

describe('readSales', () => {
    const titles =
        'Ruc,Razon Social,Fecha de emisión,Tipo CP/Doc.,Serie del CDP,Nro CP o Doc. Nro Inicial (Rango),Nro Final (Rango),Tipo Doc Identidad,Nro Doc Identidad,' +
        'Apellidos Nombres/ Razón Social,BI Gravada,Dscto BI,IGV / IPM,Dscto IGV / IPM,Total CP,Moneda,Tipo Cambio,Fecha Emisión Doc Modificado,Tipo CP Modificado,' +
        'Serie CP Modificado,Nro CP Modificado,Tipo de Nota,Est. Comp';
    const read = (...rows: string[]) => readSales(`\uFEFF${titles}\n${rows.map((r) => `${RUC},INROPLAS,${r}`).join('\n')}`, RUC);

    it('gives an invoice in dollars its own amounts, not the soles the SIRE declares', () => {
        const { sales } = read('03/11/2026,01,F001,1585,,6,20100000001,CLIENTE UNO,31194,0,5614.92,0,36808.92,USD,3.466,,,,,,1');
        expect(sales[0].row).toMatchObject({
            numero: '1585',
            moneda: 'USD',
            total: 10620,
            igv: 1620,
            subtotal: 9000,
            fecha_emision: '2026-11-03',
            xml_estado: 'PENDIENTE',
        });
    });

    it('takes dollars without a rate as they come: they are already dollars', () => {
        const { sales } = read('24/07/2025,01,E001,9911,,B,11111111-1,CLIENTE SPA,0,0,0,0,7290,USD,,,,,,,1');
        expect(sales[0].row).toMatchObject({ total: 7290, tipo_cambio: null });
    });

    it('keeps a credit note positive, with what it modifies and a foreign client', () => {
        const { sales } = read('26/11/2026,07,E001,1278,,B,2000000001,FOREIGN CLIENT,-9654.81,0,0,0,-9654.81,USD,3.442,20/11/2026,01,E001,9996,01,1');
        expect(sales[0].row).toMatchObject({
            total: 2805,
            igv: 0,
            modifica_tipo: '01',
            modifica_serie: 'E001',
            modifica_numero: '9996',
            modifica_fecha: '2026-11-20',
        });
        expect(sales[0].client).toEqual({ ruc: '2000000001', tipo_documento: '0', razon_social: 'FOREIGN CLIENT' });
    });

    it('does not wait for the XML of a B001 boleta, nor makes up its client', () => {
        const { sales } = read('05/11/2026,03,B001,220,,,,-,40,0,7.2,0,47.2,PEN,1.000,,,,,,1');
        expect(sales[0]).toMatchObject({ client: null, row: { receptor_ruc: null, xml_estado: 'NO_APLICA', total: 47.2 } });
    });

    it('sets aside what is not a valid single document, saying why', () => {
        const { sales, rejected } = read(
            '05/11/2026,01,F001,5,,6,20100000001,X,1,0,0,0,1,PEN,1.000,,,,,,2',
            '05/11/2026,03,B001,10,20,,,-,1,0,0,0,1,PEN,1.000,,,,,,1',
        );
        expect(sales).toHaveLength(0);
        expect(rejected.map((r) => r.why)).toEqual(['estado 2 en SUNAT (no vigente)', 'resumen de boletas hasta el 20']);
    });

    it('refuses the register of another company', () => {
        expect(() => readSales(`${titles}\n20512201611,INROPRIN,05/11/2026,01,F001,5,,6,20100000001,X,1,0,0,0,1,PEN,1.000,,,,,,1`, RUC)).toThrow(/20512201611/);
    });
});
