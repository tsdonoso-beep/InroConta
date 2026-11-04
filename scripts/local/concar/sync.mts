// pnpm concar:sync — copies the CONCAR purchase register to the v2 base (concar_registro,
// migration v2 017) so InroConta knows which comprobante is already registered in CONCAR.
// Runs inside the office network (CONCAR is never exposed): Gabo's PC first, srvlx later.
//
//   pnpm concar:sync               quick pass: the last 3 month tables, only if their fingerprint changed
//   pnpm concar:sync --forzar      quick pass even if nothing changed
//   pnpm concar:sync --completa    every month from CONCAR_DESDE (def. 202501); finds deletions there
//   pnpm concar:sync --seco        reads and compares, writes nothing (also DEBUG=1); with --completa it
//                                  also counts SUNAT's comprobantes still to register
//   --meses=N                      how many month tables the quick pass reads
//
// A March invoice can be registered in August: the link to the comprobante is by its key, never
// by month. The quick pass only links the lines that have no comprobante yet (or that CONCAR
// changed); the full pass links them all again. In scripts/out/concar/: estado.json (what the last
// saved pass saw) and a report of each run that changed something, kept for 30 days.

import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
    COLUMNAS_CONCAR,
    diferenciasConcar,
    enlazar,
    heredarEnlace,
    lineaDeRegistro,
    sinCambios,
    type ComprobanteParaCruce,
    type EstadoConcar,
    type LineaConcar,
} from '../../../src/shared/lib/concar/registro.ts';
import { allRows, baseV2, call, type Base } from '../oc/base.mts';
import { abrirConcar } from './concar-db.mts';

const args = process.argv.slice(2);
const COMPLETA = args.includes('--completa');
const SECO = args.includes('--seco') || process.env.DEBUG === '1';
const FORZAR = args.includes('--forzar');
const MESES = Number(args.find((a) => a.startsWith('--meses='))?.split('=')[1] ?? 3);
const DESDE = Number(process.env.CONCAR_DESDE ?? 202501);
const EMPRESA_CONCAR = process.env.CONCAR_EMPRESA?.trim() || '0006';
const EMPRESA_RUC = process.env.EMPRESA_RUC?.trim() || '20512201611';
const LOTE = 2000;
const DIR = join(process.cwd(), 'scripts', 'out', 'concar');
const ARCHIVO_ESTADO = join(DIR, 'estado.json');
const DIAS_REPORTE = 30;

const trozos = <T,>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
/** No tolerance (Gabo, 04/11): any cent of total or IGV between the entry and SUNAT counts. */
const difiere = (l: LineaConcar) => !!l.diferencia || !!l.diferenciaIgv;

/** The comprobantes (received) of the RUCs CONCAR mentions: the only ones a line can link to. */
async function comprobantesDe(sb: Base, rucs: string[]): Promise<ComprobanteParaCruce[]> {
    const out: ComprobanteParaCruce[] = [];
    for (const t of trozos(rucs, 150))
        out.push(
            ...(await allRows<ComprobanteParaCruce>(sb, 'comprobante', 'id, emisor_ruc, tipo, serie, numero, moneda, total, igv', ['id'], (q) =>
                q.eq('empresa_ruc', EMPRESA_RUC).eq('origen', 'RECIBIDO').in('emisor_ruc', t),
            )),
        );
    return out;
}

/** SUNAT's received comprobantes by month of issue: how many are in CONCAR and what is still to register. */
async function porRegistrar(sb: Base, enConcar: Set<string>) {
    type Fila = { id: string; periodo: number; tipo: string; emisor_ruc: string; serie: string; numero: string; total_pen: number | null };
    const filas = await allRows<Fila>(sb, 'comprobante', 'id, periodo, tipo, emisor_ruc, serie, numero, total_pen', ['id'], (q) =>
        q.eq('empresa_ruc', EMPRESA_RUC).eq('origen', 'RECIBIDO').gte('periodo', DESDE),
    );
    const meses = [...new Set(filas.map((f) => f.periodo))].sort();
    const porMes = meses.map((p) => {
        const fs = filas.filter((f) => f.periodo === p);
        const faltan = fs.filter((f) => !enConcar.has(f.id));
        return {
            periodo: p,
            sunat: fs.length,
            enConcar: fs.length - faltan.length,
            porRegistrar: faltan.length,
            pendienteSoles: Math.round(faltan.reduce((a, f) => a + Number(f.total_pen ?? 0), 0)),
            faltanPorTipo: Object.entries(Object.groupBy(faltan, (f) => f.tipo))
                .map(([t, xs]) => `${t}:${xs?.length}`)
                .join(' '),
        };
    });
    const faltan = filas.filter((f) => !enConcar.has(f.id)).slice(-300);
    return { porMes, muestra: faltan };
}

async function guardar(sb: Base, d: ReturnType<typeof diferenciasConcar>, resumen: Record<string, unknown>) {
    const origen = process.env.GITHUB_RUN_ID ? `actions/runs/${process.env.GITHUB_RUN_ID}` : (process.env.CONCAR_ORIGEN ?? 'laptop');
    const { data: corrida, error } = await sb.from('corrida').insert({ job: 'concar', empresa_ruc: EMPRESA_RUC, origen }).select('id').single();
    if (error) throw new Error(`corrida (concar): ${error.message}`);
    try {
        // Each batch carries its own changes: if one fails, the next run sees (and logs) only what didn't get in.
        const cambiosDe = new Map<string, typeof d.cambios>();
        for (const c of d.cambios) cambiosDe.set(c.clave, [...(cambiosDe.get(c.clave) ?? []), c]);
        const lotes = [
            ...trozos(d.guardar, LOTE).map((g) => ({ filas: g, borrar: [] as string[], claves: g.map((l) => l.id) })),
            ...trozos(d.borrar, LOTE).map((b) => ({ filas: [] as LineaConcar[], borrar: b, claves: b })),
        ];
        for (const l of lotes)
            await call(sb, 'guardar_concar', {
                p_empresa_ruc: EMPRESA_RUC,
                p_filas: l.filas,
                p_borrar: l.borrar,
                p_cambios: l.claves.flatMap((k) => cambiosDe.get(k) ?? []),
                p_corrida: corrida.id,
            });
        await sb.from('corrida').update({ terminada_en: new Date().toISOString(), resultado: 'OK', filas: resumen.lineas, resumen }).eq('id', corrida.id);
    } catch (e) {
        await sb
            .from('corrida')
            .update({ terminada_en: new Date().toISOString(), resultado: 'ERROR', error: e instanceof Error ? e.message : String(e) })
            .eq('id', corrida.id);
        throw e;
    }
}

/** A missing or broken file only costs one full read. */
function leerEstado(): EstadoConcar | null {
    try {
        return JSON.parse(readFileSync(ARCHIVO_ESTADO, 'utf8')) as EstadoConcar;
    } catch {
        return null;
    }
}

function borrarReportesViejos() {
    const limite = Date.now() - DIAS_REPORTE * 86_400_000;
    for (const f of readdirSync(DIR)) if (f.startsWith('sync-') && statSync(join(DIR, f)).mtimeMs < limite) rmSync(join(DIR, f));
}

async function main() {
    const inicio = Date.now();
    const sb = process.env.SUPABASE_URL_V2 ? baseV2() : null;
    if (!sb) console.log('Sin SUPABASE_URL_V2: solo se lee CONCAR (no se enlaza ni se compara).');
    const concar = await abrirConcar(EMPRESA_CONCAR);
    const lineas: LineaConcar[] = [];
    let periodos: number[] = [];
    const huellas: Record<string, string> = {};
    try {
        const todos = (await concar.periodos()).filter((p) => p >= DESDE);
        periodos = COMPLETA ? todos : todos.slice(-MESES);
        // Before reading: a change that lands during the read shows up as a difference in the next pass.
        for (const p of todos.slice(-MESES)) huellas[p] = await concar.huella(p);
        if (sb && !COMPLETA && !SECO && !FORZAR && sinCambios(leerEstado(), huellas, inicio)) {
            console.log(`Sin cambios en CONCAR (${Object.keys(huellas).join(', ')}): ${Date.now() - inicio} ms.`);
            return;
        }
        const tipos = await concar.tipos();
        for (const p of periodos) lineas.push(...(await concar.lineas(p, tipos)));
        console.log(
            `CONCAR ${concar.servidor}, empresa ${EMPRESA_CONCAR}: ${lineas.length} líneas en ${periodos.length} meses (${periodos[0]}…${periodos.at(-1)})`,
        );
    } finally {
        await concar.cerrar();
    }

    const antes = new Map<string, LineaConcar>();
    try {
        if (sb && periodos.length)
            for (const r of await allRows<Record<string, unknown>>(sb, 'concar_registro', COLUMNAS_CONCAR, ['id'], (q) =>
                q.eq('empresa_ruc', EMPRESA_RUC).in('periodo', periodos),
            ))
                antes.set(String(r.id), lineaDeRegistro(r));
    } catch (e) {
        // In a dry run before migration 017 is applied, everything counts as new.
        if (!SECO) throw e;
        console.log(`(en seco) no se pudo leer concar_registro: ${e instanceof Error ? e.message : e}`);
    }
    const porEnlazar = COMPLETA ? lineas : heredarEnlace(lineas, antes);
    const rucs = [...new Set(porEnlazar.map((l) => l.llave.split('|')[0]))];
    if (sb) enlazar(porEnlazar, await comprobantesDe(sb, rucs));
    const d = diferenciasConcar(antes, lineas, new Set(periodos));

    const porMes = periodos.map((p) => {
        const ls = lineas.filter((l) => l.periodo === p);
        return {
            periodo: p,
            lineas: ls.length,
            enlazadas: ls.filter((l) => l.comprobanteId).length,
            sinTipoSunat: ls.filter((l) => !/^\d{2}$/.test(l.llave.split('|')[1])).length,
            conDiferencia: ls.filter(difiere).length,
        };
    });
    const resumen = {
        modo: COMPLETA ? 'completa' : 'rapida',
        periodos: periodos.length,
        lineas: lineas.length,
        enlazadas: lineas.filter((l) => l.comprobanteId).length,
        porEnlazar: porEnlazar.length,
        habia: antes.size,
        nuevas: d.guardar.filter((l) => !antes.has(l.id)).length,
        cambiadas: d.guardar.filter((l) => antes.has(l.id)).length,
        eliminadas: d.borrar.length,
        cambios: d.cambios.length,
        segundos: 0,
    };
    console.table(porMes);
    // The other side, only in a full dry run: the app counts it from the base (a comprobante without a line).
    const sunat = COMPLETA && SECO && sb ? await porRegistrar(sb, new Set(lineas.map((l) => l.comprobanteId).filter((id) => id !== null))) : null;
    if (sunat) console.table(sunat.porMes);

    if (sb && !SECO) await guardar(sb, d, resumen);
    resumen.segundos = Math.round((Date.now() - inicio) / 100) / 10;
    console.log(SECO ? 'EN SECO (no se escribió nada):' : 'Guardado:', resumen);

    mkdirSync(DIR, { recursive: true });
    // Only after saving: if the save fails, the next pass must read again.
    if (sb && !SECO) writeFileSync(ARCHIVO_ESTADO, JSON.stringify({ pasada: inicio, huellas } satisfies EstadoConcar));
    if (SECO || COMPLETA || d.guardar.length || d.borrar.length) {
        const archivo = join(DIR, `sync-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
        const sinEnlace = lineas.filter((l) => !l.comprobanteId).slice(-300);
        const conDiferencia = lineas.filter(difiere).slice(-300);
        writeFileSync(archivo, JSON.stringify({ resumen, porMes, sunat, cambios: d.cambios.slice(0, 500), sinEnlace, conDiferencia }, null, 2));
        console.log(`Reporte: ${archivo}`);
    }
    borrarReportesViejos();
}

main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
});
