-- ════════════════════════════════════════════════════════════════
-- 019 · LA VERSIÓN DE CADA TABLA: SABER SI ALGO CAMBIÓ SIN TRAERLO
--
-- La app web guardaba lo leído en la memoria de cada instancia del servidor
-- 10 o 15 minutos y después lo volvía a leer entero, aunque los robots no
-- hubieran tocado nada: el libro de las pantallas SUNAT (~34 MB), el kardex
-- (~16 MB), las carpetas, las detracciones… Ese era casi todo el egress del
-- plan gratis (5,5 GB en el periodo; lunes a viernes 250–480 MB al día,
-- fines de semana 60–90 MB; 10/11/2026).
--
-- `version_de_tablas` devuelve, por cada tabla, cuántas filas se han escrito
-- en ella (insertadas + actualizadas + borradas), del contador que Postgres
-- ya lleva (pg_stat_user_tables). No recorre ninguna fila y viajan ~1,5 KB.
-- La app la consulta como mucho cada 2 minutos por instancia y vuelve a leer
-- una cosa solo si cambió alguna de las tablas de las que sale.
--
-- Lo que hay que saber del contador:
--   · sube con cualquier escritura, aunque deje el mismo valor (un robot que
--     reescribe el mes): eso cuesta una lectura de más, nunca un cambio perdido;
--   · se reinicia si la base se reinicia: cambia, y la app relee una vez;
--   · Postgres lo actualiza hasta un minuto después de la escritura. Si la app lee
--     justo en medio, guarda el dato nuevo con el contador viejo y en la
--     siguiente consulta lo vuelve a leer: de nuevo una lectura de más.
-- Por si una lectura se olvida de nombrar una tabla, la app relee igual cada
-- 2 horas (src/shared/supabase/table-versions.ts).
--
-- Solo lee. Se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════

create or replace function version_de_tablas()
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(relname, n_tup_ins + n_tup_upd + n_tup_del), '{}'::jsonb)
  from pg_stat_user_tables
  where schemaname = 'public';
$$;

comment on function version_de_tablas() is
  'Filas escritas en cada tabla (pg_stat_user_tables): la app web solo relee lo que sale de una tabla cuyo número cambió';

revoke execute on function version_de_tablas() from public, anon, authenticated;
grant execute on function version_de_tablas() to service_role;

-- Comprobación (debe devolver un número por tabla, ~45 claves):
select version_de_tablas();
