// What changed in the kardex between two moments, as one KardexDiff per movement:
//   compareKardex     the Excel Contabilidad downloaded (then) against the robot's kardex (now)
//   diffsFromChanges  the changes the robot noted since a date (its last download), net per row
// Pure, so both comparisons give the same kind of result and the same analytics (analytics.ts).
import type { FieldChange, KardexChange, KardexDiff, KardexRow } from '../entities/Kardex.ts';

const plain = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const month = (d: string) => (/^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : '');

/** The columns compared, in Contabilidad's words (what a FieldChange names). */
export const COMPARED: { key: keyof KardexRow; label: string; value: (r: KardexRow) => string }[] = [
    { key: 'operatedOn', label: 'Fecha de operación', value: (r) => r.operatedOn },
    { key: 'registeredOn', label: 'Fecha de registro', value: (r) => r.registeredOn.slice(0, 10) },
    { key: 'movement', label: 'Movimiento', value: (r) => plain(r.movement) },
    { key: 'operation', label: 'Operación', value: (r) => plain(r.operation) },
    { key: 'document', label: 'Documento', value: (r) => plain(r.document) },
    { key: 'order', label: 'Orden', value: (r) => plain(r.order) },
    { key: 'project', label: 'Proyecto', value: (r) => plain(r.project) },
    { key: 'responsible', label: 'Responsable', value: (r) => plain(r.responsible) },
    { key: 'inQty', label: 'Ingreso', value: (r) => String(r.inQty || 0) },
    { key: 'outQty', label: 'Salida', value: (r) => String(r.outQty || 0) },
];

const signature = (r: KardexRow) => COMPARED.map((c) => c.value(r)).join('|');
const groupKey = (r: KardexRow) => `${plain(r.voucher)}|${plain(r.sku)}`;

function fieldsBetween(a: KardexRow, b: KardexRow): FieldChange[] {
    return COMPARED.filter((c) => c.value(a) !== c.value(b)).map((c) => ({ field: c.label, before: c.value(a), after: c.value(b) }));
}

/** How many fields two rows share: the closest one of the voucher+code is its own row. */
const likeness = (a: KardexRow, b: KardexRow) => COMPARED.filter((c) => c.value(a) === c.value(b)).length;

function diffOf(kind: KardexDiff['kind'], then: KardexRow | null, now: KardexRow | null, currentMonth: string): KardexDiff {
    const r = (now ?? then)!;
    const months = [then && month(then.operatedOn), now && month(now.operatedOn)].filter((m): m is string => !!m).sort();
    const m = months[0] ?? '';
    return {
        kind,
        voucher: r.voucher,
        sku: r.sku,
        product: r.product,
        month: m,
        closedMonth: !!m && m < currentMonth,
        movement: plain(r.movement),
        operation: plain(r.operation),
        responsible: r.responsible,
        project: r.project,
        unit: r.unit,
        fields: then && now ? fieldsBetween(then, now) : [],
        inDelta: (now?.inQty ?? 0) - (then?.inQty ?? 0),
        outDelta: (now?.outQty ?? 0) - (then?.outQty ?? 0),
        at: '',
    };
}

export interface ExcelComparison {
    diffs: KardexDiff[];
    /** Rows equal in both. */
    same: number;
    /** Months the file has and the robot's kardex does not (not compared: they would all read «borrado»). */
    notInBase: string[];
    skippedRows: number;
}

/**
 * The file (then) against the robot's kardex (now). The file has no row ID, and a voucher can carry
 * the same code twice, so rows are paired within «voucher + code»: first the identical ones, then
 * each leftover with the most alike (a change), and what is left is new (only now) or deleted
 * (only in the file). `today`: yyyy-mm-dd, a month before its own is closed.
 */
export function compareKardex(file: KardexRow[], base: KardexRow[], today: string): ExcelComparison {
    const currentMonth = today.slice(0, 7);
    const baseMonths = new Set(base.map((r) => month(r.operatedOn)));
    const notInBase = [...new Set(file.map((r) => month(r.operatedOn)).filter((m) => m && !baseMonths.has(m)))].sort();
    const skip = new Set(notInBase);
    const kept = file.filter((r) => !skip.has(month(r.operatedOn)));

    const groups = new Map<string, { then: KardexRow[]; now: KardexRow[] }>();
    const into = (r: KardexRow, side: 'then' | 'now') => {
        const k = groupKey(r);
        if (!groups.has(k)) groups.set(k, { then: [], now: [] });
        groups.get(k)![side].push(r);
    };
    kept.forEach((r) => into(r, 'then'));
    base.forEach((r) => into(r, 'now'));

    const diffs: KardexDiff[] = [];
    let same = 0;
    for (const { then, now } of groups.values()) {
        // 1. Identical rows cancel out.
        const left = [...now];
        const rest: KardexRow[] = [];
        for (const t of then) {
            const i = left.findIndex((n) => signature(n) === signature(t));
            if (i >= 0) {
                left.splice(i, 1);
                same++;
            } else rest.push(t);
        }
        // 2. Each leftover of the file with the most alike of now: a change.
        for (const t of rest) {
            if (!left.length) {
                diffs.push(diffOf('ELIMINADO', t, null, currentMonth));
                continue;
            }
            let best = 0;
            for (let i = 1; i < left.length; i++) if (likeness(left[i], t) > likeness(left[best], t)) best = i;
            diffs.push(diffOf('CAMBIO', t, left.splice(best, 1)[0], currentMonth));
        }
        // 3. What only now has: new since the download.
        for (const n of left) diffs.push(diffOf('NUEVO', null, n, currentMonth));
    }
    return { diffs: sortDiffs(diffs), same, notInBase, skippedRows: file.length - kept.length };
}

/** Closed months first, then the newest month, then voucher. */
export const sortDiffs = (ds: KardexDiff[]) =>
    ds.sort(
        (a, b) =>
            Number(b.closedMonth) - Number(a.closedMonth) || b.month.localeCompare(a.month) || a.voucher.localeCompare(b.voucher, 'es', { numeric: true }),
    );

// ════════════════════════════════════════════════════════════════
// From the robot's changes

const FIELD_LABEL: Record<string, string> = {
    vale: 'Vale',
    fechaRegistro: 'Fecha de registro',
    fechaOperacion: 'Fecha de operación',
    movimiento: 'Movimiento',
    operacion: 'Operación',
    anexo: 'Anexo',
    numeroDocumento: 'Documento',
    numeroOrden: 'Orden',
    proyecto: 'Proyecto',
    sede: 'Sede',
    responsable: 'Responsable',
    sku: 'Código (SIDIGE)',
    producto: 'Producto',
    unidad: 'Unidad',
    categoria: 'Categoría',
    ingreso: 'Ingreso',
    salida: 'Salida',
};

const num = (v: string) => (v === '' ? 0 : Number(v) || 0);

/**
 * The changes the robot noted since `since` (ISO), net per row: a row added and then changed is
 * one NUEVO; added and deleted is nothing; several changes of a column keep the first «before»
 * and the last «after» (and drop it if they are equal again). `rows`: the robot's kardex now, by
 * ID, for the quantities of the changes noted before they carried them.
 */
export function diffsFromChanges(changes: KardexChange[], since: string, rows?: Map<string, KardexRow>): KardexDiff[] {
    const byKey = new Map<string, KardexChange[]>();
    for (const c of changes) if (c.at >= since) byKey.set(c.key, [...(byKey.get(c.key) ?? []), c]);
    const out: KardexDiff[] = [];
    for (const [key, cs] of byKey) {
        cs.sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
        const first = cs[0],
            last = cs[cs.length - 1];
        const born = first.type === 'NUEVO',
            gone = last.type === 'ELIMINADO';
        if (born && gone) continue;
        const now = rows?.get(key);
        const ref = gone ? last : (cs.findLast((c) => c.type !== 'ELIMINADO') ?? last);
        const base: KardexDiff = {
            kind: born ? 'NUEVO' : gone ? 'ELIMINADO' : 'CAMBIO',
            voucher: ref.voucher,
            sku: ref.sku,
            product: ref.product,
            month:
                cs
                    .map((c) => c.month)
                    .filter(Boolean)
                    .sort()[0] ?? '',
            closedMonth: cs.some((c) => c.closedMonth),
            movement: ref.movement,
            operation: ref.operation || now?.operation || '',
            responsible: ref.responsible,
            project: ref.project,
            unit: now?.unit ?? '',
            fields: [],
            inDelta: null,
            outDelta: null,
            at: last.at,
        };
        if (born) {
            base.inDelta = now ? now.inQty : (first.inQty ?? null);
            base.outDelta = now ? now.outQty : (first.outQty ?? null);
        } else if (gone) {
            base.inDelta = last.inQty == null ? null : -last.inQty;
            base.outDelta = last.outQty == null ? null : -last.outQty;
        } else {
            const fields = new Map<string, FieldChange>();
            for (const c of cs) {
                if (c.type !== 'CAMBIO' || !c.field) continue;
                const f = fields.get(c.field);
                fields.set(c.field, { field: c.field, before: f ? f.before : c.before, after: c.after });
            }
            const real = [...fields.values()].filter((f) => f.before !== f.after);
            if (!real.length) continue;
            base.fields = real.map((f) => ({ ...f, field: FIELD_LABEL[f.field] ?? f.field }));
            const ing = fields.get('ingreso'),
                sal = fields.get('salida');
            base.inDelta = ing ? num(ing.after) - num(ing.before) : 0;
            base.outDelta = sal ? num(sal.after) - num(sal.before) : 0;
        }
        out.push(base);
    }
    return sortDiffs(out);
}

/**
 * «Mes cerrado» as Contabilidad means it: a month up to the last one they closed (`through`, yyyy-mm),
 * not just any past month: on the 3rd, October may still be open. Re-marks each item.
 */
export function withClosing<T extends { month: string; closedMonth: boolean }>(items: T[], through: string): T[] {
    return items.map((x) => ({ ...x, closedMonth: !!x.month && /^\d{4}-\d{2}$/.test(through) && x.month <= through }));
}

/** The month before today's (yyyy-mm): the default last closing. */
export function previousMonth(today: string): string {
    const y = Number(today.slice(0, 4)),
        m = Number(today.slice(5, 7));
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
