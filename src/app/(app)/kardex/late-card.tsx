'use client';

// Registro tardío: kardex rows registered in a month after the one of their operation (on 02/11/2026,
// 3 661 of 22 304: 966 of October 2025 entered in November). Each moves a month that may have been
// closed already. It needs no history: both dates are in every row of the robot's kardex.
import { useMemo, useState } from 'react';
import { decodeKardexRows, lateRegistrations } from '../../../modules/kardex/application/views.ts';
import { Empty, Notice, T } from '../../../shared/ui/bits.tsx';
import { Card } from '../../../shared/ui/card.tsx';
import { thousands } from '../../../shared/ui/format.ts';
import { Hueco } from '../../../shared/ui/hueco.tsx';
import { kardexRowsStore } from '../_lib/stores.ts';
import { monthName } from './analysis.tsx';

export function LateCard() {
    const { data, error } = kardexRowsStore.use();
    const late = useMemo(() => (data ? lateRegistrations(decodeKardexRows(data).rows) : null), [data]);
    const [all, setAll] = useState(false);
    const months = late ? late.months.filter((m) => m.late) : [];
    const shown = all ? months : months.slice(0, 12);
    return (
        <Card
            className="mb-3.5"
            title="Registro tardío"
            note={late ? `${thousands(late.late)} de ${thousands(late.total)} filas se registraron en un mes posterior al de su operación` : undefined}
        >
            <p className="mb-3 max-w-3xl text-[13px] text-ink-2">
                Movimientos que Almacén registró uno o más meses después de la fecha de operación. Cada uno mueve un mes que pudo estar cerrado.
            </p>
            {error ? (
                <Notice>No se pudo leer el kardex de la base: {error}</Notice>
            ) : !late ? (
                <Hueco className="h-40 w-full" />
            ) : !months.length ? (
                <Empty>Ningún movimiento registrado tarde.</Empty>
            ) : (
                <div className="grid gap-x-6 lg:grid-cols-[2fr_1fr]">
                    <div className="overflow-x-auto">
                        <table className={T.table}>
                            <thead>
                                <tr className={T.headRow}>
                                    <th className={T.th}>Mes de operación</th>
                                    <th className={T.thNum}>Filas</th>
                                    <th className={T.thNum}>Registradas tarde</th>
                                    <th className={T.th}>Se registraron en</th>
                                    <th className={T.thNum}>Atraso máximo</th>
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((m) => (
                                    <tr key={m.month} className={T.row}>
                                        <td className={`${T.td} font-semibold`}>{monthName(m.month)}</td>
                                        <td className={T.tdNum}>{thousands(m.rows)}</td>
                                        <td className={T.tdNum}>
                                            {thousands(m.late)} <span className="text-ink-3">({Math.round((100 * m.late) / m.rows)} %)</span>
                                        </td>
                                        <td className={T.td}>{m.registeredIn.map((r) => `${monthName(r.month)}: ${thousands(r.rows)}`).join(' · ')}</td>
                                        <td className={T.tdNum}>
                                            {m.maxGap} {m.maxGap === 1 ? 'mes' : 'meses'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {months.length > 12 && (
                            <button type="button" className="mt-2 text-[13px] font-semibold text-primary" onClick={() => setAll(!all)}>
                                {all ? 'Ver menos' : `Ver los ${months.length} meses`}
                            </button>
                        )}
                    </div>
                    <div className="overflow-x-auto">
                        <table className={T.table}>
                            <thead>
                                <tr className={T.headRow}>
                                    <th className={T.th}>Quién registró tarde</th>
                                    <th className={T.thNum}>Filas</th>
                                </tr>
                            </thead>
                            <tbody>
                                {late.responsibles.slice(0, 10).map((r) => (
                                    <tr key={r.name} className={T.row}>
                                        <td className={T.td}>{r.name}</td>
                                        <td className={T.tdNum}>{thousands(r.late)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </Card>
    );
}
