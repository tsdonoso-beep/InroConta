'use client';

// Resumen: the KPIs, the bars by month and the rows by type. The port of the «resumen»
// section of the Apps Script view. Everything is drawn at once; only the numbers wait for the
// documents (read once per tab, docs-store.ts), and on a first visit for less: the cover
// (cover-store.ts) gives the figures of the year while they travel.
import { currentYear } from '../../../modules/comprobantes/application/views.ts';
import { Card } from '../../../shared/ui/card.tsx';
import { KindBars, KindBarsGap, MonthBars, MonthBarsGap } from '../_comprobantes/charts.tsx';
import { FilterBar } from '../_comprobantes/filters.tsx';
import { ConcarKpi, DetractionKpi, IgvKpi, KpiGrid, NotesKpi, PartiesKpi, TotalKpi } from '../_comprobantes/kpi-cards.tsx';
import { PageHeader } from '../_comprobantes/page-header.tsx';
import { useSunatView } from '../_comprobantes/use-sunat-view.ts';
import { SscoWarning } from '../_ruc/ssco-warning.tsx';

export function ResumenView() {
    const v = useSunatView({ cover: true });
    const { k, view, cur, buying } = v;
    return (
        <>
            <PageHeader title="Resumen" origin />
            <FilterBar {...v.bar} />
            <SscoWarning />
            <KpiGrid>
                <TotalKpi k={k} buying={buying} cur={cur} />
                <PartiesKpi k={k} buying={buying} cur={cur} />
                <NotesKpi k={k} cur={cur} />
                <IgvKpi k={k} cur={cur} />
                <DetractionKpi k={k} />
                {buying && <ConcarKpi k={k} cur={cur} />}
            </KpiGrid>
            <div className="grid gap-3.5 lg:grid-cols-[1.55fr_1fr]">
                <Card title={`${buying ? 'Compras' : 'Ventas'} por mes`} note="clic en un mes para filtrar · notas de crédito restadas">
                    {view ? (
                        <MonthBars bars={view.bars} lit={v.lit} currency={cur} buying={buying} onPick={(m) => v.set({ period: m ? `m${m}` : currentYear() })} />
                    ) : (
                        <MonthBarsGap />
                    )}
                </Card>
                <Card title="Por tipo de comprobante" note="monto sin signo">
                    {view ? <KindBars slices={view.slices} currency={cur} /> : <KindBarsGap />}
                </Card>
            </div>
        </>
    );
}
