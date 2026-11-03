// The CONCAR purchase register (RSCONCAR.dbo.CT<empresa>COMPaamm, one table per month) as lines
// InroConta can match with its comprobantes. scripts/local/concar/sync.mts reads the tables, these
// functions turn each row into a line, link it to its comprobante and compare with what the v2
// base already had; guardar_concar (migration v2 017) only writes. Pure: no network, no base.

import { normalizarNumero } from '../sunat/rce.ts';

/** A row of CT0006COMPaamm as SQL Server returns it (only the columns the sync reads). */
export interface FilaConcar {
    VT_SUBDIA: string;
    VT_COMPRO: string;
    VT_CSECUE: string;
    VT_TIPDOC: string;
    VT_SERDOC: string;
    VT_NUMDOC: string;
    VT_CODANE: string;
    VT_RUC: string;
    VT_CODMON: string;
    VT_MNTOTAL: number;
    VT_USIMPOR: number;
    VT_MNAFEC: number;
    VT_MNINAF: number;
    VT_MNIGV: number;
    VT_ISC: number;
    VT_OTTRIB: number;
    VT_MNICBPE: number;
    VT_MNBAIMR: number;
    VT_MNIGVR: number;
    VT_USAFEC: number;
    VT_USINAF: number;
    VT_USIGV: number;
    VT_USISC: number;
    VT_USOTTR: number;
    VT_USICBPE: number;
    VT_USBAIMR: number;
    VT_USIGVR: number;
}

/** Every column the sync reads, in the order of FilaConcar. */
export const COLUMNAS_COMP =
    'VT_SUBDIA, VT_COMPRO, VT_CSECUE, VT_TIPDOC, VT_SERDOC, VT_NUMDOC, VT_CODANE, VT_RUC, VT_CODMON, VT_MNTOTAL, ' +
    'VT_USIMPOR, VT_MNAFEC, VT_MNINAF, VT_MNIGV, VT_ISC, VT_OTTRIB, VT_MNICBPE, VT_MNBAIMR, VT_MNIGVR, VT_USAFEC, ' +
    'VT_USINAF, VT_USIGV, VT_USISC, VT_USOTTR, VT_USICBPE, VT_USBAIMR, VT_USIGVR';

/**
 * A line of the CONCAR purchase register, in the shape guardar_concar takes (camelCase). Only what
 * InroConta has nowhere else: name, dates and exchange rate come from the comprobante.
 */
export interface LineaConcar {
    /** aamm|subdiario|asiento|secuencia|tipo|serie|número|anexo: the table's primary key, with its month. */
    id: string;
    /** yyyymm of the CONCAR table (the month it was registered in, not the document's). */
    periodo: number;
    /** subdiario-asiento, as Contabilidad looks it up: 11-080001. */
    asiento: string;
    /** emisor|tipo|SERIE|número sin ceros, as registro_compras.llave; CONCAR's code when it has no SUNAT one (BP, VR). */
    llave: string;
    /** PEN / USD */
    moneda: string;
    /** In the document's currency. */
    total: number;
    comprobanteId: string | null;
    /** |CONCAR total| minus |SUNAT total|, same currency; null when it can't be compared. */
    diferencia: number | null;
}

/** What CONCAR can change in a line (the rest is the id, or ours: the link and the difference). */
export const CAMPOS_CONCAR = ['llave', 'moneda', 'total'] as const satisfies readonly (keyof LineaConcar)[];

const MONEDA: Record<string, string> = { MN: 'PEN', US: 'USD' };

const limpio = (v: unknown) => String(v ?? '').trim();

const suma = (...xs: number[]) => Math.round(xs.reduce((a, x) => a + Number(x || 0), 0) * 100) / 100;

/**
 * The document total in soles and in dollars. VT_MNTOTAL is not always it: in the lines with
 * VT_CAL '1' (~10 % in 2026) CONCAR keeps only the IGV there. The sum of the parts is the total in
 * >99 % of the others, so it is used whenever it has something.
 */
export function totales(f: FilaConcar): { pen: number; usd: number } {
    const pen = suma(f.VT_MNAFEC, f.VT_MNINAF, f.VT_MNIGV, f.VT_ISC, f.VT_OTTRIB, f.VT_MNICBPE, f.VT_MNBAIMR, f.VT_MNIGVR);
    const usd = suma(f.VT_USAFEC, f.VT_USINAF, f.VT_USIGV, f.VT_USISC, f.VT_USOTTR, f.VT_USICBPE, f.VT_USBAIMR, f.VT_USIGVR);
    return { pen: pen || Number(f.VT_MNTOTAL), usd: usd || Number(f.VT_USIMPOR) };
}

/** CONCAR code → SUNAT code, from TAGP rows of table 06 («FACTURA … 01»: the code closes the description). */
export function tiposSunat(filas: { TCLAVE: string; TDESCRI: string }[]): Map<string, string> {
    const out = new Map<string, string>();
    for (const f of filas) {
        const m = /(\d{2})\s*$/.exec(f.TDESCRI ?? '');
        if (m) out.set(limpio(f.TCLAVE), m[1]);
    }
    return out;
}

/** The month of a table name: CT0006COMP2608 → 202608. */
export function periodoDeTabla(tabla: string): number {
    const m = /COMP(\d{2})(\d{2})$/.exec(tabla);
    if (!m) throw new Error(`no es una tabla de compras de CONCAR: ${tabla}`);
    return 200000 + Number(m[1]) * 100 + Number(m[2]);
}

/** The key of comprobante's unique (emisor, tipo, serie, número), written as registro_compras.llave. */
export const llaveComprobante = (c: { emisor_ruc: string; tipo: string; serie: string; numero: string }) =>
    [c.emisor_ruc, c.tipo, c.serie.toUpperCase(), normalizarNumero(c.numero) ?? ''].join('|');

export function lineaDeFila(f: FilaConcar, periodo: number, tipos: Map<string, string>): LineaConcar {
    const tipoConcar = limpio(f.VT_TIPDOC).toUpperCase();
    const moneda = MONEDA[limpio(f.VT_CODMON)] ?? limpio(f.VT_CODMON);
    const t = totales(f);
    const pk = [f.VT_SUBDIA, f.VT_COMPRO, f.VT_CSECUE, f.VT_TIPDOC, f.VT_SERDOC, f.VT_NUMDOC, f.VT_CODANE].map(limpio);
    return {
        id: [String(periodo).slice(2), ...pk].join('|'),
        periodo,
        asiento: `${pk[0]}-${pk[1]}`,
        llave: llaveComprobante({ emisor_ruc: limpio(f.VT_RUC), tipo: tipos.get(tipoConcar) ?? tipoConcar, serie: pk[4], numero: pk[5] }),
        moneda,
        total: moneda === 'USD' ? t.usd : t.pen,
        comprobanteId: null,
        diferencia: null,
    };
}

export interface ComprobanteParaCruce {
    id: string;
    emisor_ruc: string;
    tipo: string;
    serie: string;
    numero: string;
    moneda: string | null;
    total: number | null;
}

/**
 * The lines already linked keep their comprobante (it doesn't change unless CONCAR changes the line);
 * returns the others, the only ones the quick pass has to link.
 */
export function heredarEnlace(lineas: LineaConcar[], antes: Map<string, LineaConcar>): LineaConcar[] {
    return lineas.filter((l) => {
        const b = antes.get(l.id);
        if (!b?.comprobanteId || CAMPOS_CONCAR.some((k) => b[k] !== l[k])) return true;
        l.comprobanteId = b.comprobanteId;
        l.diferencia = b.diferencia;
        return false;
    });
}

/** Each line with the id of its comprobante and the amount difference (in place). */
export function enlazar(lineas: LineaConcar[], comprobantes: ComprobanteParaCruce[]): void {
    const por = new Map(comprobantes.map((c) => [llaveComprobante(c), c]));
    for (const l of lineas) {
        const c = por.get(l.llave);
        l.comprobanteId = c?.id ?? null;
        // Credit notes go negative in CONCAR and positive in the XML: amounts are compared without sign.
        l.diferencia = c && c.total != null && c.moneda === l.moneda ? Math.round((Math.abs(l.total) - Math.abs(Number(c.total))) * 100) / 100 : null;
    }
}

export const COLUMNAS_CONCAR = 'id, periodo, asiento, llave, moneda, total, comprobante_id, diferencia';

/** A line read back from concar_registro (snake_case) in the shape of lineaDeFila. */
export function lineaDeRegistro(r: Record<string, unknown>): LineaConcar {
    return {
        id: String(r.id),
        periodo: Number(r.periodo),
        asiento: String(r.asiento ?? ''),
        llave: String(r.llave ?? ''),
        moneda: String(r.moneda ?? ''),
        total: Number(r.total),
        comprobanteId: (r.comprobante_id as string | null) ?? null,
        diferencia: r.diferencia == null ? null : Number(r.diferencia),
    };
}

export interface CambioConcar {
    clave: string;
    tipo: 'NUEVO' | 'CAMBIO' | 'ELIMINADO';
    campo: string | null;
    antes: string | null;
    despues: string | null;
    detalle: { periodo: number; asiento: string; llave: string };
}

export interface DiferenciasConcar {
    guardar: LineaConcar[];
    borrar: string[];
    cambios: CambioConcar[];
}

/**
 * What changed between the base and the tables just read. A line is saved when anything differs
 * (a new link too), but `cambio` only gets what changed in CONCAR. Only the months in
 * `periodosLeidos` can lose lines (the quick pass reads the last months only). The first load
 * writes everything without filling `cambio`.
 */
export function diferenciasConcar(antes: Map<string, LineaConcar>, hoy: LineaConcar[], periodosLeidos: Set<number>): DiferenciasConcar {
    const primeraCarga = antes.size === 0;
    const detalle = (l: LineaConcar) => ({ periodo: l.periodo, asiento: l.asiento, llave: l.llave });
    const texto = (v: unknown) => (v == null ? null : String(v));
    const guardar: LineaConcar[] = [];
    const cambios: CambioConcar[] = [];
    const vistos = new Set<string>();
    for (const l of hoy) {
        vistos.add(l.id);
        const b = antes.get(l.id);
        if (!b) {
            guardar.push(l);
            if (!primeraCarga) cambios.push({ clave: l.id, tipo: 'NUEVO', campo: null, antes: null, despues: null, detalle: detalle(l) });
            continue;
        }
        const enConcar = CAMPOS_CONCAR.filter((k) => texto(b[k]) !== texto(l[k]));
        if (enConcar.length || b.comprobanteId !== l.comprobanteId || texto(b.diferencia) !== texto(l.diferencia)) guardar.push(l);
        for (const k of enConcar) cambios.push({ clave: l.id, tipo: 'CAMBIO', campo: k, antes: texto(b[k]), despues: texto(l[k]), detalle: detalle(l) });
    }
    const borrar: string[] = [];
    for (const [id, b] of antes)
        if (periodosLeidos.has(b.periodo) && !vistos.has(id)) {
            borrar.push(id);
            cambios.push({ clave: id, tipo: 'ELIMINADO', campo: null, antes: null, despues: null, detalle: detalle(b) });
        }
    return { guardar, borrar, cambios };
}
