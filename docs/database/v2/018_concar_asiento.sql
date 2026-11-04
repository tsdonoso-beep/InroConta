-- ════════════════════════════════════════════════════════════════
-- 018 · CONCAR: EL ASIENTO, NO SOLO EL REGISTRO DE COMPRAS
--done
-- El Registro de Compras de CONCAR (`CT0006COMPaamm`, lo que copia la 017)
-- no siempre trae el total del documento: deja en 0 lo exonerado o inafecto,
-- muestra solo una parte si el gasto se repartió en otras cuentas y, cuando
-- calcula la base desde el IGV (hoteles al 10.5 %), pierde céntimos. El total
-- real está en el ASIENTO (`CT0006COMDaa`, el detalle del año): la cuenta por
-- pagar al proveedor (421…, 424…, 431…, y 4017… en honorarios; al haber, o al debe en una nota de
-- crédito) y su IGV (40111…). Visto el 04/11/2026 contra producción: el
-- BBVA FB29-29229377 sale 0 en el registro y 422 en el asiento, igual que
-- SUNAT.
--
--   total_asiento   lo que dice el asiento, en la moneda del documento;
--                   null si no se encontró (entonces se compara `total`)
--   igv_asiento     el IGV del asiento (cuenta 40111…)
--   diferencia      ahora: |asiento (o registro)| menos |SUNAT|
--   diferencia_igv  |IGV del asiento| menos |IGV de SUNAT|; lo que importa
--                   al declarar
--
-- Se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════

alter table concar_registro add column if not exists total_asiento numeric(14,2);
alter table concar_registro add column if not exists igv_asiento numeric(14,2);
alter table concar_registro add column if not exists diferencia_igv numeric(14,2);
comment on column concar_registro.total is 'Lo que muestra el Registro de Compras de CONCAR (puede ser 0 en exonerados)';
comment on column concar_registro.diferencia is '|total del asiento (o del registro si no hay asiento)| menos |SUNAT|';

create or replace function guardar_concar(p_empresa_ruc text, p_filas jsonb, p_borrar text[], p_cambios jsonb, p_corrida bigint default null)
returns table (guardadas integer, borradas integer, cambios integer)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into concar_registro as r (id, empresa_ruc, periodo, asiento, llave, moneda, total, total_asiento, igv_asiento,
                                    comprobante_id, diferencia, diferencia_igv)
  select f->>'id', p_empresa_ruc, (f->>'periodo')::integer, f->>'asiento', f->>'llave', nullif(f->>'moneda', ''),
         (f->>'total')::numeric, nullif(f->>'totalAsiento', '')::numeric, nullif(f->>'igvAsiento', '')::numeric,
         nullif(f->>'comprobanteId', '')::uuid, nullif(f->>'diferencia', '')::numeric, nullif(f->>'diferenciaIgv', '')::numeric
  from jsonb_array_elements(coalesce(p_filas, '[]')) f
  where coalesce(f->>'id', '') <> ''
  on conflict (id) do update set
    llave = excluded.llave, moneda = excluded.moneda, total = excluded.total,
    total_asiento = excluded.total_asiento, igv_asiento = excluded.igv_asiento,
    comprobante_id = excluded.comprobante_id, diferencia = excluded.diferencia, diferencia_igv = excluded.diferencia_igv;
  get diagnostics guardadas = row_count;

  delete from concar_registro where empresa_ruc = p_empresa_ruc and id = any(coalesce(p_borrar, '{}'));
  get diagnostics borradas = row_count;

  insert into cambio (entidad, clave, tipo, campo, antes, despues, detalle, corrida_id)
  select 'concar', c->>'clave', c->>'tipo', nullif(c->>'campo', ''), c->>'antes', c->>'despues',
         coalesce(c->'detalle', '{}') || jsonb_build_object('empresa_ruc', p_empresa_ruc), p_corrida
  from jsonb_array_elements(coalesce(p_cambios, '[]')) c;
  get diagnostics cambios = row_count;

  return next;
end;
$$;

revoke all on function guardar_concar(text, jsonb, text[], jsonb, bigint) from public, anon, authenticated;
grant execute on function guardar_concar(text, jsonb, text[], jsonb, bigint) to service_role;

notify pgrst, 'reload schema';
