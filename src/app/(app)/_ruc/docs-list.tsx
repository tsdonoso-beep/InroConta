'use client';

// The filters of a list of documents (date of issue, kind, origin, currency, amount and order) and
// the list of one RUC's documents with us (Consulta RUC) that uses them. Buscar factura uses the same
// filters over its rows. Everything is already in the browser (the docs store), so a filter answers
// at once; only the page on screen is drawn (shared/ui/pager.tsx). Buscar factura adds what SUNAT says
// of each document's RUC (SSCO, not active or not found), which needs the RUC cards. The filters, the
// order and the page go in the URL (?emision=&clase=&cv=&mon=&desde=&hasta=&placa=&concar=&cond=&cpe_orden=&cpe_pag=):
// the two screens never show it at once, so they share one store.
import { SlidersHorizontal } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
    currenciesOf,
    DOC_LIST_DEFAULT,
    isFiltered,
    issueMonths,
    listDocs,
    sumsByCurrency,
    type Doc,
    type DocListFilter,
    type DocSort,
    type ConcarFilter,
    type PlateFilter,
} from '../../../modules/comprobantes/application/views.ts';
import { docHasFlag, type DocFlag, type PartyLookup } from '../../../modules/ruc/application/views.ts';
import { CONTROL, Empty, FilterRow, Select, TextButton } from '../../../shared/ui/bits.tsx';
import { Card } from '../../../shared/ui/card.tsx';
import { money, thousands } from '../../../shared/ui/format.ts';
import { Pager, SortSelect, usePaged } from '../../../shared/ui/pager.tsx';
import { PeriodPicker } from '../../../shared/ui/period-picker.tsx';
import { urlState } from '../_lib/url-state.ts';
import { DocsTable, KIND_NAMES } from './docs-table.tsx';

const SORTS: { value: DocSort; label: string }[] = [
    { value: 'date-desc', label: 'Más recientes' },
    { value: 'date-asc', label: 'Más antiguos' },
    { value: 'amount-desc', label: 'Monto mayor' },
    { value: 'amount-asc', label: 'Monto menor' },
    { value: 'number', label: 'Número' },
];
const CURRENCY_NAMES: Record<string, string> = { PEN: 'Soles', USD: 'Dólares' };
const PLATES: { value: PlateFilter; label: string }[] = [
    { value: 'with', label: 'Con placa' },
    { value: 'fuel', label: 'Combustible' },
    { value: 'fuel-without', label: 'Combustible sin placa' },
];
const CONCAR: { value: ConcarFilter; label: string }[] = [
    { value: 'in', label: 'En CONCAR' },
    { value: 'missing', label: 'Falta en CONCAR' },
    { value: 'diff', label: 'Por revisar en CONCAR' },
    { value: 'round', label: 'En CONCAR con IGV redondeado' },
];
const FLAGS: { value: DocFlag; label: string }[] = [
    { value: 'observed', label: 'SSCO, no activo o no habido' },
    { value: 'ssco', label: 'En la lista SSCO' },
    { value: 'ssco-final', label: 'SSCO, emitido con la atribución firme' },
    { value: 'odd', label: 'No activo o no habido' },
];

/** '' → null (open bound); a typed amount → its number, commas aside. */
const bound = (v: string) => (v.trim() === '' || isNaN(Number(v.replace(/,/g, ''))) ? null : Number(v.replace(/,/g, '')));

/** What the filters keep: as typed (the amounts too, so «12.» stays while writing). */
type DocListText = Omit<DocListFilter, 'min' | 'max'> & { min: string; max: string; flag: DocFlag; page: string };

/** Not remembered: the documents of the next RUC open without the last one's filters. */
export const docList$ = urlState<DocListText>(
    { ...DOC_LIST_DEFAULT, min: '', max: '', flag: '', page: '1' },
    {
        period: 'emision',
        kind: 'clase',
        origin: 'cv',
        currency: 'mon',
        min: 'desde',
        max: 'hasta',
        plate: 'placa',
        concar: 'concar',
        flag: 'cond',
        sort: 'cpe_orden',
        page: 'cpe_pag',
    },
    {
        kind: ['', ...Object.keys(KIND_NAMES)],
        origin: ['', 'compra', 'venta'],
        plate: ['', ...PLATES.map((p) => p.value)],
        concar: ['', ...CONCAR.map((c) => c.value)],
        flag: ['', ...FLAGS.map((f) => f.value)],
        sort: SORTS.map((s) => s.value),
    },
    false,
);

function AmountBox({ placeholder, value, onChange }: { placeholder: string; value: string; onChange: (v: string) => void }) {
    return (
        <input
            inputMode="decimal"
            aria-label={placeholder}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={`${CONTROL} w-[120px]`}
        />
    );
}

export interface DocList {
    filter: DocListFilter;
    /** The amounts as typed. */
    text: { min: string; max: string };
    /** What SUNAT says of the RUC; only where the list was given the RUC cards (`at`). */
    flag: DocFlag;
    /** The flag waits for the RUC cards and the SSCO list. */
    waiting: boolean;
    /** Any filter narrows the list (the flag too). */
    filtered: boolean;
    set: (patch: Partial<DocListText>) => void;
    /** The documents that pass, in order. */
    list: Doc[];
    clear: () => void;
}

/** `at`: the RUC cards and the SSCO list, for the SUNAT flag (and whether they are here yet). */
export function useDocList(docs: Doc[], at?: PartyLookup & { ready: boolean }): DocList {
    const t = docList$.use();
    const filter = useMemo<DocListFilter>(
        () => ({
            period: t.period,
            kind: t.kind,
            origin: t.origin,
            currency: t.currency,
            min: bound(t.min),
            max: bound(t.max),
            plate: at ? t.plate : '',
            concar: t.concar,
            sort: t.sort,
        }),
        [t, at],
    );
    const flag = at ? t.flag : '';
    const waiting = !!flag && !at?.ready;
    const list = useMemo(() => {
        const all = listDocs(docs, filter);
        return flag && at && !waiting ? all.filter((d) => docHasFlag(flag, d, at)) : all;
    }, [docs, filter, flag, at, waiting]);
    return {
        filter,
        text: { min: t.min, max: t.max },
        flag,
        waiting,
        filtered: isFiltered(filter) || !!flag,
        list,
        set: docList$.set,
        clear: () => docList$.set({ ...DOC_LIST_DEFAULT, min: '', max: '', flag: '', sort: t.sort }),
    };
}

/**
 * The filter bar. The kind, origin and currency choices show only what `docs` has; `withFlags`: what
 * SUNAT says of the RUC. With `lead` (Buscar factura's search box) the bar goes beside it, with the
 * filters used most (date, purchase or sale, CONCAR) and «Más filtros» for the rest, so the page
 * does not grow in height.
 */
export function DocFilters({ docs, state, withFlags = false, lead }: { docs: Doc[]; state: DocList; withFlags?: boolean; lead?: ReactNode }) {
    const { filter, set } = state;
    const months = useMemo(() => issueMonths(docs), [docs]);
    const currencies = useMemo(() => currenciesOf(docs), [docs]);
    const kinds = useMemo(() => (Object.keys(KIND_NAMES) as Doc['kind'][]).filter((k) => docs.some((d) => d.kind === k)), [docs]);
    const origins = useMemo(() => new Set(docs.map((d) => d.origin)), [docs]);
    const period = <PeriodPicker value={filter.period} onChange={(p) => set({ period: p })} months={months} allLabel="Toda fecha de emisión" />;
    const kind = kinds.length > 1 && (
        <Select label="Tipo" value={filter.kind} onChange={(v) => set({ kind: v as DocListFilter['kind'] })}>
            <option value="">Todo tipo</option>
            {kinds.map((k) => (
                <option key={k} value={k}>
                    {KIND_NAMES[k]}
                </option>
            ))}
        </Select>
    );
    const origin = origins.size > 1 && (
        <Select label="Compra o venta" value={filter.origin} onChange={(v) => set({ origin: v as DocListFilter['origin'] })}>
            <option value="">Compras y ventas</option>
            <option value="compra">Compras</option>
            <option value="venta">Ventas</option>
        </Select>
    );
    const currency = currencies.length > 1 && (
        <Select label="Moneda" value={filter.currency} onChange={(c) => set({ currency: c })}>
            <option value="">Toda moneda</option>
            {currencies.map((c) => (
                <option key={c} value={c}>
                    {CURRENCY_NAMES[c] ?? c}
                </option>
            ))}
        </Select>
    );
    const amounts = (
        <span className="flex items-center gap-1.5">
            <AmountBox placeholder="Monto desde" value={state.text.min} onChange={(min) => set({ min })} />
            <AmountBox placeholder="hasta" value={state.text.max} onChange={(max) => set({ max })} />
        </span>
    );
    const concar = docs.some((d) => d.origin === 'compra') && (
        <Select label="CONCAR" value={filter.concar} onChange={(v) => set({ concar: v as ConcarFilter })}>
            <option value="">Esté o no en CONCAR</option>
            {CONCAR.map((c) => (
                <option key={c.value} value={c.value}>
                    {c.label}
                </option>
            ))}
        </Select>
    );
    const plate = withFlags && (
        <Select label="Placa" value={filter.plate} onChange={(v) => set({ plate: v as PlateFilter })}>
            <option value="">Con o sin placa</option>
            {PLATES.map((p) => (
                <option key={p.value} value={p.value}>
                    {p.label}
                </option>
            ))}
        </Select>
    );
    const flag = withFlags && (
        <Select label="Qué dice SUNAT del RUC" value={state.flag} onChange={(v) => set({ flag: v as DocFlag })}>
            <option value="">Toda condición en SUNAT</option>
            {FLAGS.map((f) => (
                <option key={f.value} value={f.value}>
                    {f.label}
                </option>
            ))}
        </Select>
    );
    const sort = <SortSelect value={filter.sort} onChange={(v) => set({ sort: v })} options={SORTS} />;
    const clear = state.filtered && <TextButton onClick={state.clear}>Quitar filtros</TextButton>;
    if (lead === undefined)
        return (
            <FilterRow>
                {period}
                {kind}
                {origin}
                {currency}
                {amounts}
                {concar}
                {plate}
                {flag}
                {sort}
                {clear}
            </FilterRow>
        );
    return <LeadBar state={state} main={[lead, period, origin, concar]} more={[kind, currency, amounts, plate, flag, sort]} clear={clear} />;
}

/** How many of the filters behind «Más filtros» are on: they must not hide what narrows the list. */
const hiddenOn = (s: DocList) =>
    [s.filter.kind, s.filter.currency, s.text.min, s.text.max, s.filter.plate, s.flag, s.filter.sort !== DOC_LIST_DEFAULT.sort].filter(Boolean).length;

function LeadBar({ state, main, more, clear }: { state: DocList; main: ReactNode[]; more: ReactNode[]; clear: ReactNode }) {
    const on = hiddenOn(state);
    const [open, setOpen] = useState(on > 0);
    return (
        <>
            <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
                {main.map((n, i) => (
                    <Fragment key={i}>{n}</Fragment>
                ))}
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
                    className={`${CONTROL} inline-flex items-center gap-1.5 font-semibold ${open || on ? 'border-primary text-primary-strong' : 'text-ink-2'}`}
                >
                    <SlidersHorizontal aria-hidden className="size-4" />
                    Más filtros{on ? ` · ${on}` : ''}
                </button>
                {clear}
            </div>
            {open && (
                <FilterRow>
                    {more.map((n, i) => (
                        <Fragment key={i}>{n}</Fragment>
                    ))}
                </FilterRow>
            )}
        </>
    );
}

/** «40 de 128 comprobantes» when filtered; the sums per currency of what passes. */
export function listTitle(state: DocList, all: number, noun: string) {
    const n = state.list.length;
    return {
        title: state.filtered ? `${thousands(n)} de ${thousands(all)} ${noun}` : `${thousands(all)} ${noun}`,
        sums: n
            ? sumsByCurrency(state.list)
                  .map((s) => money(s.amount, s.currency))
                  .join(' · ')
            : undefined,
    };
}

export function DocsList({ docs }: { docs: Doc[] }) {
    const state = useDocList(docs);
    const paged = usePaged(state.list, null, undefined, docList$.usePage());
    const { title, sums } = listTitle(state, docs.length, 'comprobantes con nosotros');
    return (
        <Card title={title} note={sums}>
            <DocFilters docs={docs} state={state} />
            {paged.total ? <DocsTable docs={paged.rows} withProvider={false} /> : <Empty>Ningún comprobante con esos filtros.</Empty>}
            <Pager paged={paged} />
        </Card>
    );
}
