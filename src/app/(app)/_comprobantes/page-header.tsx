'use client';

// The title of a SUNAT section (code: drawn at once) with Compras/Ventas on its right, as the
// guide's Resumen (D:/ui-guia, /dev/inroconta): it switches the whole screen. The error of the
// first read of the documents is shown under it, as a notice in words, instead of zeros.
import type { Origin } from '../../../modules/comprobantes/application/views.ts';
import { Notice } from '../../../shared/ui/bits.tsx';
import { Segmented } from '../../../shared/ui/card.tsx';
import { ScreenTitle } from '../_components/screen-title.tsx';
import { useDocs } from './docs-store.ts';
import { setFilters, useFilterState } from './filter-store.ts';

function OriginSwitch() {
    const s = useFilterState();
    return (
        <Segmented<Origin>
            options={[
                { value: 'compra', label: 'Compras' },
                { value: 'venta', label: 'Ventas' },
            ]}
            value={s.origen === 'venta' ? 'venta' : 'compra'}
            onChange={(o) => setFilters({ origen: o === 'venta' ? 'venta' : '' })}
        />
    );
}

/** `origin`: the screen reads compras or ventas (the ones with the SUNAT filter bar). */
export function PageHeader({ title, origin = false }: { title: string; origin?: boolean }) {
    const { error } = useDocs();
    return (
        <>
            <ScreenTitle title={title} right={origin ? <OriginSwitch /> : undefined} />
            {error && (
                <Notice tone="danger" cerrable={false}>
                    No se pudieron leer los comprobantes de la base: {error} El detalle está en el log del servidor.
                </Notice>
            )}
        </>
    );
}
