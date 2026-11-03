// The vehicle plate of an invoice (src/shared/lib/sunat/placa.ts): the rules of Carga CONCAR
// (src/glosa.py) over a text, and where the XML carries it (property 7000, notes, descriptions).
import { describe, expect, it } from 'vitest';
import { leerComprobanteXml } from '../../../src/shared/lib/sunat/cpe-xml.ts';
import { claveDePlaca, esCombustible, placaDe, placasDeLinea, placasEnTexto } from '../../../src/shared/lib/sunat/placa.ts';

describe('placasEnTexto', () => {
    it('reads the plate next to the word PLACA, with or without the dash, and the O read for a 0', () => {
        expect(placasEnTexto('DIESEL B5 S50 PLACA: abc123')).toEqual(['ABC123']);
        expect(placasEnTexto('Placa N° CFY-7O8')).toEqual(['CFY708']);
        expect(placasEnTexto('PEAJE PLACA A1B 234')).toEqual(['A1B234']);
    });
    it('reads the ABC-123 form without the word, but not RUC-123 nor a series', () => {
        expect(placasEnTexto('GASOHOL 90 - BZA-857')).toEqual(['BZA857']);
        expect(placasEnTexto('RUC-123 IGV-018')).toEqual([]);
        expect(placasEnTexto('F001-123')).toEqual([]);
        expect(placasEnTexto(null, '', undefined)).toEqual([]);
    });
    it('gives each plate once, the labelled ones first', () => {
        expect(placasEnTexto('BZA-857', 'PLACA CFY798', 'BZA-857')).toEqual(['CFY798', 'BZA857']);
    });
    it('makes a search key without the dash', () => {
        expect(claveDePlaca(' abc-123 ')).toBe('ABC123');
    });
});

describe('placasDeLinea (04/11/2026: product codes are not plates)', () => {
    it('takes the ABC-123 form only on a fuel or toll line; «PLACA» anywhere', () => {
        expect([
            placasDeLinea('TUBO PVC-110 X 3 M'),
            placasDeLinea('KIT-250 DE CIENCIAS'),
            placasDeLinea('USB-300 32GB'),
            placasDeLinea('DIESEL B5 S50 BZA-857'),
            placasDeLinea('PEAJE CHILCA ABC-123'),
            placasDeLinea('SERVICIO DE TRASLADO PLACA: D4E-567'),
        ]).toEqual([[], [], [], ['BZA857'], ['ABC123'], ['D4E567']]);
    });
    it('reads no plate off an invoice of products whose codes look like one', () => {
        expect(placaDe({ propiedades: [], notas: ['OC 0200-2026 · LOTE ABC-123'], descripciones: ['TUBO PVC-110', 'CODO PVC-090'] })).toBe('');
    });
});

describe('placaDe', () => {
    it('trusts the 7000 property, then the notes and the descriptions', () => {
        expect(placaDe({ propiedades: ['ABC-123'], notas: ['PLACA D4E567'], descripciones: ['DIESEL'] })).toBe('ABC123 / D4E567');
        expect(placaDe({ propiedades: [], notas: [], descripciones: ['GASOHOL 90 PLACA BZA857'] })).toBe('BZA857');
        expect(placaDe({ propiedades: ['-'], notas: [], descripciones: [] })).toBe('');
    });
});

describe('leerComprobanteXml: the plate', () => {
    const xml = (line: string, note = '') => `<?xml version="1.0"?>
<Invoice xmlns:cbc="urn:cbc" xmlns:cac="urn:cac">
  <cbc:ID>F001-123</cbc:ID><cbc:IssueDate>2026-10-20</cbc:IssueDate>${note}
  <cbc:InvoiceTypeCode>01</cbc:InvoiceTypeCode><cbc:DocumentCurrencyCode>PEN</cbc:DocumentCurrencyCode>
  <cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="GLL">10</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount>150.00</cbc:LineExtensionAmount>
    <cac:Item>${line}</cac:Item>
  </cac:InvoiceLine>
</Invoice>`;

    it('comes from the 7000 property of the item', () => {
        const prop =
            '<cbc:Description>DIESEL B5 S50</cbc:Description><cac:AdditionalItemProperty><cbc:Name>Gastos Art. 37 Renta: Número de Placa</cbc:Name><cbc:NameCode>7000</cbc:NameCode><cbc:Value>ABC-123</cbc:Value></cac:AdditionalItemProperty>';
        expect(leerComprobanteXml(xml(prop)).placa).toBe('ABC123');
    });
    it('comes from a note or the description, and is null when there is none', () => {
        expect(leerComprobanteXml(xml('<cbc:Description>DIESEL</cbc:Description>', '<cbc:Note>PLACA: D4E-567</cbc:Note>')).placa).toBe('D4E567');
        expect(leerComprobanteXml(xml('<cbc:Description>GASOHOL 90 PLACA BZA857</cbc:Description>')).placa).toBe('BZA857');
        expect(leerComprobanteXml(xml('<cbc:Description>TONER HP</cbc:Description>')).placa).toBeNull();
    });
});

describe('esCombustible', () => {
    it('is fuel by what the item says', () => {
        expect(['Diésel B5 S50', 'GASOHOL 95 PLUS', 'GASOLINA 90', 'DB5 UV', 'PETROLEO D2', 'GNV', 'GLP VEHICULAR', 'COMBUSTIBLE'].map(esCombustible)).toEqual(
            Array(8).fill(true),
        );
    });
    it('is not fuel by the unit, by short codes nor by words that mean something else (04/11/2026)', () => {
        expect(
            [
                'PINTURA ESMALTE BLANCO', // sold in gallons
                'CAMARA D2 CON TRIPODE',
                'GARANTIA PREMIUM 24 MESES',
                'IMPRESORA REGULAR 10 PPM',
                'BALON DE GLP 10 KG',
                'DERIVADOS DEL PETROLEO',
                'PLANCHA INCOMBUSTIBLE',
                'MATERIAL NO COMBUSTIBLE',
                'GRUPO ELECTROGENO DIESEL 20 KW',
                'TONER HP',
            ].map(esCombustible),
        ).toEqual(Array(10).fill(false));
    });
});
