// The SIRE's sales register (RVIE proposal) as rows of the v2 base. Pure: no network, no database.
//
// Same file format as the purchases' (rce.ts), other columns. Three things of it:
//   - amounts are in SOLES whatever the currency says (10,620 USD at 3.466 comes as 36,808.92), and
//     the base keeps a document in its own currency, as its XML does: they are divided back.
//     Without a rate (July 2025, exports) they already come in the document's currency;
//   - a credit note comes negative and the base keeps it positive, as its XML does;
//   - a client without a name comes as «-».
import { aFecha, aNumero, codigoTipo, normalizar, normalizarNumero, partirCsv, separadorDe, unirNombrePartido } from './rce.ts';

export interface SaleRow {
    empresa_ruc: string;
    origen: 'EMITIDO';
    emisor_ruc: string;
    receptor_ruc: string | null;
    tipo: string;
    serie: string;
    numero: string;
    fecha_emision: string | null;
    moneda: string;
    tipo_cambio: number | null;
    subtotal: number | null;
    igv: number | null;
    total: number | null;
    tipo_nota: string | null;
    modifica_tipo: string | null;
    modifica_serie: string | null;
    modifica_numero: string | null;
    modifica_fecha: string | null;
    /** NO_APLICA: SUNAT's API does not give the XML of a B-series boleta. */
    xml_estado: 'PENDIENTE' | 'NO_APLICA';
}
export interface Sale {
    row: SaleRow;
    client: { ruc: string; tipo_documento: string; razon_social: string | null } | null;
}
export interface RejectedSale {
    doc: string;
    why: string;
}

const COLUMNS = {
    owner: 'ruc',
    date: 'fecha de emision',
    type: 'tipo cp doc',
    series: 'serie del cdp',
    number: 'nro cp o doc nro inicial rango',
    last: 'nro final rango',
    clientType: 'tipo doc identidad',
    clientId: 'nro doc identidad',
    clientName: 'apellidos nombres razon social',
    igv: 'igv ipm',
    igvDiscount: 'dscto igv ipm',
    total: 'total cp',
    currency: 'moneda',
    rate: 'tipo cambio',
    noteOf: 'tipo de nota',
    modDate: 'fecha emision doc modificado',
    modType: 'tipo cp modificado',
    modSeries: 'serie cp modificado',
    modNumber: 'nro cp modificado',
    state: 'est comp',
} as const;
type Column = keyof typeof COLUMNS;

const round2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;
/** The identity types `contribuyente` takes; any other (B: foreign tax id) is «other document». */
const documentType = (t: string) => (/^[1467A]$/.test(t) ? t : '0');

/** The sales of one month. Throws if the file is not a sales register of `company`. */
export function readSales(text: string, company: string): { sales: Sale[]; rejected: RejectedSale[] } {
    const clean = text.replace(/^\uFEFF/, '');
    const [titles = [], ...records] = partirCsv(clean, separadorDe(clean.split(/\r?\n/, 1)[0] ?? ''));
    const names = titles.map(normalizar);
    const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, v]) => [k, names.indexOf(v)])) as Record<Column, number>;
    const missing = (Object.keys(at) as Column[]).filter((k) => at[k] < 0);
    if (missing.length) throw new Error(`Al registro de ventas le faltan columnas: ${missing.map((k) => COLUMNS[k]).join(', ')}`);

    const sales: Sale[] = [];
    const rejected: RejectedSale[] = [];
    for (const record of records) {
        const cells = unirNombrePartido(record, at.clientName, at.currency);
        const get = (c: Column) => (cells[at[c]] ?? '').trim();
        const type = codigoTipo(get('type'));
        const series = get('series').toUpperCase();
        const number = normalizarNumero(get('number'))?.replace(/^0+(?=\d)/, '') ?? '';
        const currency = get('currency').toUpperCase();
        const doc = `${type ?? '?'} ${series}-${number}`;
        if (get('owner') !== company) throw new Error(`El registro de ventas es de ${get('owner') || 'otro RUC'}, no de ${company}`);
        const no = (why: string) => void rejected.push({ doc, why });
        if (!type || !series || !number) {
            no('sin tipo, serie o número');
            continue;
        }
        if (!/^[A-Z]{3}$/.test(currency)) {
            no(`moneda ilegible «${currency}»`);
            continue;
        }
        const last = normalizarNumero(get('last'))?.replace(/^0+(?=\d)/, '');
        if (last && last !== number) {
            no(`resumen de boletas hasta el ${last}`);
            continue;
        }
        if (get('state') !== '1') {
            no(`estado ${get('state') || 'vacío'} en SUNAT (no vigente)`);
            continue;
        }
        const rate = currency === 'PEN' ? 1 : aNumero(get('rate'));
        const own = (soles: number | null) => (soles === null ? null : round2(Math.abs(soles) / (rate || 1)));
        const total = own(aNumero(get('total')));
        const igv = own((aNumero(get('igv')) ?? 0) - Math.abs(aNumero(get('igvDiscount')) ?? 0));
        const id = get('clientId').replace(/^-$/, '');
        const name = get('clientName').replace(/^-+$/, '');
        const modNumber = normalizarNumero(get('modNumber'))?.replace(/^0+(?=\d)/, '') || null;
        sales.push({
            client: id ? { ruc: id, tipo_documento: documentType(get('clientType')), razon_social: name || null } : null,
            row: {
                empresa_ruc: company,
                origen: 'EMITIDO',
                emisor_ruc: company,
                receptor_ruc: id || null,
                tipo: type,
                serie: series,
                numero: number,
                fecha_emision: aFecha(get('date')),
                moneda: currency,
                tipo_cambio: rate,
                subtotal: total === null ? null : round2(total - (igv ?? 0)),
                igv,
                total,
                tipo_nota: get('noteOf') || null,
                modifica_tipo: modNumber ? codigoTipo(get('modType')) : null,
                modifica_serie: modNumber ? get('modSeries').toUpperCase() || null : null,
                modifica_numero: modNumber,
                modifica_fecha: modNumber ? aFecha(get('modDate')) : null,
                xml_estado: type === '03' && !series.startsWith('E') ? 'NO_APLICA' : 'PENDIENTE',
            },
        });
    }
    return { sales, rejected };
}
