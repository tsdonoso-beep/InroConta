// Whether a purchase is already in CONCAR (migration v2 017, copied by pnpm concar:sync): a dot and
// a word in every list of documents. Not an alert: a recent invoice is normally still to register,
// so «Falta» is a hollow dot, not a red one; the red dot stays for the Resumen card when it is old.
// With another amount, both amounts and the difference are on sight: Contabilidad has to see at
// once what is wrong and by how much, not hover to find out.
import { concarDiffers, type Doc } from '../../../modules/comprobantes/application/views.ts';
import { money } from '../../../shared/ui/format.ts';

const DOT = 'size-2 flex-none rounded-full';
const MARK = 'inline-flex items-center gap-1.5 text-[11.5px] text-ink-2';

export function ConcarMark({ d }: { d: Doc }) {
    if (d.origin !== 'compra') return null;
    if (concarDiffers(d)) {
        const diff = d.concarDiff ?? 0;
        const voucher = Math.abs(d.total);
        return (
            <span title={`Asiento ${d.concar}`} className={`${MARK} whitespace-nowrap`}>
                <span aria-hidden className={`${DOT} bg-warning-strong`} />
                <span>
                    CONCAR <b className="text-ink">{money(voucher + diff, d.currency)}</b> · comprobante{' '}
                    <b className="text-ink">{money(voucher, d.currency)}</b> · dif.{' '}
                    <b className="text-warning-strong">
                        {diff > 0 ? '+' : ''}
                        {money(diff, d.currency)}
                    </b>
                </span>
            </span>
        );
    }
    const [dot, label, title] = d.concar
        ? ['bg-success', 'En CONCAR', `Asiento ${d.concar}`]
        : ['border border-ink-3', 'Falta en CONCAR', 'Aún no está en el Registro de Compras de CONCAR'];
    return (
        <span title={title} className={`${MARK} whitespace-nowrap`}>
            <span aria-hidden className={`${DOT} ${dot}`} />
            {label}
        </span>
    );
}
