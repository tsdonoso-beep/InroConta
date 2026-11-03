// Whether a purchase is already in CONCAR (migration v2 017, copied by pnpm concar:sync): a dot and
// a word in every list of documents. Not an alert: a recent invoice is normally still to register,
// so «Falta» is a hollow dot, not a red one; the red dot stays for the Resumen card when it is old.
import { concarDiffers, type Doc } from '../../../modules/comprobantes/application/views.ts';
import { money } from '../../../shared/ui/format.ts';

export function ConcarMark({ d }: { d: Doc }) {
    if (d.origin !== 'compra') return null;
    const [dot, label, title] = !d.concar
        ? ['border border-ink-3', 'Falta en CONCAR', 'Aún no está en el Registro de Compras de CONCAR']
        : concarDiffers(d)
          ? ['bg-warning-strong', 'CONCAR: otro monto', `Asiento ${d.concar}: CONCAR dice ${money(Math.abs(d.total) + (d.concarDiff ?? 0), d.currency)}`]
          : ['bg-success', 'En CONCAR', `Asiento ${d.concar}`];
    return (
        <span title={title} className="inline-flex items-center gap-1.5 text-[11.5px] whitespace-nowrap text-ink-2">
            <span aria-hidden className={`size-2 flex-none rounded-full ${dot}`} />
            {label}
        </span>
    );
}
