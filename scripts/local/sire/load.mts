// INROPLAS' purchases and sales, from the SIRE to the v2 base (comprobante + registro_compras).
//
//   pnpm inroplas:local                      dry run: asks SUNAT, reads, checks; writes nothing in the base
//   GUARDAR=1 pnpm inroplas:local            writes
//   PERIODOS=202611,202612 …             those months (from 202501 to this one by default)
//   LIBROS=ventas …                      one register only (compras,ventas by default)
//   RELEER=1 …                           asks SUNAT again for what was downloaded today
//
// INROPRIN has its own robot (scripts/sunat-diario.mts), which also publishes «COMPROBANTES SUNAT»:
// running that one for INROPLAS would overwrite INROPRIN's tab. This one publishes nothing.
//
// Safe to repeat. A sale with its XML keeps the XML's amounts. Each month's file stays in
// scripts/out/sire/, so saving after a dry run does not spend another export: SUNAT answers 429 to
// several in a row. Then, the XML and PDF, one after the other:
//   SUNAT_RUC=20557777645 PERIODO=todos SERIES=todas PUBLICAR=nunca pnpm cpe:local
//   SUNAT_RUC=20557777645 ORIGEN=EMITIDO TIPOS=01,03 PERIODO=todos SERIES=todas PUBLICAR=nunca pnpm cpe:local

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearBitacora, dormir, primeraLinea, vigilarProceso } from '../comun/bitacora.mts';
import { base, todas } from '../comun/base.mts';
import { num, texto } from '../comun/config.mts';
import { credencialesDe } from '../../../src/shared/lib/sunat/credenciales.ts';
import { descargarPropuestaRce, type Libro } from '../../../src/shared/lib/sunat/sire.ts';
import { leerPropuestaRce, revisarIdentidad, type FilaRce } from '../../../src/shared/lib/sunat/rce.ts';
import { readSales, type RejectedSale, type Sale } from '../../../src/shared/lib/sunat/rvie.ts';
import { periodoDe, validarPeriodo } from '../../../src/shared/lib/sunat/periodo.ts';
import { leerZip } from '../../../src/shared/lib/sunat/zip.ts';

const COMPANY = '20557777645';
const BATCH = 200;
const REST_MS = num('DESCANSO_S', 30) * 1000;
const WAIT_429_MS = num('ESPERA_429_S', 180) * 1000;
const ATTEMPTS = 6;
const b = crearBitacora('sire');
vigilarProceso(b);

const read = credencialesDe('INROPLAS', COMPANY, process.env);
if (!read.ok) {
    console.error(`✗ ${read.motivo}`);
    process.exit(1);
}
const cred = read.cred;
const CACHE = join('scripts', 'out', 'sire', COMPANY);
mkdirSync(CACHE, { recursive: true });

function monthsToAsk(): string[] {
    const today = new Date();
    const asked = texto('PERIODOS', '')
        .split(/[,\s]+/)
        .filter(Boolean);
    if (asked.length) {
        for (const p of asked) {
            const v = validarPeriodo(p, today);
            if (!v.ok) throw new Error(`${p}: ${v.motivo}`);
        }
        return asked;
    }
    const last = Number(periodoDe(today));
    const months: string[] = [];
    for (let p = 202501; p <= last; p = p % 100 === 12 ? p + 89 : p + 1) months.push(String(p));
    return months;
}

let asked = 0;
/** The month's file: today's copy if there is one; if not, SUNAT's, waiting when it says to slow down. */
async function registerFile(book: Libro, period: string): Promise<string> {
    const path = join(CACHE, `${book}-${period}.csv`);
    const fresh = existsSync(path) && Date.now() - statSync(path).mtimeMs < 24 * 3600 * 1000;
    if (fresh && process.env.RELEER !== '1') return readFileSync(path, 'utf8');
    for (let attempt = 1; ; attempt++) {
        if (asked++) await dormir(REST_MS);
        try {
            const r = await descargarPropuestaRce(cred, period, { libro: book });
            const files = leerZip(r.contenido);
            if (!files.length) throw new Error('El archivo de SUNAT vino vacío.');
            const csv = files.reduce((a, f) => (f.contenido.length > a.contenido.length ? f : a)).contenido.toString('utf8');
            writeFileSync(path, csv);
            return csv;
        } catch (e) {
            const why = primeraLinea(e);
            const wait = /SUNAT frenó|42209|problema de su lado/.test(why);
            if (!wait || attempt >= ATTEMPTS) throw e;
            b.log('aviso', 'sire', `${book} ${period}, intento ${attempt}/${ATTEMPTS}: ${why} Espero ${WAIT_429_MS / 1000} s.`);
            await dormir(WAIT_429_MS);
        }
    }
}

type Result = { error: { message: string } | null };
/** A write, again if the base took too long (a big month while another robot saves). */
async function write<T extends Result>(what: string, run: () => PromiseLike<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
        const r = await run();
        if (!r.error) return r;
        if (attempt >= 3 || !/statement timeout/i.test(r.error.message)) throw new Error(`${what}: ${r.error.message}`);
        await dormir(20000);
    }
}
async function inBatches<T>(what: string, rows: T[], run: (batch: T[]) => PromiseLike<Result>) {
    for (let i = 0; i < rows.length; i += BATCH) await write(`${what} (desde la fila ${i})`, () => run(rows.slice(i, i + BATCH)));
}

const saleKey = (s: { tipo: string; serie: string; numero: string }) => `${s.tipo}|${s.serie}|${s.numero}`;
type Stored = { id: string; tipo: string; serie: string; numero: string; xml_estado: string };
const storedSales = () =>
    todas<Stored>(b, 'comprobante', (after, size) => {
        let q = base().from('comprobante').select('id, tipo, serie, numero, xml_estado').eq('empresa_ruc', COMPANY).eq('origen', 'EMITIDO');
        if (after) q = q.gt('id', after);
        return q.order('id').limit(size);
    });

async function savePurchases(period: string, rows: FilaRce[]) {
    const { data } = await write(`compras ${period}`, () =>
        base().rpc('guardar_comprobantes_sunat', { p_empresa_ruc: COMPANY, p_periodo: period, p_filas: rows }),
    );
    const r = (Array.isArray(data) ? data[0] : data) ?? {};
    b.log('info', 'base', `compras ${period}: ${r.nuevos ?? 0} nuevas · ${r.cambiados ?? 0} distintas de la última vez`);
}

async function saveSales(sales: Sale[]) {
    // One row per document: a sale repeated in another month is the same one, and the latest wins.
    const unique = [...new Map(sales.map((s) => [saleKey(s.row), s])).values()];
    const clients = new Map(unique.flatMap((s) => (s.client ? [[s.client.ruc, s.client] as const] : [])));
    await inBatches('clientes', [...clients.values()], (r) => base().from('contribuyente').upsert(r, { onConflict: 'ruc', ignoreDuplicates: true }));
    const states = new Map((await storedSales()).map((s) => [saleKey(s), s.xml_estado]));
    const onConflict = { onConflict: 'empresa_ruc,emisor_ruc,tipo,serie,numero' };
    const pending = unique
        .filter((s) => states.get(saleKey(s.row)) !== 'OK')
        .map(({ row }) => ({ ...row, xml_estado: states.get(saleKey(row)) ?? row.xml_estado }));
    await inBatches('ventas', pending, (r) => base().from('comprobante').upsert(r, onConflict));
    // With its XML, only what the XML does not say: the rate and what a note modifies.
    const withXml = unique
        .filter((s) => states.get(saleKey(s.row)) === 'OK')
        .map(({ row: r }) => ({
            empresa_ruc: r.empresa_ruc,
            origen: r.origen,
            emisor_ruc: r.emisor_ruc,
            tipo: r.tipo,
            serie: r.serie,
            numero: r.numero,
            tipo_cambio: r.tipo_cambio,
            tipo_nota: r.tipo_nota,
            modifica_tipo: r.modifica_tipo,
            modifica_serie: r.modifica_serie,
            modifica_numero: r.modifica_numero,
            modifica_fecha: r.modifica_fecha,
        }));
    await inBatches('ventas con XML', withXml, (r) => base().from('comprobante').upsert(r, onConflict));
    b.log('info', 'base', `ventas: ${pending.length} guardadas · ${withXml.length} ya con XML (conservan sus importes)`);
}

const books = texto('LIBROS', 'compras,ventas').split(',') as Libro[];
if (books.some((x) => x !== 'compras' && x !== 'ventas')) throw new Error('LIBROS acepta compras y ventas.');
const purchases = new Map<string, FilaRce[]>();
const sales: Sale[] = [];
const rejected: Array<RejectedSale & { period: string }> = [];
const failed: string[] = [];
const summary: Record<string, Record<string, number>> = {};

for (const period of monthsToAsk()) {
    for (const book of books) {
        try {
            const csv = await registerFile(book, period);
            if (book === 'compras') {
                const { filas, rucSospechoso } = leerPropuestaRce(csv);
                const identity = revisarIdentidad(filas, COMPANY);
                if (!identity.ok) throw new Error(identity.motivo);
                purchases.set(period, filas);
                const unread = filas.filter((f) => !/^[A-Z]{3}$/.test(f.moneda ?? '')).length;
                Object.assign((summary[period] ??= {}), { compras: filas.length, sinProveedor: rucSospechoso, monedaIlegible: unread });
            } else {
                const r = readSales(csv, COMPANY);
                sales.push(...r.sales);
                rejected.push(...r.rejected.map((x) => ({ period, ...x })));
                Object.assign((summary[period] ??= {}), { ventas: r.sales.length, ventasFuera: r.rejected.length });
            }
            b.log('info', 'sire', `${book} ${period}: leído`);
        } catch (e) {
            failed.push(`${book} ${period}`);
            b.log('error', 'sire', `${book} ${period}: ${primeraLinea(e)}`);
        }
    }
}

console.table(summary);
writeFileSync(join(b.dir, 'sire.json'), JSON.stringify({ summary, rejected, failed, sales }, null, 1));
for (const r of rejected.slice(0, 20)) b.log('aviso', 'sire', `venta fuera · ${r.period} · ${r.doc}: ${r.why}`);
if (process.env.GUARDAR === '1') {
    for (const [period, rows] of purchases) if (rows.length) await savePurchases(period, rows);
    if (sales.length) await saveSales(sales);
} else b.log('info', 'sire', 'en seco: no se escribió nada en la base (GUARDAR=1 para guardar)');
if (failed.length) {
    b.log('error', 'sire', `no se pudieron leer: ${failed.join(', ')}. Repite con PERIODOS=… solo esos meses.`);
    process.exitCode = 1;
}
