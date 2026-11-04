// What a desktop app (Carga CONCAR…) may read of the base through /api/apps/<codigo>/datos/<conjunto>:
// the padrón of the RUCs we deal with, SUNAT's SSCO list, the purchase register (SIRE) with the
// OC each invoice is tied to, and CONCAR's own purchase register (what is already loaded there). Only this, never the whole base: the apps have no session and live in
// the accountants' PCs, so they get a token per app instead of the secret key (reunión 27/10/2026).

export type AppDataSet = 'padron' | 'ssco' | 'sire' | 'concar';
export const APP_DATA_SETS: readonly AppDataSet[] = ['padron', 'ssco', 'sire', 'concar'];

/** A RUC's card, with what Carga CONCAR checks (state, condition, Nuevo RUS by the ficha). */
export interface PadronRow {
    ruc: string;
    razon_social: string | null;
    estado: string | null;
    condicion: string | null;
    tipo_contribuyente: string | null;
    fecha_baja: string | null;
    comprobantes_impresion: unknown;
    emision_electronica: unknown;
    /** When the full Consulta RUC ficha was read (null: never). */
    ficha_consultada_en: string | null;
    buen_contribuyente: boolean | null;
    agente_retencion: boolean | null;
}

export interface SscoRow {
    ruc: string;
    razon_social: string;
    resolucion: string;
    firme_desde: string | null;
    publicado_el: string | null;
}

/** Where CONCAR has a document (concar_registro, copied by pnpm concar:sync). */
export interface ConcarLine {
    /** yyyymm of the CONCAR table it was registered in. */
    periodo: number;
    /** subdiario-asiento, 11-080001. */
    asiento: string;
    /** What CONCAR says, in the document's currency. */
    total: number | null;
    /** |CONCAR| minus |SUNAT|; null when it can't be compared. */
    diferencia: number | null;
}

/** One line of CONCAR's purchase register (concar_registro), with or without a SUNAT document: a quarter of
 *  them have none (handwritten receipts, RH, tickets, DUA), and Carga CONCAR must not load those twice either. */
export interface ConcarRow extends ConcarLine {
    /** emisor|SUNAT type|SERIE|number without leading zeros, the key of registro_compras. */
    llave: string;
    moneda: string | null;
}

/** A received document of the purchase register (its latest SIRE line), its OCs and where it is in CONCAR. */
export interface SireRow {
    periodo: number | null;
    proveedor_ruc: string;
    proveedor_nombre: string | null;
    tipo_comprobante: string;
    serie: string;
    numero: string;
    fecha_emision: string | null;
    moneda: string | null;
    total: number | null;
    base_dg: number | null;
    igv_dg: number | null;
    base_dgng: number | null;
    igv_dgng: number | null;
    base_dng: number | null;
    igv_dng: number | null;
    estado: string | null;
    /** The OCs the robots tied it to (comprobante_oc), «0200-2026», «172-2026». */
    oc: string[];
    /** Their cost centres, «PROY-2024-032 PRONIED…», without repeats. */
    centro_costo: string[];
    /** Its lines in CONCAR's purchase register: empty = still to register (do not load it twice). */
    concar: ConcarLine[];
}

/** One page: `siguiente` is the next page's number, or null when this was the last. */
export interface AppDataPage<T> {
    conjunto: AppDataSet;
    pagina: number;
    filas: T[];
    siguiente: number | null;
    leido_en: string;
}

/** Rows per page: the base hands at most 1000 per request. */
export const APP_DATA_PAGE = 1000;
