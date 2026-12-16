// The rows the DETALLE lines are built from, read from the v2 tables: ten reads at once, each
// paged (allPages). Any client with the secret key will do: the web app's server
// (serviceClient) and, later, the robot that publishes the tab. detail-v2.ts builds the lines.
import type { SupabaseClient } from '@supabase/supabase-js';
import { allPages } from '../../supabase/paging.ts';

export type Row = Record<string, unknown>;

export interface DetailSource {
    docs: Row[];
    items: Row[];
    sire: Row[];
    links: Row[];
    orders: Row[];
    folders: Row[];
    proofs: Row[];
    withholdings: Row[];
    /** The CONCAR purchase-register lines linked to a comprobante (concar_registro, migration v2 017). */
    concar?: Row[];
    /** COMEX's DUA of each import OC (IMPO - DUAS): how a DUA of the SIRE finds its OC. */
    duas?: Row[];
}

const DOC =
    'id,origen,xml_estado,emisor_ruc,tipo,serie,numero,fecha_emision,periodo,moneda,subtotal,igv,total,anticipo_aplicado,tipo_cambio,forma_pago,' +
    'guia_remision,orden_compra_xml,detraccion_codigo,detraccion_porcentaje,detraccion_monto,detraccion_cuenta,documento_relacionado,' +
    'documento_relacionado_tipo,placa,xml_drive_id,pdf_drive_id,emisor:emisor_ruc(razon_social),receptor_ruc,receptor:receptor_ruc(razon_social)';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = any;

function reader(sb: SupabaseClient) {
    return (table: string, select: string, build: (q: Query) => Query = (q) => q) =>
        allPages<Row>(async (from, size) => {
            const { data, error } = await build(sb.from(table).select(select)).range(from, from + size - 1);
            if (error) throw Object.assign(new Error(`${table}: ${error.message}`), { code: error.code });
            return (data ?? []) as Row[];
        });
}

/** The part of the book each read fills. */
export type DetailPart = keyof DetailSource;
type Read = ReturnType<typeof reader>;

// Each read, by the part it fills. A table added to a read is added to PART_TABLES too: if not, the
// app server does not see that part change until another of its tables does (or 2 h go by).
const READS: Record<DetailPart, (read: Read, companies: readonly string[]) => Promise<Row[]>> = {
    docs: (read, companies) => read('comprobante', DOC, (q) => q.in('empresa_ruc', companies).order('id')),
    items: (read) =>
        read('comprobante_item', 'comprobante_id,linea,descripcion,cantidad,unidad,precio_unitario,importe', (q) => q.order('comprobante_id').order('linea')),
    sire: (read, companies) =>
        read('registro_compras', 'id,comprobante_id,total,tipo_cambio,base_dg,igv_dg,base_dgng,igv_dgng,base_dng,igv_dng,ultima_vez', (q) =>
            q.in('empresa_ruc', companies).order('id'),
        ),
    links: (read) =>
        read('comprobante_oc', 'comprobante_id,orden_compra_id,archivo:archivo_id(drive_id,nombre,carpeta_id)', (q) =>
            q.order('comprobante_id').order('orden_compra_id'),
        ),
    orders: (read, companies) =>
        read(
            'orden_compra',
            'id,codigo,procedencia,situacion_pago,comprador,comprador_segun,area,legajo_en,legajo_revision,legajo_le_falta,centro_costo_segun,dam,' +
                'centro_costo:centro_costo_id(codigo,nombre,es_area,concar_codigo)',
            (q) => q.in('empresa_ruc', companies).order('id'),
        ),
    folders: (read, companies) =>
        read('carpeta_oc', 'drive_id,orden_compra_id,proyecto_carpeta,documentos,le_falta,estado,visto_carpeta_en', (q) =>
            q.in('empresa_ruc', companies).not('visto_carpeta_en', 'is', null).order('drive_id'),
        ),
    proofs: (read, companies) =>
        read('detraccion_constancia', 'numero_constancia,comprobante_id,fecha_pago,monto,pdf_drive_id,html_drive_id', (q) =>
            q.in('empresa_ruc', companies).not('comprobante_id', 'is', null).order('numero_constancia'),
        ),
    withholdings: (read) =>
        read(
            'retencion_documento',
            'retencion_id,tipo,serie,numero,numero_pago,comprobante_id,fecha_pago,monto_retenido,retencion:retencion_id(serie,numero,estado,sentido,pdf_drive_id,xml_drive_id)',
            (q) => q.not('comprobante_id', 'is', null).order('retencion_id').order('tipo').order('serie').order('numero').order('numero_pago'),
        ),
    concar: (read, companies) =>
        read('concar_registro', 'id,comprobante_id,periodo,asiento,total,total_asiento,diferencia,diferencia_igv', (q) =>
            q.in('empresa_ruc', companies).not('comprobante_id', 'is', null).order('id'),
        ),
    duas: (read, companies) =>
        read('orden_compra_dua', 'orden_compra_id,dua,orden:orden_compra_id!inner(empresa_ruc)', (q) =>
            q.in('orden.empresa_ruc', companies).order('orden_compra_id').order('dua'),
        ),
};

export const DETAIL_PARTS = Object.keys(READS) as DetailPart[];

/** The tables each read comes from (joins included): the app server rereads a part only when one of them was written. */
export const PART_TABLES: Record<DetailPart, readonly string[]> = {
    docs: ['comprobante', 'contribuyente'],
    items: ['comprobante_item'],
    sire: ['registro_compras'],
    links: ['comprobante_oc', 'archivo'],
    orders: ['orden_compra', 'centro_costo'],
    folders: ['carpeta_oc'],
    proofs: ['detraccion_constancia'],
    withholdings: ['retencion_documento', 'retencion_comprobante'],
    concar: ['concar_registro'],
    duas: ['orden_compra_dua', 'orden_compra'],
};

/** The parts every month shares (a DUA finds its OC among all of them): read whole, once per version. */
export const SHARED_PARTS = ['orders', 'folders', 'duas'] as const satisfies readonly DetailPart[];
export type SharedPart = (typeof SHARED_PARTS)[number];
export type SharedSource = Pick<DetailSource, SharedPart>;
export const SHARED_TABLES = [...new Set(SHARED_PARTS.flatMap((p) => PART_TABLES[p]))];

/** A month of the book (comprobante.periodo, AAAAMM; 0 = without an issue date). */
type MonthFilter = (q: Query, column: string) => Query;
const inMonth =
    (month: number): MonthFilter =>
    (q, column) =>
        month === 0 ? q.is(column, null) : q.eq(column, month);

// The parts of one month: the same columns as READS (and as version_de_meses, migration v2 020),
// filtered by the month of their comprobante through an inner join.
const MONTH_READS: Record<Exclude<DetailPart, SharedPart>, (read: Read, companyRuc: string, month: MonthFilter) => Promise<Row[]>> = {
    docs: (read, companyRuc, month) => read('comprobante', DOC, (q) => month(q.eq('empresa_ruc', companyRuc), 'periodo').order('id')),
    items: (read, companyRuc, month) =>
        read('comprobante_item', 'comprobante_id,linea,descripcion,cantidad,unidad,precio_unitario,importe,m:comprobante!inner(periodo,empresa_ruc)', (q) =>
            month(q.eq('m.empresa_ruc', companyRuc), 'm.periodo').order('comprobante_id').order('linea'),
        ),
    sire: (read, companyRuc, month) =>
        read(
            'registro_compras',
            'id,comprobante_id,total,tipo_cambio,base_dg,igv_dg,base_dgng,igv_dgng,base_dng,igv_dng,ultima_vez,m:comprobante!inner(periodo,empresa_ruc)',
            (q) => month(q.eq('empresa_ruc', companyRuc), 'm.periodo').order('id'),
        ),
    links: (read, companyRuc, month) =>
        read('comprobante_oc', 'comprobante_id,orden_compra_id,archivo:archivo_id(drive_id,nombre,carpeta_id),m:comprobante!inner(periodo,empresa_ruc)', (q) =>
            month(q.eq('m.empresa_ruc', companyRuc), 'm.periodo').order('comprobante_id').order('orden_compra_id'),
        ),
    proofs: (read, companyRuc, month) =>
        read(
            'detraccion_constancia',
            'numero_constancia,comprobante_id,fecha_pago,monto,pdf_drive_id,html_drive_id,m:comprobante!inner(periodo,empresa_ruc)',
            (q) => month(q.eq('empresa_ruc', companyRuc), 'm.periodo').order('numero_constancia'),
        ),
    withholdings: (read, companyRuc, month) =>
        read(
            'retencion_documento',
            'retencion_id,tipo,serie,numero,numero_pago,comprobante_id,fecha_pago,monto_retenido,' +
                'retencion:retencion_id(serie,numero,estado,sentido,pdf_drive_id,xml_drive_id),m:comprobante!inner(periodo,empresa_ruc)',
            (q) =>
                month(q.eq('m.empresa_ruc', companyRuc), 'm.periodo').order('retencion_id').order('tipo').order('serie').order('numero').order('numero_pago'),
        ),
    concar: (read, companyRuc, month) =>
        read(
            'concar_registro',
            'id,comprobante_id,periodo,asiento,total,total_asiento,diferencia,diferencia_igv,m:comprobante!inner(periodo,empresa_ruc)',
            (q) => month(q.eq('empresa_ruc', companyRuc), 'm.periodo').order('id'),
        ),
};

/** The parts every month shares, whole. */
export async function readSharedSource(sb: SupabaseClient, companyRuc: string): Promise<SharedSource> {
    const read = reader(sb);
    const [orders, folders, duas] = await Promise.all(SHARED_PARTS.map((p) => READS[p](read, [companyRuc])));
    return { orders, folders, duas };
}

/** The rows of one month of the book, with the shared parts already read. */
export async function readMonthSource(sb: SupabaseClient, companyRuc: string, month: number, shared: SharedSource): Promise<DetailSource> {
    const read = reader(sb);
    const filter = inMonth(month);
    const parts = Object.keys(MONTH_READS) as (keyof typeof MONTH_READS)[];
    const rows = await Promise.all(parts.map((p) => MONTH_READS[p](read, companyRuc, filter)));
    return { ...shared, ...(Object.fromEntries(parts.map((p, i) => [p, rows[i]])) as Omit<DetailSource, SharedPart>) };
}

/**
 * The rows of the book, of one company or several. With `only`, just those parts are read and the rest come from `previous`
 * (the app server rereads only the parts whose tables were written); without it, all ten at once.
 */
export async function readDetailSource(
    sb: SupabaseClient,
    company: string | readonly string[],
    only: readonly DetailPart[] = DETAIL_PARTS,
    previous?: DetailSource,
): Promise<DetailSource> {
    const read = reader(sb);
    const companies = typeof company === 'string' ? [company] : company;
    const fresh = await Promise.all(only.map(async (part) => [part, await READS[part](read, companies)] as const));
    const source = { ...previous } as DetailSource;
    for (const [part, rows] of fresh) source[part] = rows;
    return source;
}
