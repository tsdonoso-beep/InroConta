// The Almacén kardex as the Kardex screen shows it: the summary per month of operation (kardex_mes)
// and every change the robot saw from one reading to the next (cambio, entidad 'kardex'), with
// whether its month had already closed when it was seen (migration v2 016,
// src/shared/lib/kardex/movimientos.ts).

export interface KardexMonth {
    /** yyyy-mm of the operation date. */
    month: string;
    movements: number;
    vouchers: number;
    /** Quantities, all units together. */
    inQty: number;
    outQty: number;
    voided: number;
}

export type KardexChangeType = 'NUEVO' | 'CAMBIO' | 'ELIMINADO';

export interface KardexChange {
    id: number;
    /** The kardex row (its ID in Almacén's app). */
    key: string;
    type: KardexChangeType;
    /** Which column changed (CAMBIO only), as movimientos.ts names it: salida, fechaOperacion… */
    field: string;
    before: string;
    after: string;
    /** yyyy-mm of the movement ('' if it has no operation date). */
    month: string;
    /** Its month had already ended when the change was seen: it moves a closing. */
    closedMonth: boolean;
    voucher: string;
    movement: string;
    sku: string;
    product: string;
    project: string;
    responsible: string;
    /** ISO instant it was seen. */
    at: string;
    /** What the row was when the change was seen (only in the changes noted since 03/11/2026). */
    operation: string;
    inQty: number | null;
    outQty: number | null;
}

export interface KardexRead {
    months: KardexMonth[];
    /** The last DAYS days, newest first. */
    changes: KardexChange[];
    /** ISO instant of the last finished reading; '' if the robot never read it. */
    lastReadAt: string;
    /** ISO instant of the first one: the history of changes starts there. */
    firstReadAt: string;
    readAt: string;
}

/** How far back the screen reads the changes. */
export const KARDEX_DAYS = 365;

/** One row of the kardex (one product of a voucher): the robot's (kardex_movimiento) or an uploaded Excel's. */
export interface KardexRow {
    /** The row's ID in Almacén's app; '' in an Excel (Contabilidad's download has none). */
    id: string;
    voucher: string;
    /** yyyy-mm-dd, or yyyy-mm-ddTHH:MM:SS when the source has the time (the Excel does). */
    registeredOn: string;
    /** yyyy-mm-dd */
    operatedOn: string;
    movement: string;
    operation: string;
    annex: string;
    document: string;
    order: string;
    project: string;
    site: string;
    responsible: string;
    sku: string;
    product: string;
    unit: string;
    inQty: number;
    outQty: number;
}

export type KardexDiffKind = 'NUEVO' | 'CAMBIO' | 'ELIMINADO';

/** A column that changed between two moments. */
export interface FieldChange {
    field: string;
    before: string;
    after: string;
}

/**
 * What happened to ONE movement between two moments (the user's download and now, or two dates),
 * net: a row that was added and changed is one NUEVO; one added and deleted is nothing.
 */
export interface KardexDiff {
    kind: KardexDiffKind;
    voucher: string;
    sku: string;
    product: string;
    /** yyyy-mm of the movement (the older one if it moved from a month to another). */
    month: string;
    /** That month had ended when the change happened (or, for an Excel, before today). */
    closedMonth: boolean;
    movement: string;
    operation: string;
    responsible: string;
    project: string;
    /** The product's unit (GLN, KG, UNIDAD…): quantities of different units are never added. */
    unit: string;
    fields: FieldChange[];
    /** How much the change moved: + it added, − it took away; null when it is not known. */
    inDelta: number | null;
    outDelta: number | null;
    /** ISO instant it was seen ('' for an Excel comparison). */
    at: string;
}
