'use client';

// The warning on Resumen: received invoices from suppliers in SUNAT's SSCO list. The port of
// paintSscoWarning (VistaConsultaRuc.html). Over every document of the year, not the filters,
// like the old one; it appears only once both the documents and the list are here.
import Link from 'next/link';
import { useMemo } from 'react';
import { sscoHits } from '../../../modules/ruc/application/views.ts';
import { Notice } from '../../../shared/ui/bits.tsx';
import { thousands } from '../../../shared/ui/format.ts';
import { useDocs } from '../_comprobantes/docs-store.ts';
import { usePeekRucIndex, useRucIndex } from '../_lib/stores.ts';

/** The received documents from SSCO suppliers; null while the documents or the list travel. */
export function useSscoHits() {
    const { snapshot } = useDocs();
    const idx = useRucIndex();
    return useMemo(() => (snapshot && idx.sscoLoaded ? sscoHits(snapshot.docs, idx.ssco) : null), [snapshot, idx]);
}

/** The same with the SSCO list only if it is already in memory, without asking for it (the menu's count). */
export function usePeekSscoHits() {
    const { snapshot } = useDocs();
    const idx = usePeekRucIndex();
    return useMemo(() => (snapshot && idx.sscoLoaded ? sscoHits(snapshot.docs, idx.ssco) : null), [snapshot, idx]);
}

export function SscoWarning() {
    const hits = useSscoHits();
    const { sscoListDate } = useRucIndex();
    if (!hits?.docs.length) return null;
    // A notice of the guide (D:/ui-guia, /componentes/estado and /dev/inroconta): what happens, and
    // where to act on it. It stays while it is true.
    return (
        <Notice tone="danger" cerrable={false}>
            <span>
                <b>
                    {thousands(hits.docs.length)} comprobantes de {thousands(hits.suppliers)} proveedores
                </b>{' '}
                en la lista SSCO de SUNAT (al {sscoListDate}; {thousands(hits.afterFinal)} emitidos después de quedar firme): no sustentan crédito fiscal ni
                gasto.{' '}
                <Link href="/factura?cv=compra&cond=ssco" className="font-medium text-primary">
                    Ver los comprobantes
                </Link>
                {' · '}
                <Link href="/ruc?ssco=1" className="font-medium text-primary">
                    Ver los proveedores
                </Link>
            </span>
        </Notice>
    );
}
