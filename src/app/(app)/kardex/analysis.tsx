'use client';

// The result of a kardex comparison, whichever its source (since a date, or an uploaded Excel):
// what it amounts to, per month (the closings it moves), the products whose balance moved most,
// who and which kind of operation, and every movement with its before and after. Filtered in the
// browser, one page drawn, and downloadable as Excel (export.ts).
import { useMemo, useState } from 'react';
import { analyzeKardex, type KardexDiff, type KardexDiffKind } from '../../../modules/kardex/application/views.ts';
import { Button } from '../../../shared/ui/button.tsx';
import { Empty, FilterRow, SearchBox, Select, T } from '../../../shared/ui/bits.tsx';
import { Chip, Kpi, KpiNote, Segmented } from '../../../shared/ui/card.tsx';
import { dayTime, monthLabel, plain, thousands } from '../../../shared/ui/format.ts';
import { Pager, usePaged } from '../../../shared/ui/pager.tsx';
import { KpiGrid } from '../_comprobantes/kpi-cards.tsx';
import { downloadAnalysis } from './export.ts';

/** «2026-09» → «set 26». */
export const monthName = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? monthLabel(m.replace('-', '')) : m || '—');
/** A quantity: «+5», «−1,200», «0»; '?' when it is not known. */
export const signedQty = (n: number | null) => {
    if (n == null) return '?';
    const r = Math.round(n * 100) / 100;
    const abs = Math.abs(r) >= 1000 ? thousands(Math.abs(r)) : String(Math.abs(r));
    return r > 0 ? `+${abs}` : r < 0 ? `−${abs}` : '0';
};

const TONE: Record<KardexDiffKind, 'info' | 'warn' | 'danger'> = { NUEVO: 'info', CAMBIO: 'warn', ELIMINADO: 'danger' };
const KIND_LABEL: Record<KardexDiffKind, string> = { NUEVO: 'Nuevo', CAMBIO: 'Cambió', ELIMINADO: 'Borrado' };
const KINDS: { value: KardexDiffKind | ''; label: string }[] = [
    { value: '', label: 'Todo tipo de cambio' },
    { value: 'NUEVO', label: 'Movimientos nuevos' },
    { value: 'CAMBIO', label: 'Movimientos cambiados' },
    { value: 'ELIMINADO', label: 'Movimientos borrados' },
];

const plural = (n: number, one: string, many: string) => `${thousands(n)} ${n === 1 ? one : many}`;

const deltaClass = (n: number | null) => (n == null ? 'text-ink-3' : n > 0 ? 'text-success-strong' : n < 0 ? 'text-danger-strong' : 'text-ink-3');

function Qty({ n }: { n: number | null }) {
    return <span className={`tabular-nums ${deltaClass(n)}`}>{signedQty(n)}</span>;
}

function Impact({ d }: { d: KardexDiff }) {
    const unit = d.unit ? <span className="text-ink-3"> {d.unit.toLowerCase()}</span> : null;
    return (
        <span className="block text-right text-small whitespace-nowrap">
            {(d.inDelta ?? 1) !== 0 && (
                <span className="block">
                    Ingreso <Qty n={d.inDelta} />
                    {unit}
                </span>
            )}
            {(d.outDelta ?? 1) !== 0 && (
                <span className="block">
                    Salida <Qty n={d.outDelta} />
                    {unit}
                </span>
            )}
            {d.inDelta === 0 && d.outDelta === 0 && <span className="text-ink-3">sin cambio de cantidad</span>}
        </span>
    );
}

function what(d: KardexDiff): string {
    if (d.kind === 'NUEVO') return 'Movimiento nuevo';
    if (d.kind === 'ELIMINADO') return 'Se borró del kardex';
    return d.fields.map((f) => `${f.field}: ${f.before || '(vacío)'} → ${f.after || '(vacío)'}`).join(' · ');
}

function DiffTable({ rows, withSeen }: { rows: KardexDiff[]; withSeen: boolean }) {
    return (
        <div className="overflow-x-auto">
            <table className={T.table}>
                <thead>
                    <tr className={T.headRow}>
                        {withSeen && <th className={T.th}>Visto</th>}
                        <th className={T.th}>Mes</th>
                        <th className={T.th}>Vale</th>
                        <th className={T.th}>Producto</th>
                        <th className={T.th}>Qué cambió</th>
                        <th className={T.thNum}>Impacto</th>
                        <th className={T.th}>Registrado por</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((d, i) => (
                        <tr key={`${d.voucher}|${d.sku}|${i}`} className={T.row}>
                            {withSeen && <td className={`${T.td} whitespace-nowrap text-ink-3`}>{dayTime(d.at)}</td>}
                            <td className={`${T.td} whitespace-nowrap`}>
                                {monthName(d.month)}
                                {d.closedMonth && <div className={T.sub}>ya cerrado</div>}
                            </td>
                            <td className={`${T.td} whitespace-nowrap`}>
                                <b>{d.voucher || '—'}</b>
                                <div className={T.sub}>{[d.movement, d.operation].filter(Boolean).join(' · ')}</div>
                            </td>
                            <td className={T.td}>
                                {d.product || '—'}
                                {d.sku && <div className={T.sub}>{d.sku}</div>}
                            </td>
                            <td className={T.td}>
                                <Chip tone={TONE[d.kind]}>{KIND_LABEL[d.kind]}</Chip>
                                <div className="mt-1 max-w-[420px]">{what(d)}</div>
                            </td>
                            <td className={T.td}>
                                <Impact d={d} />
                            </td>
                            <td className={T.td}>
                                {d.responsible || '—'}
                                {d.project && <div className={T.sub}>{d.project}</div>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function SmallTable({ head, rows }: { head: string[]; rows: (string | number | React.ReactNode)[][] }) {
    if (!rows.length) return <Empty>Nada que mostrar.</Empty>;
    return (
        <div className="overflow-x-auto">
            <table className={T.table}>
                <thead>
                    <tr className={T.headRow}>
                        {head.map((h, i) => (
                            <th key={h} className={i ? T.thNum : T.th}>
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => (
                        <tr key={i} className={T.row}>
                            {r.map((c, j) => (
                                <td key={j} className={j ? T.tdNum : T.td}>
                                    {c}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const SUB = 'mb-2 mt-5 text-ui font-semibold text-ink-2';

/**
 * `diffs`: the comparison (with «closedMonth» already as the user's last closing says). `label`:
 * what was compared, for the file name and the empty message («desde el 25/10 10:00», «tu Excel del
 * 02/11 14:28»). `withSeen`: show when each change was seen (the robot's have it; an Excel's not).
 */
export function KardexAnalysis({ diffs, label, withSeen }: { diffs: KardexDiff[]; label: string; withSeen: boolean }) {
    const a = useMemo(() => analyzeKardex(diffs), [diffs]);
    const t = a.totals;
    const [scope, setScope] = useState<'closed' | 'all'>(t.closed ? 'closed' : 'all');
    const [kind, setKind] = useState<KardexDiffKind | ''>('');
    const [month, setMonth] = useState('');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const list = useMemo(() => {
        const words = plain(text).split(/\s+/).filter(Boolean);
        return diffs.filter(
            (d) =>
                (scope === 'all' || d.closedMonth) &&
                (!kind || d.kind === kind) &&
                (!month || d.month === month) &&
                words.every((w) => plain(`${d.voucher} ${d.sku} ${d.product} ${d.responsible} ${d.project} ${d.operation}`).includes(w)),
        );
    }, [diffs, scope, kind, month, text]);
    const paged = usePaged(list, list, 25);
    const scopes: { value: 'closed' | 'all'; label: string }[] = [
        { value: 'closed', label: `Meses cerrados (${thousands(t.closed)})` },
        { value: 'all', label: `Todos (${thousands(t.total)})` },
    ];

    if (!diffs.length) return <Empty>No cambió nada del kardex {label}.</Empty>;
    return (
        <>
            {/* Inside the card of the comparison: the guide's compact KPIs (no nested full cards). */}
            <KpiGrid>
                <Kpi compact label="Movimientos que cambiaron" value={thousands(t.total)}>
                    <KpiNote>
                        {plural(t.new, 'nuevo', 'nuevos')} · {plural(t.changed, 'cambiado', 'cambiados')} · {plural(t.deleted, 'borrado', 'borrados')}
                    </KpiNote>
                </Kpi>
                <Kpi compact label="En meses que ya cerraste" value={thousands(t.closed)} risk={t.closed > 0}>
                    <KpiNote>{t.closed ? `mueven el cierre de ${t.closedMonths} ${t.closedMonths === 1 ? 'mes' : 'meses'}` : 'ningún cierre se movió'}</KpiNote>
                </Kpi>
                <Kpi compact label="Productos afectados" value={thousands(t.products)}>
                    <KpiNote>cuánto cambió cada uno, abajo</KpiNote>
                </Kpi>
                <Kpi compact label="Vales afectados" value={thousands(t.vouchers)}>
                    <KpiNote>el detalle, movimiento por movimiento</KpiNote>
                </Kpi>
            </KpiGrid>

            <div className={SUB}>Por mes del movimiento · clic para ver solo ese mes</div>
            <div className="overflow-x-auto">
                <table className={T.table}>
                    <thead>
                        <tr className={T.headRow}>
                            <th className={T.th}>Mes</th>
                            <th className={T.thNum}>Nuevos</th>
                            <th className={T.thNum}>Cambiados</th>
                            <th className={T.thNum}>Borrados</th>
                            <th className={T.thNum}>Productos</th>
                            <th className={T.thNum}>Vales</th>
                        </tr>
                    </thead>
                    <tbody>
                        {a.months.map((m) => (
                            <tr
                                key={m.month}
                                onClick={() => {
                                    setMonth(month === m.month ? '' : m.month);
                                    if (!m.closed) setScope('all');
                                }}
                                className={`${T.row} cursor-pointer hover:bg-surface-2 ${month === m.month ? 'bg-surface-2' : ''}`}
                            >
                                <td className={`${T.td} font-semibold`}>
                                    {monthName(m.month)} {m.closed && <Chip tone="danger">cerrado</Chip>}
                                </td>
                                <td className={T.tdNum}>{m.new || ''}</td>
                                <td className={T.tdNum}>{m.changed || ''}</td>
                                <td className={T.tdNum}>{m.deleted || ''}</td>
                                <td className={T.tdNum}>{m.products}</td>
                                <td className={T.tdNum}>{m.vouchers}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="grid gap-x-6 lg:grid-cols-[3fr_2fr_2fr]">
                <div>
                    <div className={SUB}>Productos cuyo saldo más cambió{t.closed ? ' (meses cerrados)' : ''}</div>
                    <SmallTable
                        head={['Producto', 'Unidad', 'Saldo']}
                        rows={a.skus.map((x) => [`${x.product || x.sku} (${x.sku})`, x.unit.toLowerCase() || '—', <Qty key="q" n={x.net} />])}
                    />
                </div>
                <div>
                    <div className={SUB}>Por quién registró</div>
                    <SmallTable head={['Registrado por', 'Movimientos']} rows={a.responsibles.slice(0, 10).map((g) => [g.name, g.total])} />
                </div>
                <div>
                    <div className={SUB}>Por tipo de operación</div>
                    <SmallTable head={['Operación', 'Movimientos']} rows={a.operations.slice(0, 10).map((g) => [g.name, g.total])} />
                </div>
            </div>

            <div className={SUB}>Movimiento por movimiento</div>
            <FilterRow>
                <Segmented options={scopes} value={scope} onChange={setScope} />
                <Select label="Tipo de cambio" value={kind} onChange={(v) => setKind(v as KardexDiffKind | '')}>
                    {KINDS.map((k) => (
                        <option key={k.value} value={k.value}>
                            {k.label}
                        </option>
                    ))}
                </Select>
                <Select label="Mes del movimiento" value={month} onChange={setMonth}>
                    <option value="">Todo mes</option>
                    {a.months.map((m) => (
                        <option key={m.month} value={m.month}>
                            {monthName(m.month)}
                        </option>
                    ))}
                </Select>
                <SearchBox value={text} onChange={setText} placeholder="Vale, producto, código, quién registró…" />
                <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true);
                        try {
                            await downloadAnalysis(diffs, a, label);
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    {busy ? 'Armando el Excel…' : 'Descargar en Excel'}
                </Button>
            </FilterRow>
            {paged.total ? (
                <>
                    <DiffTable rows={paged.rows} withSeen={withSeen} />
                    <Pager paged={paged} />
                </>
            ) : (
                <Empty>Ningún movimiento con estos filtros.</Empty>
            )}
        </>
    );
}
