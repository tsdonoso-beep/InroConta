'use client';

// Buscar factura: any document of the year (compras and ventas, no filters) by series-number,
// RUC, number, amount or words, and all of them while nothing is typed; the supplier's card on top when all are of one. The port of the
// «factura» section and buscarFacturas (VistaEjecutivaPagina.html). Every match, with the filters of
// Consulta RUC (date, kind, amount, order) over them and in pages: all in memory, one page drawn.
// The filters sit beside the search box, the rest behind «Más filtros», so the list starts high.
// The search goes in the URL (?buscar=), and the filters with it (docs-list.tsx), for a link.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { decodeDocs, searchDocs, type Doc } from '../../../modules/comprobantes/application/views.ts';
import { Empty, SearchBox } from '../../../shared/ui/bits.tsx';
import { Card } from '../../../shared/ui/card.tsx';
import { Pager, usePaged } from '../../../shared/ui/pager.tsx';
import { useDocs } from '../_comprobantes/docs-store.ts';
import { PageHeader } from '../_comprobantes/page-header.tsx';
import { linesKeyOf, linesStore, serverSearchStore, useRucIndex } from '../_lib/stores.ts';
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
    // Until the months are here (the first visit), the server searches them (never more than 1.5 s,
    // docs/ESTRATEGIA-DE-CARGA.md); then the browser does, letter by letter.
    const onServer = !snapshot && !!query.trim();
    const server = serverSearchStore.use(onServer ? query.trim() : null);
    const serverDocs = useMemo(() => (server.data ? decodeDocs(server.data.wire).docs : null), [server.data]);
    const docs = snapshot?.docs ?? serverDocs ?? NO_DOCS;
    const ready = !!snapshot || (onServer && !!serverDocs);
    const r = useMemo(() => searchDocs(docs, query), [docs, query]);
    const state = useDocList(r.found, idx);
    const paged = usePaged(state.list, null, undefined, docList$.usePage());
    const { title, sums } = listTitle(state, r.total, r.total === 1 ? 'comprobante' : 'comprobantes');
    // Level 2 (docs/ESTRATEGIA-DE-CARGA.md): what opens on a click of a row on screen, its lines, in
    // the background one at a time, so opening it does not wait. Keyed as text: the page's array is
    // new on every render, the keys only change with the page.
    const pageKeys = paged.rows.map(linesKeyOf).join(',');
    useEffect(() => {
        if (!pageKeys) return;
        const t = setTimeout(() => linesStore.prefetchAll(pageKeys.split(',')), 400);
        return () => clearTimeout(t);
    }, [pageKeys]);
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
            {/* The listing pattern of the guide (D:/ui-guia, /patrones/listado): the filter bar on top, the
                count over the rows, the rows in a card and the pager at its foot. The search box is the
                bar's first piece: it never moves, so typing never loses the focus. */}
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
            <Card
                title="Comprobantes"
                note={ready && r.total ? `${title}${sums ? ` · ${sums}` : ''}` : 'Del año, compras y ventas · funciona aunque SUNAT esté caída'}
            >
                {!ready ? (
                    !error && !server.error && [0, 1, 2].map((i) => <InvoiceRowGap key={i} />)
                ) : r.total ? (
                    <>
                        {r.single && <TaxpayerCardView ruc={r.single.ruc} name={r.single.name} idx={idx} />}
                        <div className="flex flex-col">
                            {state.waiting && [0, 1, 2].map((i) => <InvoiceRowGap key={i} />)}
                            {!state.waiting &&
                                paged.rows.map((d) => (
                                    <InvoiceRow key={keyOf(d)} d={d} idx={idx} open={opened.has(keyOf(d))} onToggle={() => toggle(keyOf(d))} />
                                ))}
                            {!state.waiting && !paged.total && <Empty>Ningún comprobante con esos filtros.</Empty>}
                        </div>
                        <Pager paged={paged} />
                    </>
                ) : !query.trim() ? (
                    <Empty>Todavía no hay comprobantes del año.</Empty>
                ) : (
                    <Empty>
                        No hay comprobantes con «{query.trim()}». Prueba solo con el número o con el RUC. Para buscar por producto (lo que dice dentro de la
                        factura), usa <Link href="/precios">Precios</Link>.
                    </Empty>
                )}
            </Card>
        </>
    );
}
