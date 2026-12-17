-- Copia de InroApps (repo Inroprin-Apps/InroApps): docs/database/migrations/0002_vitales.sql.
-- Ya aplicada en la base. La original manda: si cambia, se vuelve a copiar.

-- ============================================================================
-- 0002 — LOS VITALES: ¿RESPONDE CADA APP WEB?
-- ============================================================================
-- BORRADOR para revisar: no probado ni aplicado.
--
-- Cada 5 minutos la base misma (pg_cron + pg_net, que vienen con Supabase)
-- pide el `url` de cada app web activa y anota qué respondió. Sin servidor
-- aparte ni cron de Vercel.
--
-- Viva    = respondió con HTTP 200–499 (un 401 o un redirect al login también
--           es una app que contesta).
-- Caída   = 5xx, sin respuesta o pasado el límite de 10 s.
--
-- Lo que NO va aquí, porque ya existe: los robots (SIRE, CPE, CONCAR…) anotan
-- cada ejecución en `corrida`. Su vital es su última corrida.
--
-- pg_net es asíncrono: `net.http_get` devuelve un id y la respuesta llega
-- después a `net._http_response` (que pg_net borra a las 6 h). Por eso cada
-- vuelta primero recoge lo de la anterior y luego lanza las nuevas.
-- ============================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table aplicacion_vital (
  id           bigint generated always as identity primary key,
  aplicacion   text not null references aplicacion(codigo) on delete cascade,
  revisado_en  timestamptz not null default now(),
  pedido       bigint not null,               -- el id de net.http_get
  http         integer,                       -- null hasta recogerla, o si no respondió
  ms           integer,                       -- aprox.: incluye la espera en la cola de pg_net
  error        text
);
create index aplicacion_vital_ix on aplicacion_vital (aplicacion, revisado_en desc);

alter table aplicacion_vital enable row level security;
revoke all on aplicacion_vital from anon, authenticated;
grant all on aplicacion_vital to service_role;

create function revisar_apps() returns void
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
   where activa and acceso = 'web' and url is not null;
end $$;

revoke execute on function revisar_apps() from public, anon, authenticated;

select cron.schedule('revisar-apps', '*/5 * * * *', 'select public.revisar_apps()');

-- Para la página: cada revisión de las últimas `p_horas` (gráfico y estado).
create function vitales_de_apps(p_horas integer default 24)
returns table (aplicacion text, revisado_en timestamptz, http integer, ms integer, error text)
language sql stable security definer set search_path = public, pg_temp as $$
  select v.aplicacion, v.revisado_en, v.http, v.ms, v.error
    from aplicacion_vital v
   where v.revisado_en > now() - make_interval(hours => least(greatest(p_horas, 1), 24 * 30))
     and (v.http is not null or v.error is not null)
     and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@inroprin.com'
   order by v.aplicacion, v.revisado_en
$$;

revoke execute on function vitales_de_apps(integer) from public, anon;
grant  execute on function vitales_de_apps(integer) to authenticated;
