-- Copia de InroApps (repo Inroprin-Apps/InroApps): docs/database/migrations/0001_apps.sql.
-- Ya aplicada en la base. La original manda: si cambia, se vuelve a copiar.

-- ============================================================================
-- 0001 — EL CATÁLOGO DE APPS ES `aplicacion`
-- ============================================================================
-- Base única (Supabase v2 de INROCONTA), esquema `public`. `aplicacion` (008)
-- ya era la lista de apps de escritorio; pasa a ser la de TODAS, con la ficha
-- del «Repositorio de aplicaciones» de Sistemas.
--
-- Lo que tiene varios valores va en su tabla, apuntando a la que ya existe:
--   aplicacion_empresa      las empresas que la usan          → empresa
--   aplicacion_area         áreas usuarias e impactadas       → area
--   aplicacion_integracion  con qué sistema y cómo (SIDIGE…)
--   aplicacion_vinculo      con qué otras apps se relaciona   → aplicacion
--   aplicacion_administrador quién puede cambiarlas desde la página
-- Los responsables son correos @inroprin.com (pasan de mano en mano y no todos
-- están en `usuario`). La versión de una app de escritorio no se guarda aquí:
-- sale de `aplicacion_version` (008).
--
-- Del Excel: «Resumen» e «Impacto» van juntos en `descripcion` (la «función»);
-- «Tipología» es `tipo` + `sidige`.
--
-- Sin triggers, como el resto de la v2: se escribe con `guardar_aplicacion()`,
-- que pone quién y cuándo y deja el historial en `cambio`. Se lee con
-- `catalogo_de_apps()`, `historial_de_app()` y `opciones_de_edicion()`. Las
-- tablas siguen cerradas para anon y authenticated (009).
-- ============================================================================

alter table aplicacion
  add column numero            integer unique,                     -- el «Código» del repositorio (16)
  add column ruta              text,                               -- la «Ruta» del repositorio (W11)
  add column tipo              text check (tipo in ('app', 'herramienta', 'infra')),
  add column sidige            boolean not null default false,
  add column frente            text,                               -- «Abastecimiento y logística»
  add column estado            text check (estado in ('pendiente', 'mockup', 'desarrollo', 'pruebas', 'optimizacion', 'terminada', 'en-pausa', 'descontinuada')),
  add column despliegue        text check (despliegue in ('sin-desplegar', 'pruebas', 'produccion')),
  add column estado_detalle    text,
  add column puesta_en_marcha  date,
  add column objetivo          text,                               -- objetivo y beneficio
  add column alcance           text,                               -- una línea por punto
  add column responsables      text[] not null default '{}',       -- correos @inroprin.com, el actual primero
  add column acceso            text not null default 'ninguno' check (acceso in ('web', 'script', 'escritorio', 'ninguno')),
  add column url               text check (url ~ '^https://'),
  add column pasa_a            text references aplicacion(codigo), -- la app a la que se va a sumar
  add column prioridad         text check (prioridad in ('alta', 'media', 'baja', 'no-aplica')),
  add column impacto           smallint check (impacto between 1 and 5),
  add column esfuerzo          smallint check (esfuerzo between 1 and 5),
  add column horizonte         text,
  add column acuerdo           text,
  add column notas             text,
  add column creado_por        text check (creado_por like '%@inroprin.com'),   -- `creado_en` ya estaba (008)
  add column actualizado_en    timestamptz not null default now(),
  add column actualizado_por   text check (actualizado_por like '%@inroprin.com'),
  add constraint aplicacion_web_con_url check (acceso <> 'web' or url is not null);

create index aplicacion_pasa_a_ix on aplicacion (pasa_a);

create table aplicacion_empresa (
  aplicacion  text not null references aplicacion(codigo) on delete cascade,
  empresa     char(11) not null references empresa(ruc),
  primary key (aplicacion, empresa)
);
create index aplicacion_empresa_empresa_ix on aplicacion_empresa (empresa);

create table aplicacion_area (
  aplicacion  text not null references aplicacion(codigo) on delete cascade,
  area_id     uuid not null references area(id),
  rol         text not null check (rol in ('usuaria', 'impactada')),   -- la opera · recibe sus resultados
  primary key (aplicacion, area_id, rol)
);
create index aplicacion_area_area_ix on aplicacion_area (area_id);

create table aplicacion_integracion (
  aplicacion   text not null references aplicacion(codigo) on delete cascade,
  sistema      text not null,                                     -- «SIDIGE (ERP)», «CONCAR», «SUNAT»
  forma        text not null check (forma in ('consulta', 'registra', 'consulta-y-registra')),
  intercambia  text,                                              -- qué lee y qué guarda
  primary key (aplicacion, sistema)
);

create table aplicacion_vinculo (
  aplicacion  text not null references aplicacion(codigo) on delete cascade,
  vinculada   text not null references aplicacion(codigo) on delete cascade,
  primary key (aplicacion, vinculada),
  check (aplicacion <> vinculada)
);
create index aplicacion_vinculo_vinculada_ix on aplicacion_vinculo (vinculada);

create table aplicacion_administrador (
  correo     text primary key check (correo = lower(correo) and correo like '%@inroprin.com'),
  nombre     text not null,
  creado_en  timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['aplicacion_empresa', 'aplicacion_area', 'aplicacion_integracion', 'aplicacion_vinculo', 'aplicacion_administrador'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- ¿La sesión es de un administrador? (para mostrar o no «Editar»)
create function soy_administrador_de_apps() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from aplicacion_administrador where correo = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

-- Lo relacionado de una app, como texto legible (para el historial).
create function relacion_de_app(p_codigo text, p_campo text) returns text
language sql stable set search_path = public, pg_temp as $$
  select case p_campo
    when 'empresas' then (select string_agg(e.abreviatura, ', ' order by e.abreviatura)
                            from aplicacion_empresa ae join empresa e on e.ruc = ae.empresa where ae.aplicacion = p_codigo)
    when 'areas_usuarias' then (select string_agg(a.nombre, ', ' order by a.nombre)
                            from aplicacion_area aa join area a on a.id = aa.area_id where aa.aplicacion = p_codigo and aa.rol = 'usuaria')
    when 'areas_impactadas' then (select string_agg(a.nombre, ', ' order by a.nombre)
                            from aplicacion_area aa join area a on a.id = aa.area_id where aa.aplicacion = p_codigo and aa.rol = 'impactada')
    when 'integraciones' then (select string_agg(i.sistema || ' (' || i.forma || ')', ', ' order by i.sistema)
                            from aplicacion_integracion i where i.aplicacion = p_codigo)
    when 'vinculos' then (select string_agg(o.nombre, ', ' order by o.nombre)
                            from aplicacion_vinculo v join aplicacion o on o.codigo = v.vinculada where v.aplicacion = p_codigo)
  end
$$;

-- Crear o cambiar una app. `p_app` trae solo lo que se escribe (lo que no
-- viene se queda como está); `codigo` es obligatorio. Quién: el correo de la
-- sesión si llama la página (solo un administrador), o `p_correo` desde el
-- SQL Editor. Lo relacionado se manda entero y reemplaza lo que había:
--   empresas          ["20512201611", …]             (RUC)
--   areas_usuarias    ["<uuid de area>", …]
--   areas_impactadas  ["<uuid de area>", …]
--   integraciones     [{"sistema": "SIDIGE (ERP)", "forma": "consulta-y-registra", "intercambia": "…"}]
--   vinculos          ["bancos-exterior", …]          (codigo de otra app)
-- Ejemplo:
--   select guardar_aplicacion('{"codigo": "inronueva", "nombre": "InroNueva",
--     "empresas": ["20512201611"], "estado": "desarrollo"}', 'nombre@inroprin.com');
--
-- El historial va a `cambio` (001 de INROCONTA, el historial de toda la base):
-- entidad 'aplicacion', clave = codigo, una fila por campo que cambió, con
-- antes, después (lo relacionado, con nombres) y quién.
create function guardar_aplicacion(p_app jsonb, p_correo text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  de_la_app  boolean := auth.jwt() ->> 'email' is not null;
  quien      text := lower(coalesce(auth.jwt() ->> 'email', p_correo));
  fijos      text[] := array['codigo', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por'];
  campos     text[] := array['nombre', 'descripcion', 'repositorio', 'activa', 'numero', 'ruta', 'tipo', 'sidige', 'frente',
                             'estado', 'despliegue', 'estado_detalle', 'puesta_en_marcha', 'objetivo', 'alcance', 'responsables',
                             'acceso', 'url', 'pasa_a', 'prioridad', 'impacto', 'esfuerzo', 'horizonte', 'acuerdo', 'notas'];
  relaciones text[] := array['empresas', 'areas_usuarias', 'areas_impactadas', 'integraciones', 'vinculos'];
  nueva      boolean;
  antes      jsonb;
  a          aplicacion;
  c          text;
  previo     text;
  n          integer := 0;
begin
  if quien is null or quien not like '%@inroprin.com' then
    raise exception 'Falta quién: pasa tu correo @inroprin.com como segundo parámetro.';
  end if;
  if coalesce(p_app ->> 'codigo', '') = '' then
    raise exception 'Falta el codigo de la app.';
  end if;
  if de_la_app and not soy_administrador_de_apps() then
    raise exception 'Solo un administrador del catálogo puede cambiar apps.';
  end if;
  if p_app ? 'responsables' then
    p_app := p_app || jsonb_build_object('responsables', (
      select coalesce(jsonb_agg(distinct lower(btrim(r))), '[]') from jsonb_array_elements_text(p_app -> 'responsables') r where btrim(r) <> ''));
    if exists (select 1 from jsonb_array_elements_text(p_app -> 'responsables') r where r not like '%@inroprin.com') then
      raise exception 'Los responsables son correos @inroprin.com.';
    end if;
  end if;

  select * into a from aplicacion where codigo = p_app ->> 'codigo';
  nueva := not found;
  if nueva and de_la_app then
    raise exception 'Una app nueva se agrega desde el SQL Editor.';
  end if;

  -- Los campos de la fila.
  if nueva then
    a := jsonb_populate_record(null::aplicacion,
           jsonb_build_object('activa', true, 'sidige', false, 'acceso', 'ninguno', 'responsables', '[]'::jsonb,
                              'creado_en', now(), 'creado_por', quien)
           || (p_app - fijos[2:] - relaciones));
    a.actualizado_en := now();
    a.actualizado_por := quien;
    insert into aplicacion values (a.*);
    insert into cambio (entidad, clave, tipo, hecho_por) values ('aplicacion', a.codigo, 'NUEVO', quien);
  else
    antes := to_jsonb(a);
    a := jsonb_populate_record(a, p_app - fijos - relaciones);
    foreach c in array campos loop
      if antes -> c is distinct from to_jsonb(a) -> c then
        insert into cambio (entidad, clave, tipo, campo, antes, despues, hecho_por)
        values ('aplicacion', a.codigo, 'CAMBIO', c, antes ->> c, to_jsonb(a) ->> c, quien);
        n := n + 1;
      end if;
    end loop;
    if n > 0 then
      update aplicacion set
        nombre = a.nombre, descripcion = a.descripcion, repositorio = a.repositorio, activa = a.activa,
        numero = a.numero, ruta = a.ruta, tipo = a.tipo, sidige = a.sidige, frente = a.frente, estado = a.estado,
        despliegue = a.despliegue, estado_detalle = a.estado_detalle, puesta_en_marcha = a.puesta_en_marcha,
        objetivo = a.objetivo, alcance = a.alcance, responsables = a.responsables, acceso = a.acceso, url = a.url,
        pasa_a = a.pasa_a, prioridad = a.prioridad, impacto = a.impacto, esfuerzo = a.esfuerzo,
        horizonte = a.horizonte, acuerdo = a.acuerdo, notas = a.notas
      where codigo = a.codigo;
    end if;
  end if;

  -- Lo relacionado: se reemplaza entero y se anota si cambió.
  foreach c in array relaciones loop
    continue when not p_app ? c;
    previo := relacion_de_app(a.codigo, c);
    if c = 'empresas' then
      delete from aplicacion_empresa where aplicacion = a.codigo;
      insert into aplicacion_empresa (aplicacion, empresa)
      select distinct a.codigo, x from jsonb_array_elements_text(p_app -> c) x;
    elsif c in ('areas_usuarias', 'areas_impactadas') then
      delete from aplicacion_area where aplicacion = a.codigo and rol = case c when 'areas_usuarias' then 'usuaria' else 'impactada' end;
      insert into aplicacion_area (aplicacion, area_id, rol)
      select distinct a.codigo, x::uuid, case c when 'areas_usuarias' then 'usuaria' else 'impactada' end
        from jsonb_array_elements_text(p_app -> c) x;
    elsif c = 'integraciones' then
      delete from aplicacion_integracion where aplicacion = a.codigo;
      insert into aplicacion_integracion (aplicacion, sistema, forma, intercambia)
      select a.codigo, btrim(x ->> 'sistema'), x ->> 'forma', nullif(btrim(x ->> 'intercambia'), '')
        from jsonb_array_elements(p_app -> c) x where btrim(coalesce(x ->> 'sistema', '')) <> '';
    elsif c = 'vinculos' then
      delete from aplicacion_vinculo where aplicacion = a.codigo;
      insert into aplicacion_vinculo (aplicacion, vinculada)
      select distinct a.codigo, x from jsonb_array_elements_text(p_app -> c) x where x <> a.codigo;
    end if;
    if not nueva and previo is distinct from relacion_de_app(a.codigo, c) then
      insert into cambio (entidad, clave, tipo, campo, antes, despues, hecho_por)
      values ('aplicacion', a.codigo, 'CAMBIO', c, previo, relacion_de_app(a.codigo, c), quien);
      n := n + 1;
    end if;
  end loop;

  if not nueva and n > 0 then
    update aplicacion set actualizado_en = now(), actualizado_por = quien where codigo = a.codigo;
  end if;
  return a.codigo;
end $$;

-- Lo que cambió de una app, lo más nuevo primero.
create function historial_de_app(p_codigo text)
returns table (ocurrido_en timestamptz, tipo text, campo text, antes text, despues text, hecho_por text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.ocurrido_en, c.tipo, c.campo, c.antes, c.despues, c.hecho_por
    from cambio c
   where c.entidad = 'aplicacion' and c.clave = p_codigo
     and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@inroprin.com'
   order by c.ocurrido_en desc, c.id desc
   limit 100
$$;

-- Lo que se puede elegir al editar: empresas, áreas y las otras apps.
create function opciones_de_edicion() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when lower(coalesce(auth.jwt() ->> 'email', '')) like '%@inroprin.com' then jsonb_build_object(
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('id', ruc, 'nombre', abreviatura) order by abreviatura), '[]') from empresa where activa),
    'areas',    (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]') from area),
    'apps',     (select coalesce(jsonb_agg(jsonb_build_object('id', codigo, 'nombre', nombre) order by nombre), '[]') from aplicacion where activa))
  end
$$;

-- Solo entran cuentas de Google Workspace @inroprin.com. Es el «Before User
-- Created Hook» de Supabase Auth (una función, no un trigger): se activa en
-- Authentication → Hooks → Before User Created → esta función.
-- `custom_claims.hd` lo pone Supabase con el dominio que manda Google.
create function antes_de_crear_usuario(event jsonb) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case
    when split_part(lower(coalesce(event -> 'user' ->> 'email', '')), '@', 2) = 'inroprin.com'
     and coalesce(event -> 'user' -> 'user_metadata' -> 'custom_claims' ->> 'hd', '') = 'inroprin.com'
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Solo cuentas @inroprin.com'))
  end
$$;

-- El catálogo para la página: una ficha (jsonb) por app activa. Sin sesión de
-- la empresa, vacío. Nombres y correos de la empresa; nunca DNI ni datos de
-- `usuario`. La versión actual es la última estable y no retirada de
-- `aplicacion_version`; su `gdrive://<id>` sale como enlace de Drive. Las
-- vinculaciones se ven desde las dos apps.
create function catalogo_de_apps() returns setof jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(a) - 'repositorio' || jsonb_build_object(
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('id', e.ruc, 'nombre', e.abreviatura) order by e.abreviatura), '[]')
                   from aplicacion_empresa ae join empresa e on e.ruc = ae.empresa where ae.aplicacion = a.codigo),
    'areas_usuarias', (select coalesce(jsonb_agg(jsonb_build_object('id', ar.id, 'nombre', ar.nombre) order by ar.nombre), '[]')
                   from aplicacion_area aa join area ar on ar.id = aa.area_id where aa.aplicacion = a.codigo and aa.rol = 'usuaria'),
    'areas_impactadas', (select coalesce(jsonb_agg(jsonb_build_object('id', ar.id, 'nombre', ar.nombre) order by ar.nombre), '[]')
                   from aplicacion_area aa join area ar on ar.id = aa.area_id where aa.aplicacion = a.codigo and aa.rol = 'impactada'),
    'integraciones', (select coalesce(jsonb_agg(jsonb_build_object('sistema', i.sistema, 'forma', i.forma, 'intercambia', i.intercambia) order by i.sistema), '[]')
                   from aplicacion_integracion i where i.aplicacion = a.codigo),
    'vinculos', (select coalesce(jsonb_agg(jsonb_build_object('id', o.codigo, 'nombre', o.nombre, 'numero', o.numero) order by o.numero nulls last, o.nombre), '[]')
                   from aplicacion o where o.activa and o.codigo in (
                     select vinculada from aplicacion_vinculo where aplicacion = a.codigo
                     union select aplicacion from aplicacion_vinculo where vinculada = a.codigo)),
    'pasa_a_nombre', (select p.nombre from aplicacion p where p.codigo = a.pasa_a),
    'version', v.version,
    'version_url', case when v.url like 'gdrive://%' then 'https://drive.google.com/file/d/' || substr(v.url, 10) || '/view' else v.url end,
    'version_en', v.publicada_en)
    from aplicacion a
    left join lateral (
      select x.version, x.url, x.publicada_en from aplicacion_version x
       where x.aplicacion = a.codigo and x.canal = 'estable' and not x.retirada
       order by x.mayor desc, x.menor desc, x.parche desc, x.publicada_en desc
       limit 1) v on true
   where a.activa
     and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@inroprin.com'
$$;

revoke execute on function relacion_de_app(text, text) from public, anon, authenticated;
revoke execute on function soy_administrador_de_apps() from public, anon;
grant  execute on function soy_administrador_de_apps() to authenticated;
revoke execute on function guardar_aplicacion(jsonb, text) from public, anon;
grant  execute on function guardar_aplicacion(jsonb, text) to authenticated;
revoke execute on function historial_de_app(text) from public, anon;
grant  execute on function historial_de_app(text) to authenticated;
revoke execute on function opciones_de_edicion() from public, anon;
grant  execute on function opciones_de_edicion() to authenticated;
revoke execute on function antes_de_crear_usuario(jsonb) from public, anon, authenticated;
grant  execute on function antes_de_crear_usuario(jsonb) to supabase_auth_admin;
revoke execute on function catalogo_de_apps() from public, anon;
grant  execute on function catalogo_de_apps() to authenticated;
