// Whether a purchase is already in CONCAR (migrations v2 017-018, copied by pnpm concar:sync). In
// every list, one short mark: «En CONCAR · oct 2026», «Falta en CONCAR» (hollow: a recent invoice
// is normally still to register) or «Revisar en CONCAR» when its entry does not match SUNAT. The
// amounts are in the invoice's detail (ConcarDetail): the row only says that something is wrong,
// the click says what and by how much (Gabo, 04/11/2026: the amounts in the row were too much).
// It is compared with the ENTRY, not with CONCAR's purchase register: the register leaves the
// exonerated in 0 and loses cents when it rebuilds the base from the IGV.
import { concarDiffers, concarRounding, type Doc } from '../../../modules/comprobantes/application/views.ts';
import { money } from '../../../shared/ui/format.ts';

const DOT = 'size-2 flex-none rounded-full';
const MARK = 'inline-flex items-center gap-1.5 text-[11.5px] whitespace-nowrap text-ink-2';

/** «ago 2026» out of «11-080001 (ago 2026)»: the month it was registered in CONCAR. */
const month = (concar: string) => [...concar.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).join(' / ');

const signed = (v: number, currency: string) => `${v > 0 ? '+' : ''}${money(v, currency)}`;

export function ConcarMark({ d }: { d: Doc }) {
    if (d.origin !== 'compra') return null;
    const [dot, label, title] = !d.concar
        ? ['border border-ink-3', 'Falta en CONCAR', 'Aún no está en CONCAR']
        : concarDiffers(d)
          ? ['bg-warning-strong', 'Revisar en CONCAR', 'El asiento no cuadra con SUNAT: ábrela para ver cuánto']
          : ['bg-success', `En CONCAR · ${month(d.concar)}`, `Asiento ${d.concar}`];
    return (
        <span title={title} className={`${MARK} ${concarDiffers(d) ? 'font-semibold text-warning-strong' : ''}`}>
            <span aria-hidden className={`${DOT} ${dot}`} />
            {label}
        </span>
    );
}

/** What CONCAR says of the invoice, in its detail: where, and what does not match. */
export function ConcarDetail({ d }: { d: Doc }) {
    if (d.origin !== 'compra' || !d.concar) return null;
    const voucher = Math.abs(d.total);
    const diff = d.concarDiff ?? 0;
    const igv = d.concarIgvDiff ?? 0;
    const rounding = concarRounding(d);
    const b = (v: string, warn = false) => <b className={warn ? 'text-warning-strong' : 'text-ink'}>{v}</b>;
    return (
        <div className="mb-3 flex flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-2">
            <span>CONCAR: asiento {b(d.concar)}</span>
            {!!diff && (
                <span>
                    Total del asiento {b(money(voucher + diff, d.currency))} · comprobante {b(money(voucher, d.currency))} · diferencia{' '}
                    {b(signed(diff, d.currency), true)}
                </span>
            )}
            {!!igv && !rounding && <span>IGV del asiento distinto al del comprobante: {b(signed(igv, d.currency), true)}</span>}
            {rounding && (
                <span>
                    IGV redondeado por CONCAR: {b(signed(igv, d.currency))}. CONCAR no copia el IGV del proveedor: divide el total entre 1 + la tasa, redondea
                    la base y deja el resto como IGV.
                </span>
            )}
            {d.concarRegister !== null && (
                <span>
                    El Registro de Compras de CONCAR muestra {b(money(d.concarRegister, d.currency))}: deja en 0 lo exonerado o inafecto y recalcula la base
                    desde el IGV; el asiento tiene el total real.
                </span>
            )}
        </div>
    );
}
