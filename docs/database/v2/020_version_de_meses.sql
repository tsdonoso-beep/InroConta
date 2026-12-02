-- ════════════════════════════════════════════════════════════════
-- 020 · LA HUELLA DE CADA MES DEL LIBRO: PEDIR SOLO EL MES QUE CAMBIÓ
--
-- La 019 dice si una TABLA cambió. No basta: el robot de CONCAR escribe
-- `concar_registro` cada 5 minutos mientras Contabilidad registra, y con eso
-- la app volvía a leer partes enteras del libro. El 02/12/2026 se volvió a
-- pasar el egress del plan gratis.
--
-- Ahora el libro se pide POR MES (docs/ESTRATEGIA-DE-CARGA.md) y
-- `version_de_meses` devuelve, por cada mes de la empresa, una huella (md5) de
-- todo lo que se ve de sus comprobantes: el comprobante y los nombres de emisor
-- y receptor, sus ítems, su fila del SIRE, sus OC (con su centro de costo y sus
-- carpetas), sus constancias de detracción, sus retenciones y sus líneas de
-- CONCAR. Son las mismas columnas que lee src/shared/lib/export/detail-v2-read.ts:
-- una columna nueva allí va también aquí.
--
-- Los comprobantes sin fecha de emisión van al «mes» 0.
--
-- Un mes con DUA (tipo 50) suma la huella de todos los DAM de las OC, porque una
-- DUA encuentra su OC buscando su número en ellos.
--
-- Si la huella de un mes no cambia, ni el servidor ni el navegador lo vuelven a
-- pedir: un robot que reescribe lo mismo no cuesta nada. Recorre las filas
-- dentro de la base (CPU, no egress) y devuelve ~2 KB. La app la llama solo
-- cuando la 019 dice que alguna de esas tablas se escribió.
--
-- Solo lee. Se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════

create or replace function version_de_meses(p_empresa_ruc text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with c as (
    select c.id, coalesce(c.periodo, 0) as periodo, c.tipo,
           md5(row(c.id, c.origen, c.emisor_ruc, c.tipo, c.serie, c.numero, c.fecha_emision, c.periodo, c.moneda, c.subtotal,
                   c.igv, c.total, c.anticipo_aplicado, c.tipo_cambio, c.forma_pago, c.guia_remision, c.orden_compra_xml,
                   c.detraccion_codigo, c.detraccion_porcentaje, c.detraccion_monto, c.detraccion_cuenta,
                   c.documento_relacionado, c.documento_relacionado_tipo, c.placa, c.xml_drive_id, c.pdf_drive_id,
                   e.razon_social, c.receptor_ruc, r.razon_social)::text) as h
    from comprobante c
    left join contribuyente e on e.ruc = c.emisor_ruc
    left join contribuyente r on r.ruc = c.receptor_ruc
    where c.empresa_ruc = p_empresa_ruc
  ),
  items as (
    select i.comprobante_id as id,
           md5(string_agg(row(i.linea, i.descripcion, i.cantidad, i.unidad, i.precio_unitario, i.importe)::text, '|' order by i.linea)) as h
    from comprobante_item i join c on c.id = i.comprobante_id
    group by i.comprobante_id
  ),
  sire as (
    select s.comprobante_id as id,
           md5(string_agg(row(s.id, s.total, s.tipo_cambio, s.base_dg, s.igv_dg, s.base_dgng, s.igv_dgng, s.base_dng, s.igv_dng,
                              s.ultima_vez)::text, '|' order by s.id)) as h
    from registro_compras s join c on c.id = s.comprobante_id
    where s.empresa_ruc = p_empresa_ruc
    group by s.comprobante_id
  ),
  ocs as (
    select l.comprobante_id as id,
           md5(string_agg(row(l.orden_compra_id, a.drive_id, a.nombre, a.carpeta_id,
                              o.codigo, o.procedencia, o.situacion_pago, o.comprador, o.comprador_segun, o.area, o.legajo_en,
                              o.legajo_revision, o.legajo_le_falta, o.centro_costo_segun, o.dam,
                              cc.codigo, cc.nombre, cc.es_area, cc.concar_codigo,
                              (select string_agg(row(f.drive_id, f.proyecto_carpeta, f.documentos, f.le_falta, f.estado, f.visto_carpeta_en)::text,
                                                 '|' order by f.drive_id)
                               from carpeta_oc f
                               where f.orden_compra_id = o.id and f.visto_carpeta_en is not null))::text,
                          '|' order by l.orden_compra_id, a.drive_id)) as h
    from comprobante_oc l
    join c on c.id = l.comprobante_id
    left join archivo a on a.drive_id = l.archivo_id
    left join orden_compra o on o.id = l.orden_compra_id
    left join centro_costo cc on cc.id = o.centro_costo_id
    group by l.comprobante_id
  ),
  proofs as (
    select d.comprobante_id as id,
           md5(string_agg(row(d.numero_constancia, d.fecha_pago, d.monto, d.pdf_drive_id, d.html_drive_id)::text,
                          '|' order by d.numero_constancia)) as h
    from detraccion_constancia d join c on c.id = d.comprobante_id
    where d.empresa_ruc = p_empresa_ruc
    group by d.comprobante_id
  ),
  withholdings as (
    select w.comprobante_id as id,
           md5(string_agg(row(w.retencion_id, w.tipo, w.serie, w.numero, w.numero_pago, w.fecha_pago, w.monto_retenido,
                              rc.serie, rc.numero, rc.estado, rc.sentido, rc.pdf_drive_id, rc.xml_drive_id)::text,
                          '|' order by w.retencion_id, w.tipo, w.serie, w.numero, w.numero_pago)) as h
    from retencion_documento w
    join c on c.id = w.comprobante_id
    left join retencion_comprobante rc on rc.id = w.retencion_id
    group by w.comprobante_id
  ),
  concar as (
    select k.comprobante_id as id,
           md5(string_agg(row(k.id, k.periodo, k.asiento, k.total, k.total_asiento, k.diferencia, k.diferencia_igv)::text,
                          '|' order by k.id)) as h
    from concar_registro k join c on c.id = k.comprobante_id
    where k.empresa_ruc = p_empresa_ruc
    group by k.comprobante_id
  ),
  dams as (
    select md5(coalesce((select string_agg(row(o.id, o.dam)::text, '|' order by o.id)
                         from orden_compra o where o.empresa_ruc = p_empresa_ruc and o.dam is not null), '')
               || coalesce((select string_agg(row(d.orden_compra_id, d.dua)::text, '|' order by d.orden_compra_id, d.dua)
                            from orden_compra_dua d join orden_compra o on o.id = d.orden_compra_id
                            where o.empresa_ruc = p_empresa_ruc), '')) as h
  ),
  meses as (
    select c.periodo,
           md5(string_agg(c.h || coalesce(items.h, '') || coalesce(sire.h, '') || coalesce(ocs.h, '') || coalesce(proofs.h, '')
                          || coalesce(withholdings.h, '') || coalesce(concar.h, ''), '' order by c.id)) as h,
           bool_or(c.tipo in ('50', '52', '53')) as con_dua
    from c
    left join items using (id)
    left join sire using (id)
    left join ocs using (id)
    left join proofs using (id)
    left join withholdings using (id)
    left join concar using (id)
    group by c.periodo
  )
  select coalesce(jsonb_object_agg(m.periodo::text, case when m.con_dua then md5(m.h || dams.h) else m.h end), '{}'::jsonb)
  from meses m cross join dams;
$$;

comment on function version_de_meses(text) is
  'Huella (md5) de cada mes del libro de una empresa: la app web solo vuelve a pedir el mes cuya huella cambió';

revoke execute on function version_de_meses(text) from public, anon, authenticated;
grant execute on function version_de_meses(text) to service_role;

-- Comprobación (un md5 por mes con comprobantes):
-- select version_de_meses('<ruc de la empresa>');
