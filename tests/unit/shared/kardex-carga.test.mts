// The robot that loads the whole kardex (scripts/local/kardex.mts) against a fake base: it compares
// with what the base has and saves in batches with each batch's changes; it does not run while
// another reading is running; it takes a reading that «changed» almost everything as a new starting
// photo; and it deletes the false changes of such a reading already saved (29-30/10/2026: ~12 000).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Base } from '../../../scripts/local/oc/base.mts';
import { cargarKardex } from '../../../scripts/local/kardex.mts';

const HEAD = ['ID', 'VALE DE ALMACEN', 'FECHA REGISTRO', 'FECHA OPERACION', 'TIPO DE MOVIMIENTO', 'TIPO DE OPERACION', 'CODIGO SIDIGE', 'INGRESO', 'SALIDA'];
// 46275 = 10/09/2026 in Sheets' serial days.
const fila = (id: string, salida: number) => [id, `VS-${id}`, 46275, 46275, 'SALIDA', 'VENTA', `SKU-${id}`, '', salida];
const enBase = (id: string, salida: number) => ({
    id,
    vale: `VS-${id}`,
    fecha_registro: '2026-09-10',
    fecha_operacion: '2026-09-10',
    movimiento: 'SALIDA',
    operacion: 'VENTA',
    anexo: null,
    numero_documento: null,
    numero_orden: null,
    proyecto: null,
    sede: null,
    responsable: null,
    sku: `SKU-${id}`,
    producto: null,
    unidad: null,
    categoria: null,
    ingreso: null,
    salida,
});

type Q = { table: string; op: string; filters: [string, string, unknown][]; payload?: unknown; opts?: Record<string, unknown> };

interface Escenario {
    /** Rows kardex_movimiento has. */
    movimientos?: Record<string, unknown>[];
    /** A reading of the kardex is running. */
    enCurso?: boolean;
    /** The kardex readings (corrida) and how many changes each saved. */
    corridas?: { id: number; resumen: Record<string, unknown> | null; cambios: number }[];
}

/** A base that answers each query by its table and kind, and keeps what it was asked. */
function base(e: Escenario) {
    const asked: Q[] = [];
    const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: null }>>(async () => ({
        data: [{ guardadas: 0 }],
        error: null,
    }));
    const answer = (q: Q): { data?: unknown; error: null; count?: number } => {
        const eq = (col: string) => q.filters.find(([op, c]) => op === 'eq' && c === col)?.[2];
        if (q.table === 'corrida' && q.op === 'select' && q.filters.some(([op]) => op === 'is')) return { data: e.enCurso ? [{ id: 7 }] : [], error: null };
        if (q.table === 'corrida' && q.op === 'select') return { data: (e.corridas ?? []).map(({ id, resumen }) => ({ id, resumen })), error: null };
        if (q.table === 'corrida' && q.op === 'insert') return { data: { id: 99 }, error: null };
        if (q.table === 'cambio' && q.op === 'select') return { count: e.corridas?.find((c) => c.id === eq('corrida_id'))?.cambios ?? 0, error: null };
        if (q.table === 'kardex_movimiento' && q.op === 'select') return { data: e.movimientos ?? [], error: null };
        return { data: null, error: null };
    };
    const from = (table: string) => {
        const q: Q = { table, op: 'select', filters: [] };
        asked.push(q);
        const b: Record<string, unknown> = {};
        for (const m of ['eq', 'is', 'gte', 'not', 'in', 'order', 'limit', 'range'])
            b[m] = (...args: unknown[]) => {
                q.filters.push([m, String(args[0]), args[1]]);
                return b;
            };
        b.select = (cols: string, opts?: Record<string, unknown>) => {
            if (q.op === 'select') q.opts = opts;
            return b;
        };
        for (const op of ['insert', 'update', 'upsert', 'delete'])
            b[op] = (payload?: unknown) => {
                q.op = op;
                q.payload = payload;
                return b;
            };
        b.single = () => b;
        b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(answer(q)).then(ok, ko);
        return b;
    };
    return { sb: { from, rpc } as unknown as Base, asked, rpc };
}

const done = (asked: Q[], table: string, op: string) => asked.filter((q) => q.table === table && q.op === op);

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('cargarKardex', () => {
    it('saves only what changed, each batch with its own changes, and the months', async () => {
        const { sb, asked, rpc } = base({ movimientos: [enBase('1', 4), enBase('2', 1), enBase('3', 2), enBase('4', 2)] });
        const r = await cargarKardex(sb, '20512201611', [HEAD, fila('1', 6), fila('2', 1), fila('3', 2), fila('4', 2), fila('5', 3)], false);
        expect([r.filas, r.habia, r.nuevos, r.cambiados, r.borrados, r.cambios, r.nuevaFoto, r.ocupado]).toEqual([5, 4, 1, 1, 0, 2, false, false]);
        const args = rpc.mock.calls.map(([, a]) => a);
        expect(args).toHaveLength(1);
        expect((args[0].p_filas as { id: string }[]).map((f) => f.id)).toEqual(['1', '5']);
        expect((args[0].p_cambios as { clave: string; tipo: string }[]).map((c) => [c.clave, c.tipo])).toEqual([
            ['1', 'CAMBIO'],
            ['5', 'NUEVO'],
        ]);
        expect(args[0].p_corrida).toBe(99);
        expect(done(asked, 'kardex_mes', 'upsert')[0].payload).toEqual([
            expect.objectContaining({ mes: '2026-09', movimientos: 5, empresa_ruc: '20512201611' }),
        ]);
        expect(done(asked, 'corrida', 'update').at(-1)!.payload).toMatchObject({ resultado: 'OK', filas: 5 });
    });

    it('does nothing while another reading of the kardex is running', async () => {
        const { sb, asked, rpc } = base({ enCurso: true, movimientos: [enBase('1', 4)] });
        const r = await cargarKardex(sb, '20512201611', [HEAD, fila('1', 6)], false);
        expect(r.ocupado).toBe(true);
        expect(rpc).not.toHaveBeenCalled();
        expect(done(asked, 'corrida', 'insert')).toEqual([]);
    });

    it('takes a reading that «changed» most of the kardex as a new photo, without noting changes', async () => {
        const antes = Array.from({ length: 300 }, (_, i) => enBase(String(i), 1));
        const hoy = [HEAD, ...Array.from({ length: 300 }, (_, i) => fila(String(i), 2))];
        const { sb, rpc } = base({ movimientos: antes });
        const r = await cargarKardex(sb, '20512201611', hoy, false);
        expect([r.nuevaFoto, r.cambios, r.cambiados]).toEqual([true, 0, 300]);
        expect(rpc.mock.calls.flatMap(([, a]) => a.p_cambios as unknown[])).toEqual([]);
        expect(rpc.mock.calls.flatMap(([, a]) => a.p_filas as unknown[])).toHaveLength(300);
    });

    it('deletes the changes of a mass reading already saved, once, and keeps the real ones', async () => {
        const hoy = [HEAD, ...Array.from({ length: 400 }, (_, i) => fila(String(i), 1))];
        const { sb, asked } = base({
            movimientos: Array.from({ length: 400 }, (_, i) => enBase(String(i), 1)),
            corridas: [
                { id: 1, resumen: null, cambios: 0 }, // the first load: it noted nothing
                { id: 2, resumen: null, cambios: 390 }, // died without its summary, but 390 of 400 «changed»
                { id: 3, resumen: { cambios: 11 }, cambios: 11 }, // real changes
                { id: 4, resumen: { cambios: 5000, limpiada: 5000 }, cambios: 0 }, // already cleaned
                { id: 5, resumen: null, cambios: 3 }, // died too, but with a few real changes: they stay
            ],
        });
        const r = await cargarKardex(sb, '20512201611', hoy, false);
        expect(r.limpiados).toBe(390);
        const deleted = done(asked, 'cambio', 'delete');
        expect(deleted.map((q) => q.filters.find(([, c]) => c === 'corrida_id')?.[2])).toEqual([2]);
        expect(done(asked, 'corrida', 'update')[0].payload).toEqual({ resumen: { limpiada: 390 } });
        // The finished one with few changes was not even counted.
        expect(done(asked, 'cambio', 'select').map((q) => q.filters.find(([, c]) => c === 'corrida_id')?.[2])).toEqual([1, 2, 5]);
    });

    it('only compares in DEBUG: it writes nothing', async () => {
        const { sb, asked, rpc } = base({ movimientos: [enBase('1', 4)] });
        const r = await cargarKardex(sb, '20512201611', [HEAD, fila('1', 6)], true);
        expect([r.cambios, (r.cambiosDetalle as unknown[]).length]).toEqual([1, 1]);
        expect(rpc).not.toHaveBeenCalled();
        expect(asked.filter((q) => q.op !== 'select')).toEqual([]);
    });
});
