// Read-only access to CONCAR (RSCONCAR on the office SQL Server). Only SELECT, with READ
// UNCOMMITTED so a read never holds a lock while Contabilidad registers. The login comes from
// CONCAR_SQL_SERVER/USER/PASSWORD or, on Gabo's PC, the read-only portal's SQLCMDSERVER/USER/PASSWORD.

import sql from 'mssql';

import { COLUMNAS_COMP, lineaDeFila, periodoDeTabla, tiposSunat, type FilaConcar, type LineaConcar } from '../../../src/shared/lib/concar/registro.ts';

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
    lineas(periodo: number, tipos: Map<string, string>): Promise<LineaConcar[]>;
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
            const filas = await consulta<FilaConcar>(`SELECT ${COLUMNAS_COMP} FROM ${tabla(periodo)}`);
            return filas.map((f) => lineaDeFila(f, periodo, tipos));
        },
        cerrar: () => pool.close(),
    };
}
