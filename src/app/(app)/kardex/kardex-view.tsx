'use client';

// Kardex: the Almacén kardex per month of operation and what changed in it after each month
// closed (reuniones con Contabilidad del 27/10 y el 03/11/2026: lo que cuenta es el cierre
// mensual, pero José necesita saber qué se movió después y contra su última descarga). The robot
// reads the whole kardex twice a day and notes every new, changed or deleted movement (migration
// v2 016). On top: the comparison since a date or against an uploaded Excel (compare-panel.tsx),
// the months and the late registrations (late-card.tsx). Only the numbers wait for the base.
import { useMemo, useState } from 'react';
import { kardexKpis, postClosingByMonth, withClosing, type KardexKpis, type KardexMonth } from '../../../modules/kardex/application/views.ts';
import { Empty, Notice, T } from '../../../shared/ui/bits.tsx';
import { Card, Chip, Kpi, KpiNote } from '../../../shared/ui/card.tsx';
import { dayTime, thousands } from '../../../shared/ui/format.ts';
import { Hueco } from '../../../shared/ui/hueco.tsx';
import { KpiGrid } from '../_comprobantes/kpi-cards.tsx';
import { kardexStore } from '../_lib/stores.ts';
import { monthName } from './analysis.tsx';
import { ComparePanel, useClosedThrough } from './compare-panel.tsx';
import { LateCard } from './late-card.tsx';
import { ScreenTitle } from '../_components/screen-title.tsx';

function KardexKpiCards({ k, lastReadAt, firstReadAt }: { k: KardexKpis | null; lastReadAt: string | null; firstReadAt: string }) {
    const since = firstReadAt ? `desde el ${dayTime(firstReadAt)}` : 'desde la primera lectura';
    return (
        <KpiGrid>
            <Kpi label="Cambios en meses que ya cerraste" value={k && thousands(k.closedChanges)} risk={!!k && k.closedChanges > 0}>
                {k && (
                    <KpiNote>
                        {k.closedChanges
                            ? `${thousands(k.closedMovements)} movimientos de ${k.closedMonths} ${k.closedMonths === 1 ? 'mes' : 'meses'} · ${since}`
                            : `ninguno ${since}`}
                    </KpiNote>
                )}
            </Kpi>
            <Kpi label="Cambios esta semana" value={k && thousands(k.lastWeek)}>
                {k && <KpiNote>de cualquier mes, en los últimos 7 días</KpiNote>}
            </Kpi>
            <Kpi label="Movimientos del mes" value={k && thousands(k.current?.movements ?? 0)}>
                {k && <KpiNote>{k.current ? `${thousands(k.current.vouchers)} vales hasta hoy` : 'todavía ninguno'}</KpiNote>}
            </Kpi>
            <Kpi label="Última lectura" value={lastReadAt === null ? null : lastReadAt ? dayTime(lastReadAt) : '—'}>
                {lastReadAt !== null && <KpiNote>{lastReadAt ? 'el robot lee el kardex dos veces al día' : 'el robot todavía no lo leyó'}</KpiNote>}
            </Kpi>
        </KpiGrid>
    );
}

function MonthsTable({ months, post }: { months: KardexMonth[]; post: Map<string, number> }) {
    const [all, setAll] = useState(false);
    if (!months.length) return <Empty>Todavía no hay movimientos del kardex en la base.</Empty>;
    const shown = all ? months : months.slice(0, 12);
    return (
        <div className="overflow-x-auto">
            <table className={T.table}>
                <thead>
                    <tr className={T.headRow}>
                        <th className={T.th}>Mes</th>
                        <th className={T.thNum}>Movimientos</th>
                        <th className={T.thNum}>Vales</th>
                        <th className={T.thNum}>Anulados</th>
                        <th className={T.thNum}>Cambios después del cierre</th>
                    </tr>
                </thead>
                <tbody>
                    {shown.map((m) => {
                        const n = post.get(m.month) ?? 0;
                        return (
                            <tr key={m.month} className={T.row}>
                                <td className={`${T.td} font-semibold`}>{monthName(m.month)}</td>
                                <td className={T.tdNum}>{thousands(m.movements)}</td>
                                <td className={T.tdNum}>{thousands(m.vouchers)}</td>
                                <td className={T.tdNum}>{m.voided ? thousands(m.voided) : ''}</td>
                                <td className={T.tdNum}>{n ? <Chip tone="danger">{thousands(n)}</Chip> : <span className="text-ink-3">—</span>}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {months.length > 12 && (
                <button type="button" className="mt-2 text-ui font-semibold text-primary" onClick={() => setAll(!all)}>
                    {all ? 'Ver menos' : `Ver los ${months.length} meses`}
                </button>
            )}
        </div>
    );
}

export function KardexView() {
    const { data, error } = kardexStore.use();
    const closedThrough = useClosedThrough();
    const v = useMemo(() => {
        if (!data) return null;
        const changes = withClosing(data.changes, closedThrough);
        return { k: kardexKpis(data.months, changes), post: postClosingByMonth(changes) };
    }, [data, closedThrough]);
    const empty = !!data && !data.months.length && !data.lastReadAt;

    return (
        <>
            <ScreenTitle title="Kardex" />
            {error ? (
                <Notice>No se pudo leer el kardex de la base: {error} El detalle está en el log del servidor.</Notice>
            ) : (
                <>
                    {empty && (
                        <Notice tone="info">
                            El robot todavía no leyó el kardex completo. Empieza solo cuando la hoja privada de fuentes tenga la pestaña «KARDEX - MOVIMIENTOS»
                            (CopiarFuentes.gs actualizado) y corra «Carpetas de OC».
                        </Notice>
                    )}
                    <KardexKpiCards k={v?.k ?? null} lastReadAt={data ? data.lastReadAt : null} firstReadAt={data?.firstReadAt ?? ''} />
                    <ComparePanel data={data} />
                    <Card
                        className="mb-3.5"
                        title="Por mes de operación"
                        note="Lo que tiene hoy el kardex · «cambios después del cierre»: en meses hasta tu último cierre, desde que el robot lo lee"
                    >
                        {v && data ? <MonthsTable months={data.months} post={v.post} /> : <Hueco className="h-40 w-full" />}
                    </Card>
                    <LateCard />
                </>
            )}
        </>
    );
}
