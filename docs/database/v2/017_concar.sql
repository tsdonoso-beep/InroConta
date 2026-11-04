-- ════════════════════════════════════════════════════════════════
-- 017 · LO QUE YA ESTÁ EN CONCAR
--done
-- Contabilidad registra las compras en CONCAR (programa cerrado, base
-- RSCONCAR en el SQL Server de la oficina). Para saber qué comprobante de
-- SUNAT ya está registrado y no volver a subirlo, el robot
-- `pnpm concar:sync` (scripts/local/concar/) lee el Registro de Compras de
-- CONCAR (`CT0006COMPaamm`, una tabla por mes) desde la red de la oficina y
-- lo copia aquí. Solo SELECT en CONCAR; nunca se escribe en sus tablas.
--
--   concar_registro  una fila por línea del Registro de Compras de CONCAR,
--                    con el mismo molde que `registro_compras`: la llave
--                    del documento y su `comprobante`. Solo lo que no está
--                    en otro lado: dónde está en CONCAR, cuánto dice CONCAR
--                    y desde cuándo. Razón social, fechas y tipo de cambio
--                    se leen del comprobante y del contribuyente. Una de
--                    cada cuatro líneas no tiene comprobante (pasajes,
--                    recibos por honorarios, DUA…): por eso es tabla aparte.
--                    Un comprobante sin fila aquí = por registrar.
--   guardar_concar   guarda lo nuevo o cambiado, borra lo que CONCAR ya no
--                    tiene y anota en `cambio` (entidad 'concar') solo lo
--                    que cambió en CONCAR. Cada lectura es una corrida del
--                    job 'concar'.
--
-- CONCAR no llena VT_DATE/VT_HORA al importar desde Excel: cuándo llegó
-- cada línea lo da `visto_desde` (la primera lectura que la vio).
--
-- Se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════

create table if not exists concar_registro (
  id              text primary key,             -- aamm|subdiario|asiento|secuencia|tipo|serie|número|anexo (la llave de CONCAR)
  empresa_ruc     char(11) not null references empresa(ruc),
  periodo         integer not null check (periodo between 200001 and 209912),  -- mes de la tabla de CONCAR
  asiento         text not null,                -- subdiario-asiento, como lo busca Contabilidad: 11-080001
  llave           text not null,                -- emisor|tipo|SERIE|número sin ceros, la de registro_compras
  moneda          char(3),
  total           numeric(14,2),                -- lo que dice CONCAR, en la moneda del documento
  comprobante_id  uuid references comprobante(id) on delete set null,
  diferencia      numeric(14,2),                -- |CONCAR| menos |SUNAT|, misma moneda; null si no se puede comparar
  visto_desde     timestamptz not null default now()
);
create index if not exists concar_registro_comprobante_ix on concar_registro (comprobante_id);
create index if not exists concar_registro_llave_ix on concar_registro (llave);
create index if not exists concar_registro_periodo_ix on concar_registro (empresa_ruc, periodo);
alter table concar_registro enable row level security;
revoke all on concar_registro from anon, authenticated;
grant all on concar_registro to service_role;

-- ── Guardar ─────────────────────────────────────────────────────
-- p_filas: LineaConcar (src/shared/lib/concar/registro.ts, en camelCase).
-- p_borrar: los id que CONCAR ya no tiene. p_cambios: CambioConcar.
-- p_corrida: la corrida del job 'concar' (la abre el script) o null.

create or replace function guardar_concar(p_empresa_ruc text, p_filas jsonb, p_borrar text[], p_cambios jsonb, p_corrida bigint default null)
returns table (guardadas integer, borradas integer, cambios integer)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into concar_registro as r (id, empresa_ruc, periodo, asiento, llave, moneda, total, comprobante_id, diferencia)
  select f->>'id', p_empresa_ruc, (f->>'periodo')::integer, f->>'asiento', f->>'llave', nullif(f->>'moneda', ''),
         (f->>'total')::numeric, nullif(f->>'comprobanteId', '')::uuid, nullif(f->>'diferencia', '')::numeric
  from jsonb_array_elements(coalesce(p_filas, '[]')) f
  where coalesce(f->>'id', '') <> ''
  on conflict (id) do update set
    llave = excluded.llave, moneda = excluded.moneda, total = excluded.total,
    comprobante_id = excluded.comprobante_id, diferencia = excluded.diferencia;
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
