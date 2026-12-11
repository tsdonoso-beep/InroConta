'use client';

// The charts of Resumen: bars by month (ECharts, as the guide asks for series in time), the rows
// by type (BarRow: the guide allows no pie of more than 3 slices) and the supplier × month heat map.
import type { DocKind, HeatRow, KindSlice, MonthBar } from '../../../modules/comprobantes/application/views.ts';
import { useCallback, useMemo } from 'react';
import { BarRow, Empty } from '../../../shared/ui/bits.tsx';
import { money, monthLabel, pct, thousands } from '../../../shared/ui/format.ts';
import { Hueco } from '../../../shared/ui/hueco.tsx';
import { MonthChart } from '../_components/month-chart.tsx';

export const KIND: Record<DocKind, { label: string }> = {
    F: { label: 'Facturas' },
    B: { label: 'Boletas' },
    C: { label: 'Notas de crédito' },
    D: { label: 'Notas de débito' },
    U: { label: 'DUA (importación)' },
    O: { label: 'Otros' },
};

/** Bars by month of the documents (MonthChart, ECharts); a click on a month filters it. */
export function MonthBars({
    bars,
    lit,
    currency,
    buying,
    onPick,
}: {
    bars: MonthBar[];
    lit: string[];
    currency: string;
    buying: boolean;
    onPick: (m: string) => void;
}) {
    const series = useMemo(
        () => [{ name: buying ? 'Compras' : 'Ventas', color: buying ? 'var(--color-teal)' : 'var(--color-primary)', values: bars.map((b) => b.total) }],
        [bars, buying],
    );
    const short = useCallback((n: number) => money(n, currency, true), [currency]);
    const tooltip = useCallback(
        (i: number) => `${monthLabel(bars[i].month)}: ${money(bars[i].total, currency)} · ${thousands(bars[i].count)} comprobantes`,
        [bars, currency],
    );
    return (
        <MonthChart
            months={bars.map((b) => b.month)}
            series={series}
            lit={lit}
            short={short}
            tooltip={tooltip}
            onPick={onPick}
            label={`${buying ? 'Compras' : 'Ventas'} por mes`}
        />
    );
}

/** The documents by type, one row with its bar each (the guide: no pie of more than 3 slices), largest first. */
export function KindBars({ slices, currency }: { slices: KindSlice[]; currency: string }) {
    const total = slices.reduce((a, s) => a + s.total, 0);
    if (!total) return <Empty>Sin comprobantes con este filtro.</Empty>;
    const sorted = [...slices].sort((a, b) => b.total - a.total);
    const max = sorted[0].total || 1;
    return sorted.map((s, i) => (
        <BarRow
            key={s.kind}
            label={KIND[s.kind].label}
            figures={
                <>
                    <b>{money(s.total, currency, true)}</b> · {pct(s.total, total)} %
                </>
            }
            note={`${thousands(s.count)} comprobantes`}
            pct={(100 * s.total) / max}
            color={i === 0 ? 'primary' : 'teal'}
        />
    ));
}

export function HeatMap({ months, rows, lit, currency }: { months: string[]; rows: HeatRow[]; lit: string[]; currency: string }) {
    if (!rows.length) return <p className="text-ui text-ink-3">Sin datos.</p>;
    const max = Math.max(1, ...rows.flatMap((r) => months.map((m) => r.byMonth[m] ?? 0)));
    return (
        <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-[3px] text-small">
                <thead>
                    {/* Months as the guide writes them, lower case («jul 26»): no upper case here. */}
                    <tr className="text-small font-medium text-ink-2">
                        <th />
                        {months.map((m) => (
                            <th key={m} className={`px-1 pb-1 whitespace-nowrap ${lit.includes(m) ? 'text-ink' : ''}`}>
                                {monthLabel(m)}
                            </th>
                        ))}
                        <th className="text-right">6 meses</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.ruc}>
                            <td className="max-w-[260px] truncate pr-2.5 font-semibold" title={r.name}>
                                {r.name}
                            </td>
                            {months.map((m) => {
                                const v = r.byMonth[m] ?? 0,
                                    a = v > 0 ? 0.08 + (0.8 * v) / max : 0;
                                return (
                                    <td
                                        key={m}
                                        title={`${r.name} · ${monthLabel(m)}: ${money(v, currency)}`}
                                        className={`min-w-[66px] rounded-inner px-1 py-2 text-center whitespace-nowrap tabular-nums ${a > 0.55 ? 'text-on-fill' : v ? 'text-ink' : 'text-disabled-ink'} ${lit.includes(m) ? 'outline-2 outline-ink' : ''}`}
                                        style={{ background: `color-mix(in oklab, var(--color-teal) ${Math.round(a * 100)}%, transparent)` }}
                                    >
                                        {v ? money(v, currency, true) : '—'}
                                    </td>
                                );
                            })}
                            <td className="pl-2.5 text-right font-semibold whitespace-nowrap">{money(r.total, currency, true)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** The bars while the documents travel: the same 210 px box, bars as gaps (shorter than real). */
export function MonthBarsGap() {
    return (
        <div className="flex h-[210px] items-end gap-2.5 pt-1.5">
            {[60, 75, 70, 55, 50, 40, 45, 35, 30].map((h, i) => (
                <div key={i} className="flex h-full flex-[1_0_46px] flex-col items-center justify-end gap-1.5">
                    <Hueco className="h-3 w-10" />
                    <span className="block w-[70%] max-w-[46px] animate-pulse rounded-t-[7px] rounded-b-[3px] bg-ink/10" style={{ height: h }} />
                    <Hueco className="h-3 w-9" />
                </div>
            ))}
        </div>
    );
}

/** The rows by type while the documents travel: the label and the bar of each, as gaps. */
export function KindBarsGap() {
    return [0, 1, 2, 3].map((i) => (
        <div key={i} className="mb-[11px] py-1">
            <div className="mb-[5px] flex justify-between gap-2.5">
                <Hueco className="h-4 w-36" />
                <Hueco className="h-4 w-20" />
            </div>
            <Hueco className="h-2 w-full" />
        </div>
    ));
}
