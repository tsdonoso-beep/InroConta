-- Copia de InroApps (repo Inroprin-Apps/InroApps): docs/database/migrations/0006_avisos_de_caida.sql.
-- Ya aplicada en la base. La original manda: si cambia, se vuelve a copiar.

-- ============================================================================
-- 0006 · Aviso por correo cuando una app se cae y cuando vuelve
--
-- Cada 5 minutos, después de revisar_apps(): si una app lleva dos revisiones
-- seguidas sin responder, un correo a sus responsables (sin responsables, a los
-- administradores). Cuando vuelve a responder, otro. Uno por caída, no uno cada
-- 5 minutos: `avisado_en` marca la revisión por la que se avisó.
--
-- El correo lo manda un Apps Script (docs/avisos-de-caida/Codigo.gs). Su URL y
-- su clave van en el Vault de Supabase, no aquí; mientras no estén, no avisa:
--   select vault.create_secret('https://script.google.com/macros/s/…/exec', 'avisos_url');
--   select vault.create_secret('<la misma CLAVE del script>', 'avisos_clave');
-- ============================================================================

alter table aplicacion_vital add column avisado_en timestamptz;

create function avisar_caidas() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  direccion text := (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_url');
  clave     text := (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_clave');
  r         record;
begin
  if direccion is null or clave is null then
    return;
  end if;
  for r in
    with v as (
      select id, aplicacion, revisado_en, avisado_en, coalesce(http between 200 and 499, false) as ok,
             row_number() over (partition by aplicacion order by revisado_en desc, id desc) as n
        from aplicacion_vital where http is not null or error is not null
    ), app as (
      select a.codigo, a.nombre, a.url, u.id as revision, u.ok,
             -- Lo último que se avisó: true = está caída.
             coalesce((select not x.ok from v x where x.aplicacion = a.codigo and x.avisado_en is not null order by x.n limit 1), false) as avisada,
             coalesce((select not p.ok from v p where p.aplicacion = a.codigo and p.n = 2), false) as fallo_antes,
             -- Solo para una caída: la primera falla después de la última vez que respondió.
             (select min(x.revisado_en) from v x where x.aplicacion = a.codigo
                 and x.n < coalesce((select min(y.n) from v y where y.aplicacion = a.codigo and y.ok), 2147483647)) as desde,
             coalesce(nullif(array_to_string(a.responsables, ','), ''), (select string_agg(correo, ',' order by correo) from aplicacion_administrador)) as para
        from aplicacion a join v u on u.aplicacion = a.codigo and u.n = 1
       where a.activa
    )
    select para, ok, array_agg(revision) as revisiones, string_agg(nombre, ', ' order by nombre) as nombres,
           string_agg(nombre || case when ok then ' ya responde.' else ' no responde desde las ' || to_char(desde at time zone 'America/Lima', 'HH24:MI') || '.' end
                      || coalesce(E'\n' || url, ''), E'\n\n' order by nombre) as texto
      from app
     where (not ok and fallo_antes and not avisada) or (ok and avisada)
     group by para, ok
  loop
    perform net.http_post(url := direccion, body := jsonb_build_object(
      'clave', clave, 'para', r.para,
      'asunto', case when r.ok then 'Ya responde: ' else 'No responde: ' end || r.nombres,
      'texto', r.texto || E'\n\nEstado de todas las apps: https://apps.inroprin.com'));
    update aplicacion_vital set avisado_en = now() where id = any (r.revisiones);
  end loop;
end $$;

revoke execute on function avisar_caidas() from public, anon, authenticated;

-- Aparte de revisar-apps: si un aviso falla, las revisiones siguen.
select cron.schedule('avisar-caidas', '1-59/5 * * * *', 'select public.avisar_caidas()');
