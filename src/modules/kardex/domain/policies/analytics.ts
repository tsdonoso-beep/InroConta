// The analytics of a kardex comparison (compare.ts), whichever its source: the totals, what each
// month got (the closings it moves), the products whose balance moved most, who and which kind of
// operation changed things. And the late registrations: rows registered in a month after the one
// of their operation, which need no history (the two dates are in every row).
// Quantities are only added up PER PRODUCT: a kardex mixes gallons, kilos and units, and their
// sum means nothing. Months, people and operations count movements, products and vouchers.
import type { KardexDiff, KardexRow } from '../entities/Kardex.ts';

const r4 = (x: number) => Math.round(x * 10000) / 10000;

export interface DiffCounts {
    new: number;
    changed: number;
    deleted: number;
    /** + entered more (or a new entry), − less. */
    inDelta: number;
    outDelta: number;
    /** Changes whose quantity is not known (noted before they carried it). */
    unknownQty: number;
}

const empty = (): DiffCounts => ({ new: 0, changed: 0, deleted: 0, inDelta: 0, outDelta: 0, unknownQty: 0 });

function add(c: DiffCounts, d: KardexDiff) {
    if (d.kind === 'NUEVO') c.new++;
    else if (d.kind === 'ELIMINADO') c.deleted++;
    else c.changed++;
    if (d.inDelta == null || d.outDelta == null) c.unknownQty++;
    c.inDelta = r4(c.inDelta + (d.inDelta ?? 0));
    c.outDelta = r4(c.outDelta + (d.outDelta ?? 0));
}

export interface MonthImpact extends DiffCounts {
    month: string;
    closed: boolean;
    /** Different products and vouchers touched. */
    products: number;
    vouchers: number;
}
export interface SkuImpact extends DiffCounts {
    sku: string;
    product: string;
    unit: string;
    /** Net balance change: inDelta − outDelta. */
    net: number;
}
export interface GroupImpact extends DiffCounts {
    name: string;
    total: number;
}

export interface KardexAnalysis {
    totals: { total: number; new: number; changed: number; deleted: number; closed: number; closedMonths: number; products: number; vouchers: number };
    months: MonthImpact[];
    /** The 15 products whose balance moved most (closed months only, if any). */
    skus: SkuImpact[];
    responsibles: GroupImpact[];
    operations: GroupImpact[];
}

function grouped(ds: KardexDiff[], name: (d: KardexDiff) => string): GroupImpact[] {
    const m = new Map<string, GroupImpact>();
    for (const d of ds) {
        const k = name(d) || '(sin dato)';
        if (!m.has(k)) m.set(k, { ...empty(), name: k, total: 0 });
        const g = m.get(k)!;
        add(g, d);
        g.total++;
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
}

export function analyzeKardex(ds: KardexDiff[]): KardexAnalysis {
    const totals = { total: ds.length, new: 0, changed: 0, deleted: 0, closed: 0, closedMonths: 0, products: 0, vouchers: 0 };
    const months = new Map<string, MonthImpact & { p: Set<string>; v: Set<string> }>();
    for (const d of ds) {
        if (d.kind === 'NUEVO') totals.new++;
        else if (d.kind === 'ELIMINADO') totals.deleted++;
        else totals.changed++;
        if (d.closedMonth) totals.closed++;
        const k = d.month || '(sin fecha)';
        if (!months.has(k)) months.set(k, { ...empty(), month: k, closed: d.closedMonth, products: 0, vouchers: 0, p: new Set(), v: new Set() });
        const m = months.get(k)!;
        add(m, d);
        m.p.add(d.sku);
        m.v.add(d.voucher);
    }
    totals.products = new Set(ds.map((d) => d.sku)).size;
    totals.vouchers = new Set(ds.map((d) => d.voucher)).size;
    totals.closedMonths = [...months.values()].filter((m) => m.closed).length;
    const closed = ds.filter((d) => d.closedMonth);
    const skuSource = closed.length ? closed : ds;
    const skus = new Map<string, SkuImpact>();
    for (const d of skuSource) {
        if (!skus.has(d.sku)) skus.set(d.sku, { ...empty(), sku: d.sku, product: d.product, unit: d.unit, net: 0 });
        const s = skus.get(d.sku)!;
        add(s, d);
        s.net = r4(s.inDelta - s.outDelta);
        if (!s.unit && d.unit) s.unit = d.unit;
    }
    return {
        totals,
        months: [...months.values()].map(({ p, v, ...m }) => ({ ...m, products: p.size, vouchers: v.size })).sort((a, b) => b.month.localeCompare(a.month)),
        skus: [...skus.values()]
            .filter((s) => s.net !== 0 || s.unknownQty)
            .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
            .slice(0, 15),
        responsibles: grouped(ds, (d) => d.responsible),
        operations: grouped(ds, (d) => d.operation),
    };
}

// ════════════════════════════════════════════════════════════════
// Late registrations

export interface LateMonth {
    /** yyyy-mm of the operation. */
    month: string;
    rows: number;
    late: number;
    /** Where they were registered: month → rows, newest last. */
    registeredIn: { month: string; rows: number }[];
    /** The longest gap, in months. */
    maxGap: number;
}

export interface LateRegistrations {
    total: number;
    late: number;
    months: LateMonth[];
    responsibles: { name: string; late: number }[];
}

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));

/** Rows registered in a month after the one of their operation, by month of operation (newest first). */
export function lateRegistrations(rows: KardexRow[]): LateRegistrations {
    const months = new Map<string, { rows: number; late: number; reg: Map<string, number>; maxGap: number }>();
    const people = new Map<string, number>();
    let late = 0;
    for (const r of rows) {
        const op = r.operatedOn.slice(0, 7),
            reg = r.registeredOn.slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(op)) continue;
        if (!months.has(op)) months.set(op, { rows: 0, late: 0, reg: new Map(), maxGap: 0 });
        const m = months.get(op)!;
        m.rows++;
        if (!/^\d{4}-\d{2}$/.test(reg) || reg <= op) continue;
        m.late++;
        late++;
        m.reg.set(reg, (m.reg.get(reg) ?? 0) + 1);
        m.maxGap = Math.max(m.maxGap, monthIndex(reg) - monthIndex(op));
        const who = r.responsible || '(sin dato)';
        people.set(who, (people.get(who) ?? 0) + 1);
    }
    return {
        total: rows.length,
        late,
        months: [...months.entries()]
            .map(([month, m]) => ({
                month,
                rows: m.rows,
                late: m.late,
                maxGap: m.maxGap,
                registeredIn: [...m.reg.entries()].sort().map(([month, rows]) => ({ month, rows })),
            }))
            .sort((a, b) => b.month.localeCompare(a.month)),
        responsibles: [...people.entries()].map(([name, late]) => ({ name, late })).sort((a, b) => b.late - a.late),
    };
}
