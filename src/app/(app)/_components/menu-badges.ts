'use client';

// The counts of the menu, by section key, from what is already in this tab's memory (the documents
// and the stores the idle warm-up fills): nothing is asked for them. undefined while a read
// travels: the badge appears when it arrives, on the right of its item (it moves nothing).
import { useMemo } from 'react';
import { toCorrect } from '../../../modules/detracciones/application/views.ts';
import { highNoOcCount, incompleteCount, lastReadChanges, type MenuCount } from '../../../modules/legajo/application/views.ts';
import { useDocs } from '../_comprobantes/docs-store.ts';
import { changesStore, detractionsStore, foldersStore, noOcStore } from '../_lib/stores.ts';
import { usePeekSscoHits } from '../_ruc/ssco-warning.tsx';

// Neutral, as the guide's menu draws them: the count is enough, the color is the section's.
export type MenuBadges = Partial<Record<string, MenuCount>>;

export function useMenuBadges(): MenuBadges {
    const docs = useDocs().snapshot?.docs;
    // peek: the menu only looks at what is in memory; nothing is asked in the background (docs/ESTRATEGIA-DE-CARGA.md).
    const folders = foldersStore.peek();
    const noOc = noOcStore.peek();
    const changes = changesStore.peek();
    const detractions = detractionsStore.peek();
    const ssco = usePeekSscoHits();
    return useMemo(() => {
        const review = docs?.filter((d) => d.origin === 'compra' && d.detractionIssue).length;
        const fix = detractions?.proofs.filter((p) => toCorrect(p.case)).length;
        const sscoDocs = ssco?.docs.length;
        return {
            impuestos: review === undefined ? undefined : { count: review, title: `${review} detracciones a revisar` },
            detracciones:
                fix === undefined ? undefined : { count: fix, title: `${fix} constancias para corregir (el monto no cuadra con la factura, o no hay factura)` },
            ruc: sscoDocs === undefined ? undefined : { count: sscoDocs, title: `${sscoDocs} comprobantes recibidos de proveedores SSCO` },
            legajo: folders ? incompleteCount(folders.folders) : undefined,
            sinoc: noOc ? highNoOcCount(noOc.noOc) : undefined,
            cambios: changes ? lastReadChanges(changes.changes) : undefined,
        };
    }, [docs, folders, noOc, changes, detractions, ssco]);
}
