// One document per invoice, from the detail lines (one per item).
//
// The port of the «docs» part of datosCompactosVista_ (apps-script/inroconta/VistaEjecutiva.gs).
// Same rules, so the app and the Apps Script view cannot disagree: tests/unit/modules proves it
// on the same tab.
import { fechaCorta, nombreDeTipo } from '../../../../shared/lib/export/comprobantes-sunat.ts';
import type { FilaDetalleCpe } from '../../../../shared/lib/export/items-sunat.ts';
import { esCombustible } from '../../../../shared/lib/sunat/placa.ts';
import { nameCase, sentenceCase } from '../../../../shared/text.ts';
import { driveId, kindOf, type Doc, type Origin } from '../entities/Doc.ts';

const round2 = (n: number) => Math.round(n * 100) / 100;
const signed = (isNote: boolean, n: number | null | undefined) => (n == null || isNaN(n) ? null : round2((isNote ? -1 : 1) * Math.abs(n)));
const text = (v: string | null | undefined) => (v ?? '').trim();

const ORIGIN: Record<string, Origin> = { RECIBIDO: 'compra', EMITIDO: 'venta' };

/** Series and number as the document shows them (F001-123): «00000123» and «123» are one invoice. */
const keyOf = (f: FilaDetalleCpe) =>
    [
        f.proveedorRuc,
        nombreDeTipo(f.tipoComprobante),
        text(f.serie).toUpperCase(),
        text(f.numero).replace(/^0+(?=\d)/, ''),
        ORIGIN[f.origen ?? ''] ?? 'otro',
    ].join('|');

/**
 * What a document is, in words, by its SUNAT type (catálogo 01): «Factura», «Recibo de servicios
 * públicos»… so nothing reads as a bare «Comprobante» or a code. The sheet keeps the code.
 */
const TYPE_NAMES: Record<string, string> = {
    '01': 'Factura',
    '02': 'Recibo por honorarios',
    '03': 'Boleta',
    '05': 'Boleto aéreo',
    '06': 'Carta de porte aéreo',
    '07': 'Nota de crédito',
    '08': 'Nota de débito',
    '10': 'Recibo de arrendamiento',
    '11': 'Póliza de bolsa',
    '12': 'Ticket',
    '13': 'Documento de banco o seguro',
    '14': 'Recibo de servicios públicos',
    '15': 'Boleto de transporte',
    '16': 'Boleto de viaje',
    '18': 'Documento de AFP',
    '23': 'Póliza de adjudicación',
    '37': 'Documento de operador',
    '46': 'Formulario de SUNAT',
    '50': 'DUA de importación',
    '52': 'Despacho simplificado de importación',
    '53': 'Declaración de mensajería (courier)',
    '87': 'Nota de crédito especial',
    '88': 'Nota de débito especial',
    '91': 'Comprobante de no domiciliado',
    '97': 'Nota de crédito de no domiciliado',
    '98': 'Nota de débito de no domiciliado',
};

export function typeLabel(code: string, kind: Doc['kind']): string {
    const c = code.padStart(2, '0');
    return TYPE_NAMES[c] ?? (kind === 'O' ? `Comprobante (tipo ${code || '?'})` : '');
}

export function documentsFromLines(rows: FilaDetalleCpe[]): Doc[] {
    const seen = new Set<string>();
    const docs: Doc[] = [];
    // A document is fuel if any of its lines is, not only the first one; only a purchase (a sale of
    // INROPRIN is never «fuel without a plate»). The item that made it fuel goes with it, to show why.
    const fuel = new Map<string, string>();
    for (const f of rows) if (f.origen === 'RECIBIDO' && esCombustible(f.descripcion) && !fuel.has(keyOf(f))) fuel.set(keyOf(f), (f.descripcion ?? '').trim());
    for (const f of rows) {
        if (!f.proveedorRuc && !f.serie) continue;
        const typeName = nombreDeTipo(f.tipoComprobante);
        const origin = ORIGIN[f.origen ?? ''] ?? 'otro';
        const key = keyOf(f);
        if (seen.has(key)) continue;
        seen.add(key);

        const kind = kindOf(typeName);
        const isNote = kind === 'C';
        // The other party: the supplier of a purchase, the CUSTOMER of a sale (the «proveedor»
        // columns are always who issued it, INROPRIN itself on a sale: 04/11/2026).
        const sale = origin === 'venta' && !!text(f.clienteRuc);
        // A DUA's amounts are in soles even when the SIRE line says USD (src/shared/lib/sunat/dua.ts).
        const currency = kind === 'U' ? 'PEN' : text(f.moneda) || 'PEN';
        const oc = text(f.ocCarpeta);
        const proofStatus = text(f.detraccionConstanciaEstado);
        docs.push({
            period: text(f.periodo),
            origin,
            ruc: sale ? text(f.clienteRuc) : text(f.proveedorRuc),
            name: nameCase(sale ? f.clienteNombre : f.proveedorNombre),
            issuerRuc: text(f.proveedorRuc),
            typeName: typeLabel(text(f.tipoComprobante), kind),
            kind,
            currency,
            total: round2((isNote ? -1 : 1) * Math.abs(f.totalComprobante ?? 0)),
            detraction: round2(f.detraccionMonto ?? 0),
            oc,
            ocLegajo: text(f.legajoOc),
            ocPayment: sentenceCase(f.situacionPagoOc),
            ocFolder: driveId(f.carpetaOcUrl),
            costCenter: text(f.centroCostoCg) === '-' ? '' : nameCase(f.centroCostoCg),
            isImport: /COMEX|IMPORTA/i.test(text(f.areaOc)) || oc.split(' / ').some((o) => /^\d{3}-\d{4}$/.test(o.trim())),
            number: `${text(f.serie).toUpperCase()}-${text(f.numero).replace(/^0+(?=\d)/, '')}`,
            issuedOn: fechaCorta(f.fechaEmision),
            pdf: driveId(f.enlacePdf),
            xml: driveId(f.enlaceXml),
            totalPen: signed(isNote, currency === 'PEN' ? f.totalComprobante : f.totalSoles),
            taxBase: signed(isNote, f.baseGravada),
            igv: signed(isNote, f.igvComprobante),
            untaxed: signed(isNote, f.noGravado),
            detractionIssue: text(f.detraccionRevisar),
            exchangeRate: currency === 'PEN' ? 1 : (f.tipoCambio ?? null),
            detractionProof:
                text(f.detraccionConstancia) || proofStatus
                    ? {
                          constancia: text(f.detraccionConstancia),
                          paidOn: fechaCorta(f.detraccionFechaPago ?? null),
                          deposited: f.detraccionDepositado ?? null,
                          pdf: driveId(f.detraccionPdf),
                          html: driveId(f.detraccionHtml),
                          status: proofStatus,
                      }
                    : null,
            // The plate only matters on what is bought (fuel, tolls).
            plate: origin === 'compra' ? text(f.placa) : '',
            fuel: fuel.has(key),
            fuelItem: fuel.get(key) ?? '',
            concar: text(f.concar),
            concarDiff: f.concarDiferencia ?? null,
            concarIgvDiff: f.concarDiferenciaIgv ?? null,
            concarRegister: f.concarRegistro ?? null,
            duaNumber: kind === 'U' ? text(f.duaNumero) : '',
        });
    }
    return docs;
}
