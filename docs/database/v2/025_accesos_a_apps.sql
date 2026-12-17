-- Copia de InroApps (repo Inroprin-Apps/InroApps): docs/database/migrations/0005_accesos.sql.
-- Ya aplicada en la base. La original manda: si cambia, se vuelve a copiar.

-- ============================================================================
-- 0005 · Quién entra a cada app
--
-- Cada app tiene un área dueña (un área o una subárea). Quién entra lo deciden
-- el líder de esa área, el del área de la que cuelga y los administradores.
-- El acceso se da a un área entera (con sus subáreas) o a un correo.
--
-- Una app sin área dueña sigue abierta a todos, como hasta hoy.
--
-- Lo que ya existía y se usa tal cual: `area`, `area.responsable_id` (el
-- líder), `usuario.area_id` y `usuario.email`. Lo nuevo: una subárea es un área
-- con `area_padre_id`.
-- ============================================================================

alter table area add column area_padre_id uuid references area(id) check (area_padre_id <> id);
create index area_padre_ix on area (area_padre_id);

alter table aplicacion add column area_duena uuid references area(id);
create index aplicacion_area_duena_ix on aplicacion (area_duena);

create table aplicacion_acceso (
  aplicacion  text not null references aplicacion(codigo) on delete cascade,
  area_id     uuid references area(id),
  correo      text check (correo = lower(correo) and correo like '%@inroprin.com'),
  check (num_nonnulls(area_id, correo) = 1),
  unique nulls not distinct (aplicacion, area_id, correo)
);
create index aplicacion_acceso_area_ix on aplicacion_acceso (area_id);

alter table aplicacion_acceso enable row level security;
revoke all on aplicacion_acceso from anon, authenticated;
grant all on aplicacion_acceso to service_role;

-- ¿La sesión decide quién entra a esta app?
create function doy_acceso(p_app text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select soy_administrador_de_apps() or exists (
    select 1 from aplicacion a
      join area d    on d.id = a.area_duena
      join area l    on l.id in (d.id, d.area_padre_id)
      join usuario u on u.id = l.responsable_id and u.activo
     where a.codigo = p_app and lower(u.email) = lower(auth.jwt() ->> 'email'))
$$;

-- A qué apps entra la sesión y de cuáles decide quién entra.
create function mis_accesos() returns table (aplicacion text, entra boolean, gestiona boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with yo as (
    select lower(auth.jwt() ->> 'email') as correo
  ), mis_areas as (
    select ar.id, ar.area_padre_id from yo
      join usuario u on lower(u.email) = yo.correo and u.activo
      join area ar   on ar.id = u.area_id or ar.responsable_id = u.id
  )
  select a.codigo,
         a.area_duena is null or g.gestiona or yo.correo = any (a.responsables) or exists (
           select 1 from aplicacion_acceso x
            where x.aplicacion = a.codigo
              and (x.correo = yo.correo
                   or x.area_id in (select id from mis_areas union select area_padre_id from mis_areas))),
         g.gestiona
    from yo, aplicacion a, lateral (select doy_acceso(a.codigo) as gestiona) g
   where a.activa and yo.correo like '%@inroprin.com'
$$;

-- Para la pantalla Accesos: las apps de las que decide la sesión y las áreas.
-- La lista de personas (para elegir líderes), solo a un administrador.
create function accesos_de_apps() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when lower(auth.jwt() ->> 'email') like '%@inroprin.com' then jsonb_build_object(
    'apps', (select coalesce(jsonb_agg(jsonb_build_object(
               'codigo', a.codigo, 'nombre', a.nombre, 'area', a.area_duena,
               'areas',   (select coalesce(jsonb_agg(x.area_id), '[]') from aplicacion_acceso x where x.aplicacion = a.codigo and x.area_id is not null),
               'correos', (select coalesce(jsonb_agg(x.correo order by x.correo), '[]') from aplicacion_acceso x where x.aplicacion = a.codigo and x.correo is not null)
             ) order by a.nombre), '[]') from aplicacion a where a.activa and doy_acceso(a.codigo)),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', ar.id, 'nombre', ar.nombre, 'padre', ar.area_padre_id, 'lider', ar.responsable_id, 'lider_nombre', u.nombre
             ) order by ar.nombre), '[]') from area ar left join usuario u on u.id = ar.responsable_id),
    'personas', case when soy_administrador_de_apps() then
                (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'correo', email) order by nombre), '[]') from usuario where activo)
                else '[]' end)
  end
$$;

-- Guarda quién entra a una app (las dos listas enteras). El área dueña solo la
-- cambia un administrador; al ponerla por primera vez, esa área entra.
create function guardar_accesos(p_app text, p_area uuid, p_areas uuid[], p_correos text[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  quien  text := lower(auth.jwt() ->> 'email');
  duena  uuid;
  antes  text;
  ahora  text;
begin
  if not doy_acceso(p_app) then
    raise exception 'Solo el líder del área dueña o un administrador decide quién entra.';
  end if;
  select area_duena into duena from aplicacion where codigo = p_app for update;
  if not found then
    raise exception 'No existe la app %.', p_app;
  end if;

  if p_area is distinct from duena then
    if not soy_administrador_de_apps() then
      raise exception 'Solo un administrador cambia el área dueña.';
    end if;
    update aplicacion set area_duena = p_area where codigo = p_app;
    insert into cambio (entidad, clave, tipo, campo, antes, despues, hecho_por)
    values ('aplicacion', p_app, 'CAMBIO', 'area_duena', (select nombre from area where id = duena), (select nombre from area where id = p_area), quien);
    if duena is null then
      p_areas := p_areas || p_area;
    end if;
  end if;

  select string_agg(coalesce(ar.nombre, x.correo), ', ' order by ar.nombre, x.correo) into antes
    from aplicacion_acceso x left join area ar on ar.id = x.area_id where x.aplicacion = p_app;
  delete from aplicacion_acceso where aplicacion = p_app;
  insert into aplicacion_acceso (aplicacion, area_id) select distinct p_app, x from unnest(p_areas) x where x is not null;
  insert into aplicacion_acceso (aplicacion, correo) select distinct p_app, lower(btrim(x)) from unnest(p_correos) x where btrim(x) <> '';
  select string_agg(coalesce(ar.nombre, x.correo), ', ' order by ar.nombre, x.correo) into ahora
    from aplicacion_acceso x left join area ar on ar.id = x.area_id where x.aplicacion = p_app;
  if antes is distinct from ahora then
    insert into cambio (entidad, clave, tipo, campo, antes, despues, hecho_por)
    values ('aplicacion', p_app, 'CAMBIO', 'accesos', antes, ahora, quien);
  end if;
end $$;

-- El líder de un área o subárea (null = sin líder).
create function poner_lider(p_area uuid, p_usuario uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  previo uuid;
begin
  if not soy_administrador_de_apps() then
    raise exception 'Solo un administrador cambia los líderes.';
  end if;
  select responsable_id into previo from area where id = p_area for update;
  if not found then
    raise exception 'No existe esa área.';
  end if;
  if previo is distinct from p_usuario then
    update area set responsable_id = p_usuario where id = p_area;
    insert into cambio (entidad, clave, tipo, campo, antes, despues, hecho_por)
    values ('area', p_area::text, 'CAMBIO', 'responsable_id', (select nombre from usuario where id = previo),
            (select nombre from usuario where id = p_usuario), lower(auth.jwt() ->> 'email'));
  end if;
end $$;

revoke execute on function doy_acceso(text), mis_accesos(), accesos_de_apps(),
  guardar_accesos(text, uuid, uuid[], text[]), poner_lider(uuid, uuid) from public, anon;
grant execute on function doy_acceso(text), mis_accesos(), accesos_de_apps(),
  guardar_accesos(text, uuid, uuid[], text[]), poner_lider(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
