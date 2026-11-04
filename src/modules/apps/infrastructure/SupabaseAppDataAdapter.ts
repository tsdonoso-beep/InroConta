// The pages of /api/apps/<codigo>/datos/<conjunto> from the v2 tables, in the shape Carga CONCAR
// kept from the old base (padron_ruc, ruc_ssco, comprobantes_sunat), plus the OC of each invoice,
// where CONCAR already has it, and every line of CONCAR's purchase register (concar).
import 'server-only';
import { err, ok, type Result } from 'neverthrow';
import type { SourceError } from '../../../shared/errors.ts';
import { serviceClient } from '../../../shared/supabase/service.ts';
import type { AppDataPort } from '../application/ports/AppDataPort.ts';
import { APP_DATA_PAGE, type AppDataSet, type ConcarRow, type PadronRow, type SireRow, type SscoRow } from '../domain/entities/AppData.ts';

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null || v === '' ? null : String(v));
const n = (v: unknown) => (v == null || v === '' ? null : Number(v));

const padron = (r: Row): PadronRow => ({
    ruc: String(r.ruc),
    razon_social: s(r.razon_social),
    estado: s(r.estado),
    condicion: s(r.condicion),
    tipo_contribuyente: s(r.tipo_contribuyente),
    fecha_baja: s(r.fecha_baja),
    comprobantes_impresion: r.comprobantes_impresion ?? null,
    emision_electronica: r.emision_electronica ?? null,
    ficha_consultada_en: s(r.ficha_en),
    buen_contribuyente: (r.buen_contribuyente as boolean | null) ?? null,
    agente_retencion: (r.agente_retencion as boolean | null) ?? null,
});

const ssco = (r: Row): SscoRow => ({
    ruc: String(r.ruc),
    razon_social: String(r.razon_social ?? ''),
    resolucion: String(r.resolucion ?? ''),
    firme_desde: s(r.firme_desde),
    publicado_el: s(r.publicado_el),
});

export const concarRow = (r: Row): ConcarRow => ({
    periodo: Number(r.periodo),
    asiento: String(r.asiento),
    llave: String(r.llave),
    moneda: s(r.moneda),
    total: n(r.total),
    diferencia: n(r.diferencia),
});

export function sireRow(r: Row): SireRow {
    // A document is one row per month in the register: the latest reading counts.
    const lines = ((r.registro_compras as Row[] | null) ?? []).sort((a, b) => String(b.ultima_vez).localeCompare(String(a.ultima_vez)));
    const l = lines[0] ?? {};
    const ocs = ((r.comprobante_oc as Row[] | null) ?? []).map((x) => x.orden_compra as Row | null).filter((o): o is Row => !!o);
    const cc = (o: Row) => {
        const c = o.centro_costo as Row | null;
        return c ? [c.codigo, c.nombre].filter(Boolean).join(' ') : '';
    };
    return {
        periodo: n(l.periodo) ?? n(r.periodo),
        proveedor_ruc: String(r.emisor_ruc),
        proveedor_nombre: s((r.emisor as Row | null)?.razon_social),
        tipo_comprobante: String(r.tipo),
        serie: String(r.serie),
        numero: String(r.numero),
        fecha_emision: s(r.fecha_emision),
        moneda: s(r.moneda),
        total: n(l.total) ?? n(r.total),
        base_dg: n(l.base_dg),
        igv_dg: n(l.igv_dg),
        base_dgng: n(l.base_dgng),
        igv_dgng: n(l.igv_dgng),
        base_dng: n(l.base_dng),
        igv_dng: n(l.igv_dng),
        estado: s(l.estado),
        oc: [...new Set(ocs.map((o) => String(o.codigo)).filter(Boolean))],
        centro_costo: [...new Set(ocs.map(cc).filter(Boolean))],
        concar: ((r.concar_registro as Row[] | null) ?? [])
            .map((c) => ({ periodo: Number(c.periodo), asiento: String(c.asiento), total: n(c.total), diferencia: n(c.diferencia) }))
            .sort((a, b) => a.periodo - b.periodo || a.asiento.localeCompare(b.asiento)),
    };
}

const SIRE =
    'id,emisor_ruc,tipo,serie,numero,fecha_emision,periodo,moneda,total,emisor:emisor_ruc(razon_social),' +
    'registro_compras!inner(periodo,estado,total,base_dg,igv_dg,base_dgng,igv_dgng,base_dng,igv_dng,ultima_vez),' +
    'comprobante_oc(orden_compra(codigo,centro_costo:centro_costo_id(codigo,nombre))),' +
    'concar_registro(periodo,asiento,total,diferencia)';

export class SupabaseAppDataAdapter implements AppDataPort {
    async page(set: AppDataSet, companyRuc: string, page: number): Promise<Result<unknown[], SourceError>> {
        const from = page * APP_DATA_PAGE,
            to = from + APP_DATA_PAGE - 1;
        const c = serviceClient();
        try {
            const q =
                set === 'padron'
                    ? c
                          .from('contribuyente')
                          .select(
                              'ruc,razon_social,estado,condicion,tipo_contribuyente,fecha_baja,comprobantes_impresion,emision_electronica,ficha_en,buen_contribuyente,agente_retencion',
                          )
                          .eq('tipo_documento', '6')
                          .order('ruc')
                    : set === 'ssco'
                      ? c.from('lista_ssco').select('ruc,razon_social,resolucion,firme_desde,publicado_el').order('ruc')
                      : set === 'concar'
                        ? c.from('concar_registro').select('periodo,asiento,llave,moneda,total,diferencia').eq('empresa_ruc', companyRuc).order('id')
                        : c.from('comprobante').select(SIRE).eq('empresa_ruc', companyRuc).eq('origen', 'RECIBIDO').order('id');
            const { data, error } = await q.range(from, to);
            if (error) {
                console.error(`[db] app data ${set} failed`, { code: error.code, message: error.message, details: error.details });
                return err({ kind: 'source-failed', message: `${set}: ${error.message}` });
            }
            const rows = (data ?? []) as unknown as Row[];
            const map: (r: Row) => unknown = { padron, ssco, sire: sireRow, concar: concarRow }[set];
            return ok(rows.map((r) => map(r)));
        } catch (e) {
            console.error(`[db] app data ${set} threw`, e);
            return err({ kind: 'source-failed', message: `${set}: ${e instanceof Error ? e.message : String(e)}` });
        }
    }
}
