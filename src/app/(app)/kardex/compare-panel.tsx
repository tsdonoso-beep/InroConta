'use client';

// «¿Qué cambió en el kardex desde mi última descarga?», two ways (reunión con Contabilidad,
// 03/11/2026):
//   Desde una fecha  the moment of the last download (or the 1st of the month…): the changes the
//                    robot noted since then (it reads the kardex twice a day), net per movement.
//   Con mi Excel     the kardex file Contabilidad downloaded (KARDEX_INROPRIN_….xlsx), read in this
//                    browser (it is ~5 MB: Vercel takes 4.5 at most) by its headers, against the
//                    robot's kardex now. Its moment is its newest «FECHA REGISTRO».
// Both give the same analysis (analysis.tsx). The mode and the date go in the URL (?comparar=&desde=).
import { useEffect, useMemo, useState } from 'react';
import {
    compareKardex,
    decodeKardexRows,
    diffsFromChanges,
    kardexFromSheet,
    pickKardexSheet,
    previousMonth,
    withClosing,
    type ExcelComparison,
    type KardexRead,
    type KardexRow,
} from '../../../modules/kardex/application/views.ts';
import { Notice, T } from '../../../shared/ui/bits.tsx';
import { Card, Segmented } from '../../../shared/ui/card.tsx';
import { dayTime, thousands } from '../../../shared/ui/format.ts';
import { Hueco } from '../../../shared/ui/hueco.tsx';
import { kardexRowsStore } from '../_lib/stores.ts';
import { urlState } from '../_lib/url-state.ts';
import { KardexAnalysis, monthName } from './analysis.tsx';
import { remember, useRemembered } from './memory.ts';

type Mode = 'fecha' | 'excel';
const MODES: { value: Mode; label: string }[] = [
    { value: 'fecha', label: 'Desde una fecha' },
    { value: 'excel', label: 'Con mi Excel' },
];

/** Lima is UTC−5 all year. */
const LIMA = 5 * 3600_000;
/** An instant as Lima's «yyyy-mm-ddTHH:MM» (what an <input type="datetime-local"> takes). */
const limaLocal = (d: Date) => new Date(d.getTime() - LIMA).toISOString().slice(0, 16);
/** Lima's «yyyy-mm-ddTHH:MM» as an ISO instant. */
const fromLima = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(`${v}:00-05:00`).toISOString() : '');
const todayLima = () => limaLocal(new Date()).slice(0, 10);

function presets(firstReadAt: string, lastDownload: string) {
    const now = new Date();
    const today = limaLocal(now);
    const first = `${today.slice(0, 8)}01T00:00`;
    const m = Number(today.slice(5, 7)),
        y = Number(today.slice(0, 4));
    const prev = m === 1 ? `${y - 1}-12-01T00:00` : `${y}-${String(m - 1).padStart(2, '0')}-01T00:00`;
    const out = [
        ...(lastDownload
            ? [
                  {
                      label: `Desde mi último Excel subido (${lastDownload.slice(8, 10)}/${lastDownload.slice(5, 7)} ${lastDownload.slice(11, 16)})`,
                      value: lastDownload,
                  },
              ]
            : []),
        { label: 'Hace 7 días', value: limaLocal(new Date(now.getTime() - 7 * 86400_000)) },
        { label: 'Desde el 1 de este mes', value: first },
        { label: 'Desde el 1 del mes pasado', value: prev },
    ];
    if (firstReadAt) out.push({ label: 'Desde que el robot lee el kardex', value: limaLocal(new Date(firstReadAt)) });
    return out;
}

const view$ = urlState({ mode: 'fecha' as Mode, since: '' }, { mode: 'comparar', since: 'desde' }, { mode: MODES.map((m) => m.value) });

const CHIP =
    'rounded-lg border border-line bg-surface-2 px-2.5 py-[5px] text-[12.5px] text-ink-2 hover:border-primary hover:text-primary-strong disabled:opacity-50';

/** The robot's kardex now, decoded once per tab (~22 000 rows). */
function useBaseRows() {
    const { data, error } = kardexRowsStore.use();
    return { base: useMemo(() => (data ? decodeKardexRows(data) : null), [data]), error };
}

/**
 * Where «desde una fecha» starts when nothing was chosen: the last Excel this person uploaded, else a
 * week ago, but never before the robot's history (that would open the screen with a warning).
 */
function defaultSince(firstReadAt: string, lastDownload: string): string {
    if (lastDownload) return lastDownload;
    const week = limaLocal(new Date(Date.now() - 7 * 86400_000));
    const first = firstReadAt ? limaLocal(new Date(firstReadAt)) : '';
    return first > week ? first : week;
}

function SinceDate({ data, closedThrough }: { data: KardexRead; closedThrough: string }) {
    const { since } = view$.use();
    const lastDownload = useRemembered('lastDownload');
    const options = useMemo(() => presets(data.firstReadAt, lastDownload), [data.firstReadAt, lastDownload]);
    const value = since || defaultSince(data.firstReadAt, lastDownload);
    const iso = fromLima(value);
    const { base } = useBaseRows();
    const byId = useMemo(() => (base ? new Map(base.rows.map((r) => [r.id, r])) : undefined), [base]);
    const diffs = useMemo(() => (iso ? withClosing(diffsFromChanges(data.changes, iso, byId), closedThrough) : []), [data.changes, iso, byId, closedThrough]);
    const beforeHistory = !!data.firstReadAt && !!iso && iso < data.firstReadAt;
    return (
        <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-[13px] text-ink-2">
                    Mi última descarga fue el
                    <input
                        type="datetime-local"
                        value={value}
                        max={limaLocal(new Date())}
                        onChange={(e) => view$.set({ since: e.target.value })}
                        className="rounded-[9px] border border-control bg-surface px-2.5 py-1.5 text-[13px]"
                    />
                </label>
                {options.map((o) => (
                    <button key={o.label} type="button" className={CHIP} onClick={() => view$.set({ since: o.value })}>
                        {o.label}
                    </button>
                ))}
            </div>
            {beforeHistory && (
                <Notice tone="warning">
                    El robot guarda los cambios del kardex desde el {dayTime(data.firstReadAt)}: lo que pasó antes no está. Para comparar contra una descarga
                    más antigua, usa «Con mi Excel» y sube ese archivo.
                </Notice>
            )}
            <KardexAnalysis key={`${value}|${closedThrough}`} diffs={diffs} label={`desde el ${value.replace('T', ' ')}`} withSeen />
        </>
    );
}

interface Uploaded {
    name: string;
    rows: KardexRow[];
    downloadedAt: string;
    skipped: number;
    comparison: ExcelComparison | null;
}

/** What was uploaded survives moving to another section and back (not a reload). */
let lastUpload: Uploaded | null = null;

async function readKardexFile(file: File) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const sheets = await readXlsxFile(file);
    const sheet = pickKardexSheet(sheets as never);
    if (!sheet) return { error: 'El archivo no tiene una pestaña de kardex (con las columnas VALE DE ALMACEN y CODIGO SIDIGE).' };
    const k = kardexFromSheet(sheet.data as never);
    if (k.missing.length) return { error: `A la pestaña «${sheet.sheet}» le faltan columnas: ${k.missing.join(', ')}.` };
    return { kardex: k };
}

function WithExcel({ data, closedThrough }: { data: KardexRead; closedThrough: string }) {
    const { base, error: baseError } = useBaseRows();
    const [up, setUp] = useState<Uploaded | null>(lastUpload);
    const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' });
    const [over, setOver] = useState(false);
    const comparison = useMemo(() => (up && base ? (up.comparison ?? compareKardex(up.rows, base.rows, todayLima())) : null), [up, base]);
    useEffect(() => {
        if (up && comparison && !up.comparison) lastUpload = { ...up, comparison };
    }, [up, comparison]);

    async function take(file: File | undefined) {
        if (!file) return;
        if (!/\.xls[xm]$/i.test(file.name)) return setState({ busy: false, error: 'Tiene que ser un Excel (.xlsx).' });
        setState({ busy: true, error: '' });
        try {
            const r = await readKardexFile(file);
            if ('error' in r) return setState({ busy: false, error: r.error ?? '' });
            const next = { name: file.name, rows: r.kardex.rows, downloadedAt: r.kardex.downloadedAt, skipped: r.kardex.skipped, comparison: null };
            lastUpload = next;
            setUp(next);
            // «Desde una fecha» starts from here next time: this file is their last download.
            if (next.downloadedAt) remember('lastDownload', next.downloadedAt.slice(0, 16));
            setState({ busy: false, error: '' });
        } catch (e) {
            setState({ busy: false, error: `No se pudo leer el archivo: ${e instanceof Error ? e.message : String(e)}` });
        }
    }

    const tooMany = !!comparison && comparison.diffs.length > Math.max(200, up!.rows.length * 0.3);
    return (
        <>
            <label
                onDragOver={(e) => {
                    e.preventDefault();
                    setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setOver(false);
                    void take(e.dataTransfer.files?.[0]);
                }}
                className={`mb-3 flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center text-[13px] ${over ? 'border-primary bg-primary-soft' : 'border-control bg-surface-2'}`}
            >
                <input type="file" accept=".xlsx,.xlsm" className="sr-only" onChange={(e) => void take(e.target.files?.[0])} />
                <b>
                    {state.busy
                        ? 'Leyendo el archivo…'
                        : up
                          ? 'Suelta otro Excel para comparar de nuevo'
                          : 'Arrastra aquí el Excel del kardex, o haz clic para elegirlo'}
                </b>
                <span className="text-ink-3">
                    El que descargas de Almacén (KARDEX_INROPRIN_….xlsx). Se lee en tu computadora: no se sube a ningún lado. Las columnas se buscan por su
                    nombre, aunque cambien de lugar.
                </span>
            </label>
            {state.error && <Notice>{state.error}</Notice>}
            {baseError && <Notice>No se pudo leer el kardex de la base para comparar: {baseError}</Notice>}
            {up && (
                <div className="mb-3 overflow-x-auto">
                    <table className={T.table}>
                        <tbody>
                            <tr className={T.row}>
                                <td className={`${T.td} text-ink-3`}>Tu archivo</td>
                                <td className={T.td}>
                                    <b>{up.name}</b> · {thousands(up.rows.length)} filas
                                    {up.downloadedAt && <> · descargado hacia el {dayTime(`${up.downloadedAt}-05:00`)} (su último registro)</>}
                                </td>
                            </tr>
                            <tr className={T.row}>
                                <td className={`${T.td} text-ink-3`}>Contra</td>
                                <td className={T.td}>
                                    el kardex que leyó el robot el {data.lastReadAt ? dayTime(data.lastReadAt) : '—'}
                                    {base && <> · {thousands(base.rows.length)} filas</>}
                                </td>
                            </tr>
                            {comparison && (
                                <tr className={T.row}>
                                    <td className={`${T.td} text-ink-3`}>Iguales</td>
                                    <td className={T.td}>
                                        {thousands(comparison.same)} filas no cambiaron
                                        {!!comparison.notInBase.length && (
                                            <>
                                                {' '}
                                                · no se compararon {thousands(comparison.skippedRows)} filas de meses que el robot no tiene (
                                                {comparison.notInBase.join(', ')})
                                            </>
                                        )}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
            {tooMany && (
                <Notice tone="warning">
                    Salieron demasiadas diferencias ({thousands(comparison!.diffs.length)} de {thousands(up!.rows.length)} filas). Puede que el archivo sea de
                    otra empresa, de otra pestaña, o que una columna se lea distinto: revisa unas filas del detalle antes de usar los números.
                </Notice>
            )}
            {up && !base && !baseError && <Hueco className="h-40 w-full" />}
            {comparison && up && (
                <p className="mb-3 text-[12.5px] text-ink-2">
                    <b>Nuevo</b>: está hoy en el kardex y no en tu Excel · <b>Borrado</b>: estaba en tu Excel y ya no está · <b>Cambió</b>: está en los dos pero
                    con otro dato (cantidad, fecha, operación…).
                </p>
            )}
            {comparison && up && (
                <KardexAnalysis
                    key={`${up.name}|${up.rows.length}|${closedThrough}`}
                    diffs={withClosing(comparison.diffs, closedThrough)}
                    label={`tu Excel${up.downloadedAt ? ` del ${up.downloadedAt.slice(0, 16).replace('T', ' ')}` : ''}`}
                    withSeen={false}
                />
            )}
        </>
    );
}

/** The month list for «mi último cierre»: the past months the kardex has, newest first. */
function closingMonths(data: KardexRead | null): string[] {
    const current = todayLima().slice(0, 7);
    return (data?.months ?? [])
        .map((m) => m.month)
        .filter((m) => m < current)
        .sort()
        .reverse()
        .slice(0, 24);
}

/** The last month the user closed: what they chose in this browser, else the month before today's. */
export function useClosedThrough(): string {
    return useRemembered('closedThrough') || previousMonth(todayLima());
}

export function ComparePanel({ data }: { data: KardexRead | null }) {
    const { mode } = view$.use();
    const closedThrough = useClosedThrough();
    const months = closingMonths(data);
    if (!months.includes(closedThrough)) months.unshift(closedThrough);
    return (
        <Card
            className="mb-3.5"
            title="¿Qué cambió desde mi última descarga?"
            note="Compara el kardex de hoy contra una fecha o contra el Excel que descargaste"
        >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <Segmented options={MODES} value={mode} onChange={(m) => view$.set({ mode: m })} />
                <label className="flex items-center gap-2 text-[13px] text-ink-2" title="Lo que cambie en este mes o antes cuenta como «mes cerrado»">
                    Mi último cierre es
                    <select
                        value={closedThrough}
                        onChange={(e) => remember('closedThrough', e.target.value)}
                        className="rounded-[9px] border border-control bg-surface px-2.5 py-1.5 text-[13px]"
                    >
                        {[...new Set(months)].map((m) => (
                            <option key={m} value={m}>
                                {monthName(m)}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            {!data ? (
                <Hueco className="h-40 w-full" />
            ) : mode === 'excel' ? (
                <WithExcel data={data} closedThrough={closedThrough} />
            ) : (
                <SinceDate data={data} closedThrough={closedThrough} />
            )}
        </Card>
    );
}
