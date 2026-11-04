// Whether a purchase is already in CONCAR (migrations v2 017-018, copied by pnpm concar:sync): a dot
// and a word in every list of documents. Not an alert: a recent invoice is normally still to register,
// so «Falta» is a hollow dot, not a red one; the red dot stays for the Resumen card when it is old.
// It is compared with the ENTRY, not with CONCAR's purchase register: the register leaves the
// exonerated in 0 and loses cents when it rebuilds the base from the IGV. When they differ, both
// amounts and the difference are on sight: Contabilidad has to see at once what is wrong and by
// how much, not hover to find out.
import { concarDiffers, concarRounding, type Doc } from '../../../modules/comprobantes/application/views.ts';
import { money } from '../../../shared/ui/format.ts';

const DOT = 'size-2 flex-none rounded-full';
const MARK = 'inline-flex items-center gap-1.5 text-[11.5px] text-ink-2';

/** The mark needs a line of its own: it carries amounts. */
export const concarWide = (d: Doc) => d.origin === 'compra' && (concarDiffers(d) || concarRounding(d) || d.concarRegister !== null);

/** «ago 2026» out of «11-080001 (ago 2026)»: the month it was registered in CONCAR. */
const month = (concar: string) => [...concar.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).join(' / ');

const signed = (v: number, currency: string) => `${v > 0 ? '+' : ''}${money(v, currency)}`;

export function ConcarMark({ d }: { d: Doc }) {
    if (d.origin !== 'compra') return null;
    if (!d.concar)
        return (
            <span title="Aún no está en CONCAR" className={`${MARK} whitespace-nowrap`}>
                <span aria-hidden className={`${DOT} border border-ink-3`} />
                Falta en CONCAR
            </span>
        );
    const differs = concarDiffers(d);
    const voucher = Math.abs(d.total);
    const diff = d.concarDiff ?? 0;
    const igv = d.concarIgvDiff ?? 0;
    return (
        <span title={`Asiento ${d.concar}`} className={`${MARK} flex-wrap`}>
            <span aria-hidden className={`${DOT} ${differs ? 'bg-warning-strong' : 'bg-success'}`} />
            {differs ? (
                <span>
                    {diff ? (
                        <>
                            CONCAR <b className="text-ink">{money(voucher + diff, d.currency)}</b> · comprobante{' '}
                            <b className="text-ink">{money(voucher, d.currency)}</b> · dif. <b className="text-warning-strong">{signed(diff, d.currency)}</b>
                        </>
                    ) : (
                        'CONCAR = comprobante'
                    )}
                    {!!igv && (
                        <>
                            {' '}
                            · IGV dif. <b className="text-warning-strong">{signed(igv, d.currency)}</b>
                        </>
                    )}{' '}
                    · {month(d.concar)}
                </span>
            ) : (
                <span className="whitespace-nowrap">En CONCAR · {month(d.concar)}</span>
            )}
            {/* Not an error: CONCAR's own rounding. Shown with its sign: a cent more is IGV the supplier did not charge. */}
            {concarRounding(d) && (
                <span
                    className="text-ink-3"
                    title="CONCAR no copia el IGV del proveedor: divide el total entre 1 + la tasa, redondea la base y deja el resto como IGV"
                >
                    · IGV redondeado por CONCAR: {signed(igv, d.currency)}
                </span>
            )}
            {d.concarRegister !== null && (
                <span
                    className="text-ink-3"
                    title="El Registro de Compras de CONCAR deja en 0 lo exonerado o inafecto y recalcula la base desde el IGV; el asiento tiene el total real"
                >
                    · Registro de Compras de CONCAR: {money(d.concarRegister, d.currency)}
                </span>
            )}
        </span>
    );
}
