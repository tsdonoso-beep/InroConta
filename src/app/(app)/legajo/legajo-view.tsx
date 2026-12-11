'use client';

// Legajo por OC: the OC folders with what their legajo lacks, by area, state, company and buyer,
// and the ranking per buyer. Port of the «legajo» section (pintarLegajo and arrancarBase). The
// filters, the order and the page go in the URL (?area=&estado=&empresa=&comprador=&texto=&orden=&pag=).
import { useEffect, useMemo, useState } from 'react';
import {
    ALL_COMPANIES,
    DEFAULT_FOLDER_FILTERS,
    UNKNOWN_BUYER,
    buyersOf,
    companiesOf,
    effectiveCompany,
    folderList,
    sortFolders,
    type FolderArea,
    type FolderKpis,
    type FolderSort,
    type FolderState,
} from '../../../modules/legajo/application/views.ts';
import { BarRow, FilterRow, Notice, Ring, SearchBox, Select } from '../../../shared/ui/bits.tsx';
import { Card, Kpi, KpiNote, Segmented } from '../../../shared/ui/card.tsx';
import { thousands } from '../../../shared/ui/format.ts';
import { Hueco } from '../../../shared/ui/hueco.tsx';
import { SortSelect, usePaged } from '../../../shared/ui/pager.tsx';
import { KpiGrid } from '../_comprobantes/kpi-cards.tsx';
import { folderStore, foldersStore } from '../_lib/stores.ts';
import { urlState } from '../_lib/url-state.ts';
import { FolderTable } from './folder-table.tsx';
import { ScreenTitle } from '../_components/screen-title.tsx';
import { FilterPill } from '../../../shared/ui/filter-pill.tsx';

const PAGE = 50;

const SORTS: { value: FolderSort; label: string }[] = [
    { value: 'base', label: 'Orden del robot' },
    { value: 'oc-date-desc', label: 'OC más recientes' },
    { value: 'change-desc', label: 'Último cambio' },
    { value: 'amount-desc', label: 'Monto mayor' },
    { value: 'supplier', label: 'Proveedor' },
    { value: 'oc', label: 'Número de OC' },
];

const AREAS: { value: FolderArea; label: string }[] = [
    { value: '', label: 'Todas' },
    { value: '0', label: 'Nacionales' },
    { value: '1', label: 'COMEX' },
];
// Five states: a dropdown pill, not a segmented control (the guide allows 2 to 4 there).
const STATES: { value: FolderState; label: string }[] = [
    { value: 'INC', label: 'Incompletas' },
    { value: 'SUBIR', label: 'Por subir (está en Almacén, COMEX o SUNAT)' },
    { value: 'OK', label: 'Completas' },
    { value: 'VACÍA', label: 'Vacías' },
    { value: '', label: 'Todas' },
];

const view$ = urlState(
    { ...DEFAULT_FOLDER_FILTERS, sort: 'base' as FolderSort, page: '1' },
    { area: 'area', state: 'estado', company: 'empresa', buyer: 'comprador', text: 'texto', sort: 'orden', page: 'pag' },
    { area: AREAS.map((a) => a.value), state: STATES.map((s) => s.value), sort: SORTS.map((s) => s.value) },
);

function LegajoKpis({ k }: { k: FolderKpis | null }) {
    const n = (v: number) => thousands(v);
    return (
        <KpiGrid>
            <Kpi label="Carpetas de OC" value={k && n(k.total)}>
                {k && <KpiNote>{n(k.distinctOcs)} OC distintas</KpiNote>}
            </Kpi>
            <Kpi
                label="Legajo completo"
                value={
                    k && (
                        <Ring pct={k.total ? Math.round((100 * k.complete) / k.total) : 0} color="success">
                            {n(k.complete)} de {n(k.total)}
                            <br />
                            con todo lo que le corresponde
                        </Ring>
                    )
                }
            />
            {k && !k.withSources ? (
                <>
                    <Kpi label="Les falta la guía" value={n(k.missing.guide)} risk>
                        <KpiNote>guía de remisión (bienes)</KpiNote>
                    </Kpi>
                    <Kpi label="Les falta la factura" value={n(k.missing.invoice)}>
                        <KpiNote>
                            acta: {n(k.missing.act)} · DAM: {n(k.missing.dam)} · costeo: {n(k.missing.costing)}
                        </KpiNote>
                    </Kpi>
                </>
            ) : (
                <>
                    <Kpi label="Falta y no está en ningún lado" value={k && n(k.missingNowhere.total)} risk={!!k}>
                        {k && (
                            <KpiNote>
                                guía: {n(k.missingNowhere.guide)} · factura: {n(k.missingNowhere.invoice)} · acta: {n(k.missingNowhere.act)} · DAM:{' '}
                                {n(k.missingNowhere.dam)} · costeo: {n(k.missingNowhere.costing)}
                            </KpiNote>
                        )}
                    </Kpi>
                    <Kpi label="Existe, falta subirla" value={k && n(k.toUpload.total)}>
                        {k && (
                            <KpiNote>
                                guía en Almacén: {n(k.toUpload.guideInWarehouse)} · DAM / costeo en COMEX: {n(k.toUpload.damOrCostingInComex)} · factura en
                                SUNAT: {n(k.toUpload.invoiceInSunat)}
                                <br />
                                sigue incompleta hasta que esté en la carpeta
                            </KpiNote>
                        )}
                    </Kpi>
                </>
            )}
            <Kpi label="Sin factura de SUNAT" value={k && n(k.withoutSunatInvoice)}>
                {k && <KpiNote>carpetas sin ninguna factura unida</KpiNote>}
            </Kpi>
        </KpiGrid>
    );
}

export function LegajoView() {
    const { data, error } = foldersStore.use();
    const filters = view$.use();
    const { sort } = filters;
    const setSort = (s: FolderSort) => view$.set({ sort: s });
    const [open, setOpen] = useState<number | null>(null);

    const folders = useMemo(() => data?.folders ?? [], [data]);
    const company = effectiveCompany(folders, filters.company);
    const f = useMemo(() => ({ area: filters.area, state: filters.state, buyer: filters.buyer, text: filters.text, company }), [filters, company]);
    const view = useMemo(() => {
        if (!data) return null;
        const v = folderList(folders, f);
        return { ...v, list: sortFolders(v.list, sort) };
    }, [data, folders, f, sort]);
    const paged = usePaged(view?.list ?? [], view, PAGE, view$.usePage());
    const buyers = useMemo(() => buyersOf(folders), [folders]);
    const companies = useMemo(() => companiesOf(folders), [folders]);
    const indexOf = useMemo(() => new Map(folders.map((x, i) => [x, i])), [folders]);

    // The details of every row on screen, one at a time in the background (the store queues them)
    // and kept in this tab's memory: opening one of them is then instant. A hover puts its row
    // first; turning the page queues the new page's rows. Each costs the base ~0.9 s (P-012: the base
    // recomputes the company-wide crosses per folder; until that is fixed, this hides it).
    // Keyed by the ids as text: the page's array is new on every render, the ids only change with the page.
    const pageIds = paged.rows
        .map((x) => x.folderId)
        .filter(Boolean)
        .join(',');
    useEffect(() => {
        if (!pageIds) return;
        const t = setTimeout(() => folderStore.prefetchAll(pageIds.split(',')), 400);
        return () => clearTimeout(t);
    }, [pageIds]);

    const change = view$.set;

    return (
        <>
            <ScreenTitle title="Legajo por OC" />
            {error && <Notice>No se pudieron leer las carpetas de OC de la base: {error} El detalle está en el log del servidor.</Notice>}
            <FilterRow>
                <Segmented options={AREAS} value={filters.area} onChange={(area) => change({ area })} />
                <FilterPill options={STATES} value={filters.state} onChange={(state) => change({ state })} />
                <Select
                    label="Empresa"
                    title="La contabilidad se lleva por empresa: INROPRIN o cada consorcio"
                    value={company}
                    onChange={(v) => {
                        change({ company: v });
                        setOpen(null);
                    }}
                >
                    {data ? (
                        companies.map((c) => (
                            <option key={c.company} value={c.company}>
                                {c.company} ({thousands(c.count)})
                            </option>
                        ))
                    ) : (
                        <option value={filters.company}>{filters.company}</option>
                    )}
                    <option value={ALL_COMPANIES}>Todas las empresas{data ? ` (${thousands(folders.length)})` : ''}</option>
                </Select>
                <Select label="Comprador" value={filters.buyer} onChange={(buyer) => change({ buyer })}>
                    <option value="">Todos los compradores</option>
                    {buyers.map((b) => (
                        <option key={b} value={b}>
                            {b}
                        </option>
                    ))}
                    <option value={UNKNOWN_BUYER}>Comprador por identificar</option>
                </Select>
                <SearchBox value={filters.text} onChange={(text) => change({ text })} placeholder="OC, proveedor, proyecto o lo que falta (guía, DAM…)" />
                <SortSelect value={sort} onChange={setSort} options={SORTS} />
            </FilterRow>
            <LegajoKpis k={view?.kpis ?? null} />
            <div className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_300px]">
                <Card title="Carpetas de OC" note={view ? `${thousands(view.list.length)} carpetas` : <Hueco className="h-3.5 w-20" />}>
                    <FolderTable
                        view={view}
                        text={filters.text}
                        paged={paged}
                        indexOf={indexOf}
                        open={open}
                        onToggle={(i) => setOpen((o) => (o === i ? null : i))}
                        onShowAll={(otherCompany) => change({ state: '', ...(otherCompany ? { company: ALL_COMPANIES } : {}) })}
                    />
                </Card>
                <Card title="Por comprador" note="% de sus carpetas con el legajo completo">
                    {view
                        ? view.ranking.map((r) => (
                              <BarRow
                                  key={r.buyer}
                                  label={r.buyer === UNKNOWN_BUYER ? 'Por identificar' : r.buyer}
                                  figures={
                                      <>
                                          <b>{r.pct} %</b> · {r.complete} de {r.count}
                                      </>
                                  }
                                  pct={r.pct}
                                  color={r.pct >= 80 ? 'success' : r.pct >= 50 ? 'primary' : 'warning'}
                                  title="Ver sus carpetas"
                                  chosen={filters.buyer === r.buyer}
                                  onClick={() => change({ buyer: r.buyer })}
                              />
                          ))
                        : !error && [0, 1, 2, 3, 4].map((i) => <Hueco key={i} className="mb-4 h-8 w-full" />)}
                </Card>
            </div>
        </>
    );
}
