-- Metropolitano 2026: un envío puede tener varios comprobantes.
--
-- Pedido del dueño (29/11/2026): «que se puedan agregar varios comprobantes»
-- en la página de tesorería (un pago en dos depósitos, el comprobante del
-- banco y la captura del SINPE, un segundo pago para completar el monto), y
-- también en la lista de inscritos de administración («por si pagan por
-- separado»). Las dos páginas usan js/metropolitano-comprobante.js.
--
-- 1. Columna comprobantes_extra (jsonb, lista de {ruta, por, en}): los que se
--    agregan después del primero. El primero sigue en `comprobante` (lo que
--    mandó la persona o el primero que se adjuntó a mano), así que todo lo que
--    ya lee esa columna (el formulario, la página de la inscripción, la
--    auditoría) no cambia. Cada extra guarda quién lo agregó y cuándo.
-- 2. metropolitano_tesoreria_comprobante(p_id, p_ruta, p_reemplazar): sin
--    comprobante, el archivo pasa a ser el comprobante (como antes); con uno ya
--    puesto, se AGREGA a la lista (tesorería puede); reemplazar el primero
--    sigue siendo solo de administración (p_reemplazar = true). Hasta 10
--    extras por envío. Se pone en todo el envío.
-- 3. metropolitano_tesoreria_comprobante_quitar(p_id, p_ruta): saca un extra
--    del envío. Lo puede quitar quien lo agregó o administración; el primero
--    no se quita. El archivo queda en el bucket (solo administración lo sigue
--    leyendo: deja de ser un archivo de pago para tesorería).
-- 4. interno.metropolitano_archivo_de_pago() reconoce también los extras, para
--    que tesorería los pueda bajar (política metropolitano_tesoreria_leer).
-- 5. La auditoría anota también los cambios de comprobantes_extra.
-- 6. metropolitano_tesoreria_pagos() devuelve los extras con el nombre de
--    quien los agregó.
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. columna
alter table public.metropolitano_inscripciones
  add column comprobantes_extra jsonb not null default '[]'::jsonb
    constraint metropolitano_comprobantes_extra_lista check (jsonb_typeof(comprobantes_extra) = 'array');

-- ---------------------------------------------------------------- 2. adjuntar o agregar
drop function public.metropolitano_tesoreria_comprobante(uuid, text);

create function public.metropolitano_tesoreria_comprobante(p_id uuid, p_ruta text, p_reemplazar boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_grupo uuid;
  v_tiene boolean;
  v_extras int;
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería adjunta comprobantes del Metropolitano.' using errcode = '42501';
  end if;
  if coalesce(p_ruta, '') !~ '^comprobante/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$' then
    raise exception 'El comprobante tiene que ser una foto o un PDF.';
  end if;
  if not exists (select 1 from storage.objects o
                  where o.bucket_id = 'metropolitano-2026' and o.name = p_ruta
                    and o.owner_id = (select auth.uid())::text) then
    raise exception 'No encontré el archivo subido. Intenta de nuevo.';
  end if;
  if exists (select 1 from public.metropolitano_inscripciones m
              where m.comprobante = p_ruta or m.comprobantes_extra @> jsonb_build_array(jsonb_build_object('ruta', p_ruta))) then
    raise exception 'Ese archivo ya es un comprobante de una inscripción.';
  end if;
  select m.grupo into v_grupo from public.metropolitano_inscripciones m where m.id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  select bool_or(m.comprobante is not null), max(jsonb_array_length(m.comprobantes_extra)) into v_tiene, v_extras
    from public.metropolitano_inscripciones m
   where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);

  if not v_tiene or coalesce(p_reemplazar, false) then
    -- El primero (o cambiarlo): reemplazar la prueba de un pago es de administración.
    if v_tiene and not coalesce((select public.soy_admin()), false) then
      raise exception 'Solo administración cambia el comprobante de un envío; tesorería puede agregar otro.' using errcode = '42501';
    end if;
    update public.metropolitano_inscripciones m
       set comprobante = p_ruta,
           comprobante_a_mano_por = (select auth.uid()),
           comprobante_a_mano_en = now()
     where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  else
    if coalesce(v_extras, 0) >= 10 then
      raise exception 'Este envío ya tiene 11 comprobantes: no se pueden agregar más.';
    end if;
    update public.metropolitano_inscripciones m
       set comprobantes_extra = m.comprobantes_extra
             || jsonb_build_array(jsonb_build_object('ruta', p_ruta, 'por', (select auth.uid()), 'en', now()))
     where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  end if;

  return (select jsonb_agg(jsonb_build_object('id', m.id, 'comprobante', m.comprobante, 'comprobante_a_mano_en', m.comprobante_a_mano_en,
            'comprobante_a_mano_por', (select coalesce(nullif(trim(p.full_name), ''), 'Sin nombre') from public.profiles p where p.id = m.comprobante_a_mano_por),
            'comprobantes_extra', interno.metropolitano_comprobantes_extra(m.comprobantes_extra)))
            from public.metropolitano_inscripciones m where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo));
end;
$function$;

-- Los extras con el nombre de quien los agregó (para la tarjeta).
create function interno.metropolitano_comprobantes_extra(p jsonb)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(jsonb_agg(e || jsonb_build_object('por_nombre',
           (select coalesce(nullif(trim(pr.full_name), ''), 'Sin nombre') from public.profiles pr where pr.id::text = e->>'por'))
           order by o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p, '[]'::jsonb)) with ordinality as x(e, o);
$function$;
revoke execute on function interno.metropolitano_comprobantes_extra(jsonb) from public, anon, authenticated;

revoke execute on function public.metropolitano_tesoreria_comprobante(uuid, text, boolean) from public, anon;
grant execute on function public.metropolitano_tesoreria_comprobante(uuid, text, boolean) to authenticated;

-- ---------------------------------------------------------------- 3. quitar un extra
create function public.metropolitano_tesoreria_comprobante_quitar(p_id uuid, p_ruta text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_grupo uuid;
  v_por text;
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería quita comprobantes del Metropolitano.' using errcode = '42501';
  end if;
  select m.grupo into v_grupo from public.metropolitano_inscripciones m where m.id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  select e->>'por' into v_por
    from public.metropolitano_inscripciones m, jsonb_array_elements(m.comprobantes_extra) e
   where (m.id = p_id or (v_grupo is not null and m.grupo = v_grupo)) and e->>'ruta' = p_ruta
   limit 1;
  if not found then
    raise exception 'Ese archivo no es un comprobante agregado de este envío (el primero no se quita).';
  end if;
  if not coalesce(v_por = (select auth.uid())::text or (select public.soy_admin()), false) then
    raise exception 'Solo quien lo agregó o administración quita ese comprobante.' using errcode = '42501';
  end if;
  update public.metropolitano_inscripciones m
     set comprobantes_extra = coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(m.comprobantes_extra) with ordinality as x(e, o)
                                         where e->>'ruta' <> p_ruta), '[]'::jsonb)
   where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  return (select jsonb_agg(jsonb_build_object('id', m.id, 'comprobantes_extra', interno.metropolitano_comprobantes_extra(m.comprobantes_extra)))
            from public.metropolitano_inscripciones m where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo));
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_comprobante_quitar(uuid, text) from public, anon;
grant execute on function public.metropolitano_tesoreria_comprobante_quitar(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 4. tesorería los puede bajar
create or replace function interno.metropolitano_archivo_de_pago(p_nombre text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (select 1 from public.metropolitano_inscripciones m
                  where m.comprobante = p_nombre or m.factura #>> '{exoneracion,documento}' = p_nombre
                     or m.comprobantes_extra @> jsonb_build_array(jsonb_build_object('ruta', p_nombre)));
$function$;

-- ---------------------------------------------------------------- 5. auditoría
drop trigger auditar on public.metropolitano_inscripciones;
create trigger auditar after insert or delete or update on public.metropolitano_inscripciones
  for each row execute function interno.auditar('pago_estado', 'estado', 'monto_usd', 'torneos', 'rol', 'grupo', 'comprobante', 'comprobantes_extra');

-- ---------------------------------------------------------------- 6. lo que ve tesorería
do $migracion$
declare
  f constant text := 'public.metropolitano_tesoreria_pagos()';
  a constant text := $a$'comprobante_a_mano_en', m.comprobante_a_mano_en,$a$;
  b constant text := $a$'comprobante_a_mano_en', m.comprobante_a_mano_en,
        'comprobantes_extra', interno.metropolitano_comprobantes_extra(m.comprobantes_extra),$a$;
  d text := pg_get_functiondef(f::regprocedure);
begin
  if position(a in d) = 0 then
    raise exception 'No encontré en % el texto «%»', f, a;
  end if;
  execute replace(d, a, b);
end
$migracion$;
