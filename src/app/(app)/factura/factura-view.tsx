'use client';

// Buscar factura: any document of the year (compras and ventas, no filters) by series-number,
// RUC, number, amount or words, and all of them while nothing is typed; the supplier's card on top when all are of one. The port of the
// «factura» section and buscarFacturas (VistaEjecutivaPagina.html). Every match, with the filters of
// Consulta RUC (date, kind, amount, order) over them and in pages: all in memory, one page drawn.
// The filters sit beside the search box, the rest behind «Más filtros», so the list starts high.
// The search goes in the URL (?buscar=), and the filters with it (docs-list.tsx), for a link.
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { searchDocs, type Doc } from '../../../modules/comprobantes/application/views.ts';
import { SearchBox } from '../../../shared/ui/bits.tsx';
import { Card } from '../../../shared/ui/card.tsx';
import { Pager, usePaged } from '../../../shared/ui/pager.tsx';
import { useDocs } from '../_comprobantes/docs-store.ts';
import { PageHeader } from '../_comprobantes/page-header.tsx';
import { useRucIndex } from '../_lib/stores.ts';
import { urlState } from '../_lib/url-state.ts';
import { DocFilters, docList$, listTitle, useDocList } from '../_ruc/docs-list.tsx';
import { RucListsError, TaxpayerCardView } from '../_ruc/taxpayer-card.tsx';
import { InvoiceRow, InvoiceRowGap } from './invoice-row.tsx';

const search$ = urlState({ q: '' }, { q: 'buscar' });
/** A new search starts without the last one's filters, as when the list was keyed by it. */
const search = (q: string) => {
    search$.set({ q });
    docList$.reset();
};

const keyOf = (d: Doc) => `${d.ruc}|${d.kind}|${d.number}|${d.origin}`;
const NO_DOCS: Doc[] = [];

export function FacturaView() {
    const { snapshot, error } = useDocs();
    const idx = useRucIndex();
    const { q: query } = search$.use();
    const docs = snapshot?.docs ?? NO_DOCS;
    const r = useMemo(() => searchDocs(docs, query), [docs, query]);
    const state = useDocList(r.found, idx);
    const paged = usePaged(state.list, null, undefined, docList$.usePage());
    const { title, sums } = listTitle(state, r.total, r.total === 1 ? 'comprobante' : 'comprobantes');
    // A new search closes the open invoices, as the old one did.
    const [open, setOpen] = useState<{ query: string; keys: ReadonlySet<string> }>({ query, keys: new Set() });
    const opened = open.query === query ? open.keys : new Set<string>();
    const toggle = (k: string) => {
        const next = new Set(opened);
        if (!next.delete(k)) next.add(k);
        setOpen({ query, keys: next });
    };
    return (
        <>
            <PageHeader title="Buscar factura" />
            <RucListsError error={idx.error} />
            <Card
                className="border-primary-line"
                title="Buscar una factura"
                note="En todo el año, compras y ventas (sin filtros) · funciona aunque SUNAT esté caída"
            >
                {/* The search box is the bar's first piece: it never moves, so typing never loses the focus. */}
                <DocFilters
                    docs={r.found}
                    state={state}
                    withFlags
                    lead={
                        <SearchBox
                            value={query}
                            onChange={search}
                            delay={120}
                            className="min-w-[260px] flex-1"
                            placeholder="F001-123, número, RUC, proveedor, monto (ej.: 43.64) o placa"
                        />
                    }
                />
                {!snapshot ? (
                    !error && [0, 1, 2].map((i) => <InvoiceRowGap key={i} />)
                ) : r.total ? (
                    <>
                        {r.single && <TaxpayerCardView ruc={r.single.ruc} name={r.single.name} idx={idx} />}
                        <p className="mt-0.5 mb-2.5 text-xs text-ink-3">
                            {title}
                            {sums && ` · ${sums}`}
                        </p>
                        <div className="mt-1 flex flex-col">
                            {state.waiting && [0, 1, 2].map((i) => <InvoiceRowGap key={i} />)}
                            {!state.waiting &&
                                paged.rows.map((d) => (
                                    <InvoiceRow key={keyOf(d)} d={d} idx={idx} open={opened.has(keyOf(d))} onToggle={() => toggle(keyOf(d))} />
                                ))}
                            {!state.waiting && !paged.total && <p className="px-1 py-2.5 text-[13px] text-ink-3">Ningún comprobante con esos filtros.</p>}
                        </div>
                        <Pager paged={paged} />
                    </>
                ) : !query.trim() ? (
                    <p className="px-1 py-2.5 text-[13px] text-ink-3">Todavía no hay comprobantes del año.</p>
                ) : (
                    <p className="px-1 py-2.5 text-[13px] text-ink-3">
                        No hay comprobantes con «{query.trim()}». Prueba solo con el número o con el RUC. Para buscar por producto (lo que dice dentro de la
                        factura), usa <Link href="/precios">Precios</Link>.
                    </p>
                )}
            </Card>
        </>
    );
}
