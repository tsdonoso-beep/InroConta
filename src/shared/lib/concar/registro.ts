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
    /** «SERIE-NÚMERO» as the entry writes it (DNUMDOC): the way to the document's own lines there. */
    VT_NRODOC: string;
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
    'VT_SUBDIA, VT_COMPRO, VT_CSECUE, VT_TIPDOC, VT_SERDOC, VT_NUMDOC, VT_NRODOC, VT_CODANE, VT_RUC, VT_CODMON, VT_MNTOTAL, ' +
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
    /** What CONCAR's purchase register shows, in the document's currency (0 for what was registered as exonerated). */
    total: number;
    /** The document's total in its entry (migration v2 018); null when the entry was not found. */
    totalAsiento: number | null;
    /** The IGV in its entry (account 40111…). */
    igvAsiento: number | null;
    comprobanteId: string | null;
    /** |entry total (or register total, without entry)| minus |SUNAT total|, same currency; null when it can't be compared. */
    diferencia: number | null;
    /** |entry IGV| minus |SUNAT IGV|: what matters when the IGV is declared. */
    diferenciaIgv: number | null;
}

/** What CONCAR can change in a line (the rest is the id, or ours: the link and the difference). */
export const CAMPOS_CONCAR = ['llave', 'moneda', 'total', 'totalAsiento', 'igvAsiento'] as const satisfies readonly (keyof LineaConcar)[];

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

/**
 * The sums of one document's lines in its entry (CT0006COMDaa), by side, in soles and in dollars.
 * `h`/`d`: the accounts owed to the supplier (POR_PAGAR); `igvD`/`igvH`: the IGV (40111…).
 */
export interface SumasAsiento {
    hMn: number;
    dMn: number;
    hUs: number;
    dUs: number;
    igvDMn: number;
    igvHMn: number;
    igvDUs: number;
    igvHUs: number;
}

/**
 * What the company owes the supplier for the document: 421… invoices, 424… fees, 431… related
 * companies, and 4017… the income tax withheld from a fee receipt (part of its gross amount). Not
 * every credit line: an advance applied (422…), the stock variation (611…) or a rounding (639…)
 * also go there and are not the document's total.
 */
const POR_PAGAR = ['421', '424', '431', '4017'];

/** The sums of every document in one month's entries: one row per subdiario, asiento, type and number. */
export function consultaAsientos(comd: string, comp: string): string {
    const resto = `(${POR_PAGAR.map((c) => `d.DCUENTA LIKE '${c}%'`).join(' OR ')})`;
    const igv = `d.DCUENTA LIKE '40111%'`;
    const sum = (lado: string, cuentas: string, col: string, as: string) => `SUM(CASE WHEN d.DDH = '${lado}' AND ${cuentas} THEN d.${col} ELSE 0 END) AS ${as}`;
    const sumas = [
        sum('H', resto, 'DMNIMPOR', 'hMn'),
        sum('D', resto, 'DMNIMPOR', 'dMn'),
        sum('H', resto, 'DUSIMPOR', 'hUs'),
        sum('D', resto, 'DUSIMPOR', 'dUs'),
        sum('D', igv, 'DMNIMPOR', 'igvDMn'),
        sum('H', igv, 'DMNIMPOR', 'igvHMn'),
        sum('D', igv, 'DUSIMPOR', 'igvDUs'),
        sum('H', igv, 'DUSIMPOR', 'igvHUs'),
    ];
    return (
        `SELECT d.DSUBDIA, d.DCOMPRO, d.DTIPDOC, RTRIM(d.DNUMDOC) AS DNUMDOC, ${sumas.join(', ')} FROM ${comd} d ` +
        `WHERE EXISTS (SELECT 1 FROM ${comp} c WHERE c.VT_SUBDIA = d.DSUBDIA AND c.VT_COMPRO = d.DCOMPRO) ` +
        `GROUP BY d.DSUBDIA, d.DCOMPRO, d.DTIPDOC, RTRIM(d.DNUMDOC)`
    );
}

/** A one-row fingerprint of a month: the register's lines and what the sums of consultaAsientos read from the entries. */
export function consultaHuella(comd: string | null, comp: string): string {
    const registro = `(SELECT CAST(COUNT(*) AS varchar(12)) + ':' + CAST(ISNULL(CHECKSUM_AGG(BINARY_CHECKSUM(${COLUMNAS_COMP})), 0) AS varchar(12)) FROM ${comp})`;
    if (!comd) return `SELECT ${registro} AS huella`;
    const asientos =
        `(SELECT CAST(COUNT(*) AS varchar(12)) + ':' + CAST(ISNULL(CHECKSUM_AGG(BINARY_CHECKSUM(d.DSUBDIA, d.DCOMPRO, d.DTIPDOC, d.DNUMDOC, d.DCUENTA, d.DDH, d.DMNIMPOR, d.DUSIMPOR)), 0) AS varchar(12)) ` +
        `FROM ${comd} d WHERE EXISTS (SELECT 1 FROM ${comp} c WHERE c.VT_SUBDIA = d.DSUBDIA AND c.VT_COMPRO = d.DCOMPRO))`;
    return `SELECT ${registro} + '|' + ${asientos} AS huella`;
}

/** What the last saved pass saw: when it ran, and the fingerprint of each month it read. */
export interface EstadoConcar {
    pasada: number;
    huellas: Record<string, string>;
}

/** A fingerprint can't see everything (and SUNAT's comprobantes arrive on their own): read in full at least this often. */
export const PASADA_MAXIMA_MS = 60 * 60 * 1000;

/** True when the quick pass can stop: the same months with the same fingerprints, and a real read within the hour. */
export function sinCambios(estado: EstadoConcar | null, huellas: Record<string, string>, ahora: number): boolean {
    if (!estado || ahora - estado.pasada >= PASADA_MAXIMA_MS) return false;
    const meses = Object.keys(huellas);
    return meses.length === Object.keys(estado.huellas).length && meses.every((m) => estado.huellas[m] === huellas[m]);
}

/** Where a register line and its document's sums meet: subdiario|asiento|type|SERIE-NÚMERO. */
export const claveAsiento = (subdia: unknown, compro: unknown, tipdoc: unknown, nrodoc: unknown) => [subdia, compro, tipdoc, nrodoc].map(limpio).join('|');

/**
 * The document's total and IGV in its entry. What is owed to the supplier goes on the credit side
 * (on the debit side in a credit note) and the IGV on the other: that side is the total even when
 * the register shows 0 or only the part it recognizes.
 */
export function asientoDe(s: SumasAsiento | undefined, nota: boolean, moneda: string): { total: number | null; igv: number | null } {
    if (!s) return { total: null, igv: null };
    const [h, d, igvD, igvH] = moneda === 'USD' ? [s.hUs, s.dUs, s.igvDUs, s.igvHUs] : [s.hMn, s.dMn, s.igvDMn, s.igvHMn];
    const total = suma(nota ? d : h);
    return total ? { total, igv: suma(nota ? igvH - igvD : igvD - igvH) } : { total: null, igv: null };
}

export function lineaDeFila(f: FilaConcar, periodo: number, tipos: Map<string, string>, asientos?: Map<string, SumasAsiento>): LineaConcar {
    const tipoConcar = limpio(f.VT_TIPDOC).toUpperCase();
    const tipo = tipos.get(tipoConcar) ?? tipoConcar;
    const moneda = MONEDA[limpio(f.VT_CODMON)] ?? limpio(f.VT_CODMON);
    const t = totales(f);
    const pk = [f.VT_SUBDIA, f.VT_COMPRO, f.VT_CSECUE, f.VT_TIPDOC, f.VT_SERDOC, f.VT_NUMDOC, f.VT_CODANE].map(limpio);
    const a = asientoDe(asientos?.get(claveAsiento(f.VT_SUBDIA, f.VT_COMPRO, f.VT_TIPDOC, f.VT_NRODOC)), tipo === '07', moneda);
    return {
        id: [String(periodo).slice(2), ...pk].join('|'),
        periodo,
        asiento: `${pk[0]}-${pk[1]}`,
        llave: llaveComprobante({ emisor_ruc: limpio(f.VT_RUC), tipo, serie: pk[4], numero: pk[5] }),
        moneda,
        total: moneda === 'USD' ? t.usd : t.pen,
        totalAsiento: a.total,
        igvAsiento: a.igv,
        comprobanteId: null,
        diferencia: null,
        diferenciaIgv: null,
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
    igv: number | null;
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
        l.diferenciaIgv = b.diferenciaIgv;
        return false;
    });
}

// Credit notes go negative in CONCAR and positive in the XML: amounts are compared without sign.
const dif = (concar: number, sunat: number) => Math.round((Math.abs(concar) - Math.abs(sunat)) * 100) / 100;

/** Each line with the id of its comprobante and its differences with SUNAT (in place): the entry's, or the register's without one. */
export function enlazar(lineas: LineaConcar[], comprobantes: ComprobanteParaCruce[]): void {
    const por = new Map(comprobantes.map((c) => [llaveComprobante(c), c]));
    for (const l of lineas) {
        const c = por.get(l.llave);
        l.comprobanteId = c?.id ?? null;
        const comparable = !!c && c.moneda === l.moneda;
        l.diferencia = comparable && c.total != null ? dif(l.totalAsiento ?? l.total, Number(c.total)) : null;
        l.diferenciaIgv = comparable && c.igv != null && l.igvAsiento != null ? dif(l.igvAsiento, Number(c.igv)) : null;
    }
}

export const COLUMNAS_CONCAR = 'id, periodo, asiento, llave, moneda, total, total_asiento, igv_asiento, comprobante_id, diferencia, diferencia_igv';

const numero = (v: unknown) => (v == null ? null : Number(v));

/** A line read back from concar_registro (snake_case) in the shape of lineaDeFila. */
export function lineaDeRegistro(r: Record<string, unknown>): LineaConcar {
    return {
        id: String(r.id),
        periodo: Number(r.periodo),
        asiento: String(r.asiento ?? ''),
        llave: String(r.llave ?? ''),
        moneda: String(r.moneda ?? ''),
        total: Number(r.total),
        totalAsiento: numero(r.total_asiento),
        igvAsiento: numero(r.igv_asiento),
        comprobanteId: (r.comprobante_id as string | null) ?? null,
        diferencia: numero(r.diferencia),
        diferenciaIgv: numero(r.diferencia_igv),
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
        const nuestro = b.comprobanteId !== l.comprobanteId || texto(b.diferencia) !== texto(l.diferencia) || texto(b.diferenciaIgv) !== texto(l.diferenciaIgv);
        if (enConcar.length || nuestro) guardar.push(l);
        // A field read for the first time (the entry, since migration 018) is not a change in CONCAR.
        for (const k of enConcar.filter((k) => b[k] != null))
            cambios.push({ clave: l.id, tipo: 'CAMBIO', campo: k, antes: texto(b[k]), despues: texto(l[k]), detalle: detalle(l) });
    }
    const borrar: string[] = [];
    for (const [id, b] of antes)
        if (periodosLeidos.has(b.periodo) && !vistos.has(id)) {
            borrar.push(id);
            cambios.push({ clave: id, tipo: 'ELIMINADO', campo: null, antes: null, despues: null, detalle: detalle(b) });
        }
    return { guardar, borrar, cambios };
}
