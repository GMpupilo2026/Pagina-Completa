-- Metropolitano 2026: la página de tesorería y la fecha y hora del depósito.
--
-- Pedidos del dueño (28/11/2026): «crear una página aparte para que el
-- tesorero de la federación pueda ir revisando también la información de
-- pagos, donde se vea la información de la persona detallada y que le quede
-- fácil descargar y verificar todo»; decidió que tesorería ve y descarga todo y
-- deja su visto bueno o una nota en cada pago, sin cambiar el estado del pago
-- ni disparar correos (eso sigue en administración). Y «que podamos agregar la
-- fecha del depósito y la hora para ayudarle al de tesorería a buscar el pago».
--
-- 1. metropolitano_tesoreria: quién es de tesorería (lo arma administración;
--    sin políticas de escritura: la escriben las funciones; con su auditoría).
-- 2. interno.metropolitano_soy_tesoreria(): administración o alguien de la lista.
-- 3. Columnas: pago_hora (la hora del depósito o la transferencia) y el visto
--    bueno de tesorería (tesoreria_revisado_en/_por y tesoreria_nota).
-- 4. metropolitano_inscribir(): con algo que pagar exige la fecha y la hora del
--    depósito (cuando el envío trae el campo: el formulario viejo guardado en un
--    celular no lo manda y sigue sirviendo), y guarda la hora.
-- 5. metropolitano_tesoreria_pagos(): todas las inscripciones con lo que
--    tesorería necesita (la persona, el pago, la factura, el código), en un solo
--    jsonb (sin el corte de mil filas de PostgREST).
-- 6. metropolitano_tesoreria_revisar(): el visto bueno o la nota, para todo el
--    envío (un comprobante paga a toda la delegación). Vuelve a leer.
-- 7. Las funciones de administración para armar la lista (por correo).
-- 8. Storage: tesorería baja los comprobantes y los documentos de exoneración
--    del IVA (no las fotos, los pasaportes ni los tiquetes).
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. quién es de tesorería
create table public.metropolitano_tesoreria (
  persona_id uuid primary key references public.profiles(id) on delete cascade,
  agregado_por uuid references public.profiles(id) on delete set null,
  agregado_en timestamptz not null default now()
);
alter table public.metropolitano_tesoreria enable row level security;
create policy metropolitano_tesoreria_ver on public.metropolitano_tesoreria for select to authenticated
  using ((select public.soy_admin()));
create trigger auditar after insert or delete or update on public.metropolitano_tesoreria
  for each row execute function interno.auditar();

-- ---------------------------------------------------------------- 2. ¿soy de tesorería?
create or replace function interno.metropolitano_soy_tesoreria()
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce((select public.soy_admin()), false)
      or exists (select 1 from public.metropolitano_tesoreria t where t.persona_id = (select auth.uid()));
$function$;
revoke execute on function interno.metropolitano_soy_tesoreria() from public, anon;
grant execute on function interno.metropolitano_soy_tesoreria() to authenticated;

-- ---------------------------------------------------------------- 3. columnas
alter table public.metropolitano_inscripciones
  add column pago_hora time,
  add column tesoreria_revisado_en timestamptz,
  add column tesoreria_revisado_por uuid references public.profiles(id) on delete set null,
  add column tesoreria_nota text check (tesoreria_nota is null or char_length(tesoreria_nota) <= 500);

-- ---------------------------------------------------------------- 4. la fecha y la hora del depósito
do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      return jsonb_build_object('ok', false, 'error', 'Falta el comprobante de pago.');
    end if;$a$,
      $a$      return jsonb_build_object('ok', false, 'error', 'Falta el comprobante de pago.');
    end if;
    -- La fecha y la hora del depósito o la transferencia: con ellas tesorería encuentra el pago.
    -- Se exigen cuando el envío trae el campo pago_hora (el formulario de desde el 28/11/2026
    -- siempre lo manda, vacío si no se llenó); el de antes, guardado en un celular, sigue sirviendo.
    if p ? 'pago_hora' and (coalesce(p->>'pago_fecha', '') !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9]$' or coalesce(p->>'pago_hora', '') !~ '^[0-2][0-9]:[0-5][0-9](:[0-5][0-9])?$') then
      return jsonb_build_object('ok', false, 'error', 'Falta la fecha y la hora del depósito o la transferencia.');
    end if;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        pago_metodo, pago_referencia, pago_fecha, monto_usd,$a$,
      $a$        pago_metodo, pago_referencia, pago_fecha, pago_hora, monto_usd,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        case when v_total > 0 then nullif(p->>'pago_fecha', '')::date end,$a$,
      $a$        case when v_total > 0 then nullif(p->>'pago_fecha', '')::date end,
        case when v_total > 0 then nullif(p->>'pago_hora', '')::time end,$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if position(c->>1 in d) = 0 then
      raise exception 'No encontré en % el texto «%»', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;

-- ---------------------------------------------------------------- 5. lo que ve tesorería
create or replace function public.metropolitano_tesoreria_pagos()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Esta página es de tesorería del Metropolitano.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', m.id, 'numero', m.numero, 'grupo', m.grupo, 'delegacion', m.delegacion, 'es_delegado', m.es_delegado,
        'estado', m.estado, 'rol', m.rol, 'sexo', m.sexo, 'nombre', m.nombre, 'apellidos', m.apellidos,
        'documento_tipo', m.documento_tipo, 'documento', m.documento, 'correo', m.correo, 'telefono', m.telefono,
        'origen', m.origen, 'pais_residencia', m.pais_residencia, 'provincia', m.provincia, 'canton', m.canton,
        'torneos', m.torneos, 'titulo', m.titulo, 'parqueo', m.parqueo, 'parqueo_dias', m.parqueo_dias, 'parqueo_usd', m.parqueo_usd,
        'comidas_usd', m.comidas_usd, 'hospedaje', m.hospedaje,
        'monto_usd', m.monto_usd, 'monto_crc', m.monto_crc, 'iva_usd', m.iva_usd,
        'codigo_descuento', m.codigo_descuento, 'descuento_pct', m.descuento_pct, 'descuento_aplica', m.descuento_aplica,
        'pago_metodo', m.pago_metodo, 'pago_referencia', m.pago_referencia, 'pago_fecha', m.pago_fecha, 'pago_hora', m.pago_hora,
        'pago_estado', m.pago_estado, 'comprobante', m.comprobante, 'factura', m.factura,
        'nota_organizacion', m.nota_organizacion, 'revisado_en', m.revisado_en, 'creado', m.creado,
        'tesoreria_revisado_en', m.tesoreria_revisado_en, 'tesoreria_nota', m.tesoreria_nota,
        'tesoreria_revisado_por', (select coalesce(nullif(trim(p.full_name), ''), 'Sin nombre') from public.profiles p where p.id = m.tesoreria_revisado_por))
      order by m.numero)
      from public.metropolitano_inscripciones m), '[]'::jsonb);
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_pagos() from public, anon;
grant execute on function public.metropolitano_tesoreria_pagos() to authenticated;

-- ---------------------------------------------------------------- 6. el visto bueno de tesorería
-- Para todo el envío: la persona y, si es de una delegación, todas las de su grupo
-- (un solo comprobante paga a todas). Devuelve las filas vueltas a leer.
create or replace function public.metropolitano_tesoreria_revisar(p_id uuid, p_revisado boolean, p_nota text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_grupo uuid;
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería da el visto bueno de los pagos del Metropolitano.' using errcode = '42501';
  end if;
  if p_revisado is null or char_length(coalesce(p_nota, '')) > 500 then
    raise exception 'Revisa la nota (hasta 500 caracteres).';
  end if;
  select m.grupo into v_grupo from public.metropolitano_inscripciones m where m.id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  update public.metropolitano_inscripciones m
     set tesoreria_revisado_en = case when p_revisado then now() end,
         tesoreria_revisado_por = case when p_revisado then (select auth.uid()) end,
         tesoreria_nota = nullif(btrim(coalesce(p_nota, '')), '')
   where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  return (select jsonb_agg(jsonb_build_object('id', m.id, 'tesoreria_revisado_en', m.tesoreria_revisado_en, 'tesoreria_nota', m.tesoreria_nota,
            'tesoreria_revisado_por', (select coalesce(nullif(trim(p.full_name), ''), 'Sin nombre') from public.profiles p where p.id = m.tesoreria_revisado_por)))
            from public.metropolitano_inscripciones m where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo));
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_revisar(uuid, boolean, text) from public, anon;
grant execute on function public.metropolitano_tesoreria_revisar(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------- 7. armar la lista (administración)
create or replace function public.metropolitano_tesoreria_ver()
 returns table (persona_id uuid, nombre text, correo text, agregado_en timestamptz)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración ve quién es de tesorería.' using errcode = '42501';
  end if;
  return query
    select t.persona_id, coalesce(nullif(trim(p.full_name), ''), 'Sin nombre'), u.email::text, t.agregado_en
      from public.metropolitano_tesoreria t
      join public.profiles p on p.id = t.persona_id
      left join auth.users u on u.id = t.persona_id
     order by 2;
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_ver() from public, anon;
grant execute on function public.metropolitano_tesoreria_ver() to authenticated;

-- Se agrega por el correo de su cuenta (el tesorero no suele ser profesor).
create or replace function public.metropolitano_tesoreria_agregar(p_correo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v uuid;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma la lista de tesorería.' using errcode = '42501';
  end if;
  select u.id into v from auth.users u join public.profiles p on p.id = u.id
   where lower(u.email) = lower(btrim(coalesce(p_correo, ''))) limit 1;
  if v is null then
    raise exception 'No hay ninguna cuenta con ese correo: la persona tiene que crear su cuenta primero.' using errcode = 'P0002';
  end if;
  insert into public.metropolitano_tesoreria (persona_id, agregado_por) values (v, (select auth.uid()))
  on conflict (persona_id) do nothing;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_agregar(text) from public, anon;
grant execute on function public.metropolitano_tesoreria_agregar(text) to authenticated;

create or replace function public.metropolitano_tesoreria_quitar(p_persona uuid)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma la lista de tesorería.' using errcode = '42501';
  end if;
  delete from public.metropolitano_tesoreria where persona_id = p_persona;
  return not exists (select 1 from public.metropolitano_tesoreria t where t.persona_id = p_persona);
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_quitar(uuid) from public, anon;
grant execute on function public.metropolitano_tesoreria_quitar(uuid) to authenticated;

-- ---------------------------------------------------------------- 8. los archivos del pago
-- ¿Es este archivo un comprobante o un documento de exoneración del IVA de alguna inscripción?
create or replace function interno.metropolitano_archivo_de_pago(p_nombre text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (select 1 from public.metropolitano_inscripciones m
                  where m.comprobante = p_nombre or m.factura #>> '{exoneracion,documento}' = p_nombre);
$function$;
revoke execute on function interno.metropolitano_archivo_de_pago(text) from public, anon;
grant execute on function interno.metropolitano_archivo_de_pago(text) to authenticated;

create policy metropolitano_tesoreria_leer on storage.objects for select to authenticated
  using (bucket_id = 'metropolitano-2026' and (select interno.metropolitano_soy_tesoreria()) and interno.metropolitano_archivo_de_pago(name));
