-- Copia de InroApps (repo Inroprin-Apps/InroApps): docs/database/migrations/0004_documento_y_red.sql.
-- Ya aplicada en la base. La original manda: si cambia, se vuelve a copiar.

-- ============================================================================
-- 0004 · El enlace al resumen de cada app y las apps de la red de la oficina
--
-- `documento`: el resumen de la app («Objetivo y funcionalidades» o la ficha
-- del repositorio), un documento de Drive. Es la columna «Resumen» del Excel.
-- catalogo_de_apps() ya lo devuelve (to_jsonb de la fila). guardar_aplicacion()
-- es la de la 0001 con `documento` en sus campos, para que quede en el
-- historial; nada más cambia.
--
-- `url` acepta también http://192.168.x.x: el PHP de Roberto (appsdg) vive en
-- srvlx, 192.168.2.219:6942, y solo se abre desde la oficina. La 0003 ya no
-- las revisa (Supabase no llega a la red de la oficina).
-- ============================================================================

alter table aplicacion add column documento text check (documento ~ '^https://');

alter table aplicacion drop constraint aplicacion_url_check;
alter table aplicacion add constraint aplicacion_url_check check (url ~ '^(https://|http://192\.168\.)');

create or replace function guardar_aplicacion(p_app jsonb, p_correo text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  de_la_app  boolean := auth.jwt() ->> 'email' is not null;
  quien      text := lower(coalesce(auth.jwt() ->> 'email', p_correo));
  fijos      text[] := array['codigo', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por'];
  campos     text[] := array['nombre', 'descripcion', 'repositorio', 'activa', 'numero', 'ruta', 'tipo', 'sidige', 'frente',
                             'estado', 'despliegue', 'estado_detalle', 'puesta_en_marcha', 'objetivo', 'alcance', 'responsables',
                             'acceso', 'url', 'pasa_a', 'prioridad', 'impacto', 'esfuerzo', 'horizonte', 'acuerdo', 'notas', 'documento'];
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
        horizonte = a.horizonte, acuerdo = a.acuerdo, notas = a.notas, documento = a.documento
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

notify pgrst, 'reload schema';
