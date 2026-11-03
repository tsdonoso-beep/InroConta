// The robot's kardex on the wire (/api/kardex/movimientos), from the server to the browser: one
// array per row and every repeated text (vouchers, projects, products, people…) once, in a
// dictionary, as the documents travel (comprobantes/application/wire.ts). ~22 000 rows. Pure:
// tests/unit/modules checks that decode(encode(x)) is x.
import type { KardexRow } from '../domain/entities/Kardex.ts';

const TEXT = [
    'id',
    'voucher',
    'registeredOn',
    'operatedOn',
    'movement',
    'operation',
    'annex',
    'document',
    'order',
    'project',
    'site',
    'responsible',
    'sku',
    'product',
    'unit',
] as const;

export interface WireKardex {
    v: 1;
    readAt: string;
    dict: string[];
    /** TEXT codes, then inQty and outQty. */
    rows: number[][];
}

export function encodeKardexRows(rows: KardexRow[], readAt: string): WireKardex {
    const dict: string[] = [];
    const index = new Map<string, number>();
    const code = (t: string) => {
        let i = index.get(t);
        if (i === undefined) index.set(t, (i = dict.push(t) - 1));
        return i;
    };
    return { v: 1, readAt, dict, rows: rows.map((r) => [...TEXT.map((k) => code(r[k])), r.inQty, r.outQty]) };
}

export function decodeKardexRows(w: WireKardex): { rows: KardexRow[]; readAt: string } {
    const rows = w.rows.map((a) => {
        const r = {} as Record<(typeof TEXT)[number], string>;
        TEXT.forEach((k, i) => (r[k] = w.dict[a[i]] ?? ''));
        return { ...r, inQty: a[TEXT.length] ?? 0, outQty: a[TEXT.length + 1] ?? 0 } satisfies KardexRow;
    });
    return { rows, readAt: w.readAt };
}
