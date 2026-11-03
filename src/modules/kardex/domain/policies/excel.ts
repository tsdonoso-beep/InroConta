// The kardex Excel Contabilidad downloads (KARDEX_INROPRIN_2026.xlsx, pestaña KARDEX) as rows. The
// columns are found by their HEADER, not their position: accents, case and stray spaces aside
// («FECHA OPERACIÓN», «SEDE        », «UNDIDAD DE MEDIDA» as Almacén wrote it), so a column that moves
// or is renamed slightly still reads. Pure: the browser reads the file (read-excel-file) and gives
// this the cells.
import type { KardexRow } from '../entities/Kardex.ts';

type Cell = string | number | boolean | Date | null | undefined;

/** «Fecha Operación » → «FECHA OPERACION». */
export const headerKey = (h: unknown) =>
    String(h ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ')
        .trim();

type Field = Exclude<keyof KardexRow, 'id'>;

/** Each field and the headers it may come under (headerKey form), the first one found wins. */
const COLUMNS: [Field, string[]][] = [
    ['voucher', ['VALE DE ALMACEN', 'VALE']],
    ['registeredOn', ['FECHA REGISTRO', 'FECHA DE REGISTRO']],
    ['operatedOn', ['FECHA OPERACION', 'FECHA DE OPERACION']],
    ['movement', ['TIPO DE MOVIMIENTO', 'MOVIMIENTO']],
    ['operation', ['TIPO DE OPERACION', 'OPERACION']],
    ['annex', ['DESCRIPCION', 'ANEXO']],
    ['document', ['NUMERO DOCUMENTO', 'NUMERO DE DOCUMENTO']],
    ['order', ['NUMERO ORDEN', 'NUMERO DE ORDEN']],
    ['project', ['PROYECTO']],
    ['site', ['SEDE']],
    ['responsible', ['RESPONSABLE DE REGISTRO', 'RESPONSABLE']],
    ['sku', ['CODIGO SIDIGE', 'SKU']],
    ['product', ['DESCRIPCION DE SKU', 'PRODUCTO']],
    ['unit', ['UNDIDAD DE MEDIDA', 'UNIDAD DE MEDIDA', 'UNIDAD']],
    ['inQty', ['INGRESO']],
    ['outQty', ['SALIDA']],
];

/** Without these the file is not a kardex (or not the right tab). */
const REQUIRED: Field[] = ['voucher', 'operatedOn', 'movement', 'sku', 'inQty', 'outQty'];
const LABEL: Partial<Record<Field, string>> = {
    voucher: 'VALE DE ALMACEN',
    operatedOn: 'FECHA OPERACIÓN',
    movement: 'TIPO DE MOVIMIENTO',
    sku: 'CODIGO SIDIGE',
    inQty: 'INGRESO',
    outQty: 'SALIDA',
};

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A cell as a date: a Date (read-excel-file gives the sheet's own clock in UTC), an Excel serial
 * number, «dd/mm/yyyy [hh:mm[:ss]]» or ISO. «yyyy-mm-dd», or «yyyy-mm-ddTHH:MM:SS» when it has a
 * time that is not midnight; '' when it is not a date.
 */
export function cellDate(v: Cell): string {
    let d: Date | null = null;
    if (v instanceof Date) d = v;
    else if (typeof v === 'number' && v > 20000 && v < 80000) d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400) * 1000);
    else if (typeof v === 'string') {
        const t = v.trim();
        let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(t);
        if (m) d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
        else if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(t)))
            d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
    }
    if (!d || Number.isNaN(d.getTime())) return '';
    const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const h = d.getUTCHours(),
        mi = d.getUTCMinutes(),
        s = d.getUTCSeconds();
    return h || mi || s ? `${day}T${pad(h)}:${pad(mi)}:${pad(s)}` : day;
}

const text = (v: Cell) => (v == null ? '' : v instanceof Date ? cellDate(v) : String(v).replace(/\s+/g, ' ').trim());
const qty = (v: Cell) => {
    const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, ''));
    return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
};

export interface ExcelKardex {
    rows: KardexRow[];
    /** The newest «FECHA REGISTRO» of the file: about when it was downloaded. '' if none. */
    downloadedAt: string;
    /** The required columns not found (then `rows` is empty). */
    missing: string[];
    /** Rows without a voucher or code (blank or notes), skipped. */
    skipped: number;
}

/**
 * The kardex rows of a sheet. The header is the first of the first 15 rows that names the voucher
 * and the code (the sheet may have a title above).
 */
export function kardexFromSheet(cells: Cell[][]): ExcelKardex {
    const at = cells.slice(0, 15).findIndex((r) => {
        const keys = (r ?? []).map(headerKey);
        return keys.includes('VALE DE ALMACEN') && keys.includes('CODIGO SIDIGE');
    });
    if (at < 0) return { rows: [], downloadedAt: '', missing: ['VALE DE ALMACEN', 'CODIGO SIDIGE'], skipped: 0 };
    const keys = cells[at].map(headerKey);
    const col = new Map<Field, number>();
    for (const [field, names] of COLUMNS) {
        const i = names.map((n) => keys.indexOf(n)).find((x) => x >= 0);
        if (i != null) col.set(field, i);
    }
    const missing = REQUIRED.filter((f) => !col.has(f)).map((f) => LABEL[f] ?? f);
    if (missing.length) return { rows: [], downloadedAt: '', missing, skipped: 0 };
    const get = (r: Cell[], f: Field) => (col.has(f) ? r[col.get(f)!] : null);
    const rows: KardexRow[] = [];
    let skipped = 0,
        downloadedAt = '';
    for (const r of cells.slice(at + 1)) {
        if (!r) continue;
        const voucher = text(get(r, 'voucher'));
        const sku = text(get(r, 'sku'));
        if (!voucher || !sku) {
            if (r.some((c) => text(c) !== '')) skipped++;
            continue;
        }
        const registeredOn = cellDate(get(r, 'registeredOn'));
        if (registeredOn > downloadedAt) downloadedAt = registeredOn;
        rows.push({
            id: '',
            voucher,
            registeredOn,
            operatedOn: cellDate(get(r, 'operatedOn')).slice(0, 10),
            movement: text(get(r, 'movement')).toUpperCase(),
            operation: text(get(r, 'operation')).toUpperCase(),
            annex: text(get(r, 'annex')),
            document: text(get(r, 'document')).toUpperCase(),
            order: text(get(r, 'order')),
            project: text(get(r, 'project')),
            site: text(get(r, 'site')),
            responsible: text(get(r, 'responsible')),
            sku,
            product: text(get(r, 'product')),
            unit: text(get(r, 'unit')),
            inQty: qty(get(r, 'inQty')),
            outQty: qty(get(r, 'outQty')),
        });
    }
    return { rows, downloadedAt, missing: [], skipped };
}

/** Of a workbook's sheets, the one that is the kardex: «KARDEX» if it has the headers, else the first that has them. */
export function pickKardexSheet<S extends { sheet: string; data: Cell[][] }>(sheets: S[]): S | null {
    const ok = (s: S) => kardexFromSheet(s.data.slice(0, 16)).missing.length === 0;
    return sheets.find((s) => headerKey(s.sheet) === 'KARDEX' && ok(s)) ?? sheets.find(ok) ?? null;
}
