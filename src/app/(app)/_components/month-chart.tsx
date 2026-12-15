'use client';

// Bars by month, drawn by ECharts as the guide asks for series in time (D:/ui-guia,
// /componentes/graficos and /dev/inroconta): colors from the roles (compras teal, ventas blue,
// always), each bar with its figure on top, the months out of the chosen ones faded. A click on a
// month picks it, a second click lets it go: the screen filters by it.
import { useMemo } from 'react';
import { Chart, type ChartOption } from '../../../shared/ui/chart/chart.tsx';
import { bareFigure, monthLabel } from '../../../shared/ui/format.ts';

export interface MonthSeries {
    name: string;
    /** A role token: 'var(--color-teal)', 'var(--color-primary)'. */
    color: string;
    values: number[];
}

const AXIS = { color: 'var(--color-ink-2)' };
const HEIGHT = '13.125rem';
/** With more months than a year, «S/ 5.5 M» is wider than its bar: only the figure goes on top. */
const ROOMY = 12;

export function MonthChart({
    months,
    series,
    lit,
    short,
    tooltip,
    onPick,
    label,
}: {
    months: string[];
    /** Stacked when more than one (detracciones: compras + ventas). */
    series: MonthSeries[];
    /** The chosen months ([] = none: every bar lit). */
    lit: string[];
    /** The short figure («S/ 4.2 M») on top of each bar and on the axis. */
    short: (n: number) => string;
    /** The line of a month when the cursor is on it. */
    tooltip: (i: number) => string;
    onPick: (month: string) => void;
    label: string;
}) {
    const option = useMemo<ChartOption>(() => {
        const totals = months.map((_, i) => series.reduce((a, s) => a + s.values[i], 0));
        const max = Math.max(0, ...totals.map(Math.abs));
        const figure = (n: number) => (months.length > ROOMY ? bareFigure(n, max) : short(n));
        const faded = (i: number) => lit.length > 0 && !lit.includes(months[i]);
        return {
            // Nothing moves when the data arrives (the guide's principle 4): no growing bars.
            animation: false,
            grid: { left: 4, right: 12, top: 22, bottom: 4, containLabel: true },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p: unknown) => tooltip((p as { dataIndex: number }[])[0].dataIndex) },
            xAxis: {
                type: 'category',
                data: months.map(monthLabel),
                axisLine: { lineStyle: { color: 'var(--color-control)' } },
                axisTick: { show: false },
                axisLabel: AXIS,
            },
            yAxis: {
                type: 'value',
                axisLabel: { ...AXIS, formatter: (n: number) => (n === 0 ? '0' : short(n)) },
                splitLine: { lineStyle: { color: 'var(--color-divider)' } },
            },
            series: series.map((s, si) => ({
                name: s.name,
                type: 'bar',
                stack: series.length > 1 ? 'total' : undefined,
                barMaxWidth: 36,
                cursor: 'pointer',
                data: s.values.map((v, i) => ({
                    value: v,
                    itemStyle: {
                        color: totals[i] < 0 ? 'var(--color-danger)' : s.color,
                        opacity: faded(i) ? 0.3 : 1,
                        borderRadius: si === series.length - 1 ? [3, 3, 0, 0] : 0,
                    },
                })),
                // The figure goes once, on top of the stack.
                label:
                    si === series.length - 1
                        ? {
                              show: true,
                              position: 'top',
                              color: 'var(--color-ink-2)',
                              fontSize: 11,
                              fontWeight: 600,
                              formatter: (p: { dataIndex: number }) => figure(totals[p.dataIndex]),
                          }
                        : undefined,
                labelLayout: { hideOverlap: true },
            })),
        };
    }, [months, series, lit, short, tooltip]);
    const onEvents = useMemo(
        () => ({
            click: (p: { dataIndex?: number }) => {
                if (p.dataIndex === undefined) return;
                const m = months[p.dataIndex];
                onPick(lit.length === 1 && lit[0] === m ? '' : m);
            },
        }),
        [months, lit, onPick],
    );
    return <Chart height={HEIGHT} label={label} option={option} onEvents={onEvents} />;
}
