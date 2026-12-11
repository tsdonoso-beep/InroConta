// The KPI cards Resumen and Impuestos share (pintarKpis and kpiIgv of the Apps Script view).
// With `k` null (documents still travelling) each card is drawn with its real label and a gap.
import Link from 'next/link';
import type { Kpis } from '../../../modules/comprobantes/application/views.ts';
import { Kpi, KpiNote } from '../../../shared/ui/card.tsx';
import { money, monthLabel, pct, thousands } from '../../../shared/ui/format.ts';

type K = { k: Kpis | null; cur: string };

export function TotalKpi({ k, buying, cur }: K & { buying: boolean }) {
    return (
        <Kpi label={buying ? 'Compras' : 'Ventas'} value={k && money(k.net, cur)}>
            {k && (
                <KpiNote>
                    {thousands(k.count)} comprobantes
                    {k.change && (
                        <>
                            {' · '}
                            <b className={k.change.pct > 0 ? 'text-danger' : k.change.pct < 0 ? 'text-success-strong' : 'text-ink-3'}>
                                {k.change.pct > 0 ? '+' : ''}
                                {k.change.pct} %
                            </b>{' '}
                            frente a {k.change.previous}
                        </>
                    )}
                </KpiNote>
            )}
        </Kpi>
    );
}

export const PartiesKpi = ({ k, buying, cur }: K & { buying: boolean }) => (
    <Kpi label={buying ? 'Proveedores' : 'Clientes'} value={k && thousands(k.parties)}>
        {k && <KpiNote>{k.count ? `${money(k.net / Math.max(k.parties, 1), cur, true)} en promedio` : ''}</KpiNote>}
    </Kpi>
);

export const NotesKpi = ({ k, cur }: K) => (
    // Not a risk: the notes are already taken off the total (no red dot).
    <Kpi label="Notas de crédito" value={k && money(k.notes.total, cur)}>
        {k && <KpiNote>{k.notes.count} notas · ya restadas del total</KpiNote>}
    </Kpi>
);

/** IGV and taxable base, to check: base × 18 % should give the IGV. */
export function IgvKpi({ k, cur }: K) {
    // A book without the breakdown has no IGV card: drawn only while it is not known yet.
    if (k && !k.igv) return null;
    const igv = k?.igv ?? null;
    return (
        <Kpi label="IGV" value={igv && money(igv.igv, cur)}>
            {igv && (
                <>
                    <KpiNote>
                        Base gravada {money(igv.base, cur, true)} · IGV ÷ base = <b>{igv.rate} %</b>
                        {igv.rate > 0 && igv.rate < 17.9 && <span className="text-ink-3"> (hay compras al 10 %: restaurantes y hoteles MYPE)</span>}
                    </KpiNote>
                    {igv.withoutBreakdown > 0 && <KpiNote>{igv.withoutBreakdown} comprobantes sin desglose</KpiNote>}
                </>
            )}
        </Kpi>
    );
}

export function UntaxedKpi({ k, cur }: K) {
    if (k && !k.igv) return null;
    const igv = k?.igv ?? null;
    return (
        <Kpi label="No gravado" value={igv && money(igv.untaxed, cur)}>
            {igv && <KpiNote>inafecto, exonerado y otros tributos · {pct(igv.untaxed, Math.abs(igv.base + igv.igv + igv.untaxed))} % del total</KpiNote>}
        </Kpi>
    );
}

export const DetractionKpi = ({ k }: { k: Kpis | null }) => (
    <Kpi label="Detracción" value={k && money(k.detraction.total, 'PEN')} risk={!!k && k.detraction.toReview > 0}>
        {k && (
            <>
                <KpiNote>
                    {k.detraction.count} comprobantes con detracción
                    {k.detraction.toReview > 0 && <b className="text-danger"> · {k.detraction.toReview} a revisar</b>}
                </KpiNote>
                {(k.detraction.withProof > 0 || k.detraction.missingProof > 0) && (
                    <KpiNote>
                        {k.detraction.withProof} con su constancia
                        {k.detraction.missingProof > 0 && <b className="text-danger"> · {k.detraction.missingProof} sin constancia</b>}
                    </KpiNote>
                )}
            </>
        )}
    </Kpi>
);

/** YYYYMM of the month before last: Contabilidad registers a month during the next one, so older is late. */
function lateBefore(now = new Date()): string {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** How much of the purchases is already registered in CONCAR (pnpm concar:sync, migration v2 017). */
export function ConcarKpi({ k, cur }: K) {
    const c = k?.concar ?? null;
    const late = !!c?.oldestMissing && c.oldestMissing < lateBefore();
    // An entry that does not match SUNAT and is still there after a month was forgotten: same red dot.
    const lateDiffer = !!c?.oldestDiffer && c.oldestDiffer < lateBefore();
    return (
        <Kpi label="Registrado en CONCAR" value={c && String(pct(c.registered, c.registered + c.missing))} unit="%" risk={late || lateDiffer}>
            {c && (
                <>
                    <KpiNote>
                        {thousands(c.registered)} de {thousands(c.registered + c.missing)} comprobantes
                    </KpiNote>
                    {c.differ > 0 && (
                        <KpiNote>
                            <b className="text-warning-strong">{thousands(c.differ)} por revisar en CONCAR</b> · desde{' '}
                            <b className={lateDiffer ? 'text-danger' : ''}>{monthLabel(c.oldestDiffer)}</b> ·{' '}
                            <Link href="/factura?cv=compra&concar=diff" className="font-semibold text-primary">
                                Ver
                            </Link>
                        </KpiNote>
                    )}
                    {c.missing > 0 && (
                        <KpiNote>
                            {thousands(c.missing)} por registrar ({money(c.missingTotal, cur, true)}) · desde{' '}
                            <b className={late ? 'text-danger' : ''}>{monthLabel(c.oldestMissing)}</b> ·{' '}
                            <Link href="/factura?cv=compra&concar=missing" className="font-semibold text-primary">
                                Ver
                            </Link>
                        </KpiNote>
                    )}
                </>
            )}
        </Kpi>
    );
}

// Even rows, as the guide's dashboard pattern (D:/ui-guia, /patrones/tablero): two or four in one
// row, three, five or six in rows of three, seven or more in rows of four, so no card is left
// alone on a row and every figure has room (Montserrat is wide). Counted on the cards actually
// drawn (:has), since a KPI component may draw nothing.
const KPI_GRID =
    'mb-3.5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 lg:[&:has(>:nth-child(2):last-child)]:grid-cols-2 lg:[&:has(>:nth-child(4):last-child)]:grid-cols-4 lg:[&:has(>:nth-child(7))]:grid-cols-4 lg:[&:has(>:only-child)]:grid-cols-1';

export const KpiGrid = ({ children }: { children: React.ReactNode }) => <div className={KPI_GRID}>{children}</div>;
