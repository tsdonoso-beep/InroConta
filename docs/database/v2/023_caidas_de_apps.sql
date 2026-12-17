-- Copia de InroApps (repo Inroprin-Apps/InroApps): docs/database/migrations/0003_caidas.sql.
-- Ya aplicada en la base. La original manda: si cambia, se vuelve a copiar.

-- ============================================================================
-- 0003 · Caídas y Apps Script en los vitales
--
-- 1. revisar_apps() (0002) revisa también las apps de Apps Script: su URL de
--    /exec no cambia al publicar una versión nueva. Las de la red de la
--    oficina (192.168.x.x, el PHP de Roberto en srvlx) no: Supabase no llega
--    a ellas y saldrían siempre caídas.
-- 2. caidas_de_apps(): las caídas de los últimos días, sacadas de
--    aplicacion_vital (dos o más revisiones seguidas sin respuesta). No se
--    guardan aparte.
-- ============================================================================

create or replace function revisar_apps() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- 1. Recoger las respuestas de la vuelta anterior.
  update aplicacion_vital v
     set http  = r.status_code,
         ms    = (extract(epoch from r.created - v.revisado_en) * 1000)::integer,
         error = coalesce(r.error_msg, case when r.timed_out then 'timeout' end)
    from net._http_response r
   where r.id = v.pedido and v.http is null and v.error is null;

  -- 2. Lo que pg_net ya borró sin respuesta: se queda como caída.
  update aplicacion_vital set error = 'sin respuesta'
   where http is null and error is null and revisado_en < now() - interval '30 minutes';

  -- 3. Guardar 30 días.
  delete from aplicacion_vital where revisado_en < now() - interval '30 days';

  -- 4. Lanzar las de esta vuelta.
  insert into aplicacion_vital (aplicacion, pedido)
  select codigo, net.http_get(url := url, timeout_milliseconds := 10000)
    from aplicacion
   where activa and acceso in ('web', 'script') and url is not null
     and url !~ '^https?://(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)';
end $$;

-- Las caídas de los últimos `p_dias`: desde cuándo, hasta cuándo (null = sigue
-- caída) y cuántas revisiones falló.
create function caidas_de_apps(p_dias integer default 7)
returns table (aplicacion text, desde timestamptz, hasta timestamptz, revisiones integer)
language sql stable security definer set search_path = public, pg_temp as $$
  with v as (
    select v.aplicacion, v.revisado_en, coalesce(v.http between 200 and 499, false) as ok
      from aplicacion_vital v
     where v.revisado_en > now() - make_interval(days => least(greatest(p_dias, 1), 30))
       and (v.http is not null or v.error is not null)
       and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@inroprin.com'
  ), tramo as (
    select v.*, count(*) filter (where ok) over (partition by v.aplicacion order by v.revisado_en) as n from v
  ), caida as (
    select t.aplicacion, min(t.revisado_en) as desde, count(*)::integer as revisiones
      from tramo t where not t.ok group by t.aplicacion, t.n
  )
  select c.aplicacion, c.desde,
         (select min(v.revisado_en) from v where v.aplicacion = c.aplicacion and v.ok and v.revisado_en > c.desde),
         c.revisiones
    from caida c
   where c.revisiones >= 2
   order by c.desde desc
$$;

revoke execute on function caidas_de_apps(integer) from public, anon;
grant  execute on function caidas_de_apps(integer) to authenticated;

notify pgrst, 'reload schema';
