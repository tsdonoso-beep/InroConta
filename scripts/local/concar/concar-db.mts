// Read-only access to CONCAR (RSCONCAR on the office SQL Server). Only SELECT, with READ
// UNCOMMITTED so a read never holds a lock while Contabilidad registers. The login comes from
// CONCAR_SQL_SERVER/USER/PASSWORD or, on Gabo's PC, the read-only portal's SQLCMDSERVER/USER/PASSWORD.

import sql from 'mssql';

import {
    claveAsiento,
    COLUMNAS_COMP,
    consultaAsientos,
    consultaHuella,
    lineaDeFila,
    periodoDeTabla,
    tiposSunat,
    type FilaConcar,
    type LineaConcar,
    type SumasAsiento,
} from '../../../src/shared/lib/concar/registro.ts';

function env(...names: string[]): string {
    for (const n of names) {
        const v = (process.env[n] ?? '').trim();
        if (v) return v;
    }
    throw new Error(`falta ${names.join(' o ')} en el entorno`);
}

export interface Concar {
    servidor: string;
    /** yyyymm of every purchase-register table of the company, oldest first. */
    periodos(): Promise<number[]>;
    /** CONCAR document code → SUNAT code (TAGP, table 06). */
    tipos(): Promise<Map<string, string>>;
    /** The register lines of a month, each with its document's total and IGV in the entry. */
    lineas(periodo: number, tipos: Map<string, string>): Promise<LineaConcar[]>;
    /** One row that changes when the month's lines or entries change, without bringing them over. */
    huella(periodo: number): Promise<string>;
    cerrar(): Promise<void>;
}

/** `empresa` is CONCAR's company code (0006 = INROPRIN). */
export async function abrirConcar(empresa: string): Promise<Concar> {
    if (!/^\d{4}$/.test(empresa)) throw new Error(`código de empresa de CONCAR inválido: ${empresa}`);
    const servidor = env('CONCAR_SQL_SERVER', 'SQLCMDSERVER');
    const pool = await new sql.ConnectionPool({
        server: servidor,
        user: env('CONCAR_SQL_USER', 'SQLCMDUSER'),
        password: env('CONCAR_SQL_PASSWORD', 'SQLCMDPASSWORD'),
        database: process.env.CONCAR_SQL_DATABASE?.trim() || 'RSCONCAR',
        options: { encrypt: false, trustServerCertificate: true, readOnlyIntent: true },
        connectionTimeout: 15_000,
        requestTimeout: 120_000,
        pool: { max: 2 },
    }).connect();
    const consulta = async <T,>(texto: string) => (await pool.request().query<T>(`SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; ${texto}`)).recordset;
    const tabla = (periodo: number) => `CT${empresa}COMP${String(periodo).slice(2)}`;
    // The entries are one table per YEAR (COMDaa); a month's register points to its own year's.
    const diarios = new Set((await consulta<{ name: string }>(`SELECT name FROM sys.tables WHERE name LIKE 'CT${empresa}COMD[0-9][0-9]'`)).map((f) => f.name));
    const diarioDe = (periodo: number) => {
        const comd = `CT${empresa}COMD${String(periodo).slice(2, 4)}`;
        return diarios.has(comd) ? comd : null;
    };
    async function asientos(periodo: number): Promise<Map<string, SumasAsiento>> {
        const comd = diarioDe(periodo);
        if (!comd) return new Map();
        type Fila = SumasAsiento & { DSUBDIA: string; DCOMPRO: string; DTIPDOC: string; DNUMDOC: string };
        const filas = await consulta<Fila>(consultaAsientos(comd, tabla(periodo)));
        return new Map(filas.map((f) => [claveAsiento(f.DSUBDIA, f.DCOMPRO, f.DTIPDOC, f.DNUMDOC), f]));
    }

    return {
        servidor,
        async periodos() {
            const filas = await consulta<{ name: string }>(`SELECT name FROM sys.tables WHERE name LIKE 'CT${empresa}COMP[0-9][0-9][0-9][0-9]' ORDER BY name`);
            return filas.map((f) => periodoDeTabla(f.name));
        },
        async tipos() {
            return tiposSunat(await consulta<{ TCLAVE: string; TDESCRI: string }>(`SELECT TCLAVE, TDESCRI FROM CT${empresa}TAGP WHERE TCOD = '06'`));
        },
        async lineas(periodo, tipos) {
            const [filas, suyos] = await Promise.all([consulta<FilaConcar>(`SELECT ${COLUMNAS_COMP} FROM ${tabla(periodo)}`), asientos(periodo)]);
            return filas.map((f) => lineaDeFila(f, periodo, tipos, suyos));
        },
        async huella(periodo) {
            const [fila] = await consulta<{ huella: string }>(consultaHuella(diarioDe(periodo), tabla(periodo)));
            return fila.huella;
        },
        cerrar: () => pool.close(),
    };
}
