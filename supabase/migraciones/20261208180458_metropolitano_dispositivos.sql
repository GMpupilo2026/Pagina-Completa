-- Metropolitano 2026: los celulares de la organización, con una sola función cada uno.
--
-- Pedido del dueño (8/12/2026): consiguió 17 celulares para el torneo y quiere
-- que cada uno haga SOLO lo que se le asigne (la guarda de dispositivos, la
-- acreditación, el portón del parqueo), y poder bloquearlos cuando él decida,
-- «como el modo concentración de la mesa del árbitro».
--
-- 1. LA CUENTA DEL CELULAR: metropolitano_dispositivos. Cada celular tiene su
--    propia cuenta (la crea la Edge Function metropolitano-dispositivos: un
--    usuario de alumno.ajedrez-integral.com, el dominio sin MX, con rol
--    'arbitro' para que no sea un alumno más de la Academia) y UNA función.
--    No está en metropolitano_equipo: no ve la checklist ni ninguna otra mesa.
-- 2. EL PERMISO: interno.metropolitano_dispositivo_puede(funcion) dice que sí
--    solo si la cuenta es un celular encendido (activo) con esa función Y la
--    sesión con que llama sigue viva en auth.sessions. Así, al desvincular un
--    celular (se borran sus sesiones) o al vincular otro en su lugar, el
--    aparato viejo queda afuera en el acto, aunque su token aún no venza.
--    interno.metropolitano_puede(funcion) junta las dos vías: la de siempre
--    (el equipo para la guarda y el portón; administración para la
--    acreditación) o el celular con esa función.
-- 3. LAS FUNCIONES DE SIEMPRE preguntan ahora metropolitano_puede(): las de
--    la guarda ('guarda'), las del portón ('porton'; anotar una entrada
--    también la acreditación, que tiene el botón «Entra con la placa»). El
--    cambio se hace en un bloque que reemplaza SOLO la línea del permiso de
--    cada una y se detiene si no la encuentra exactamente una vez: el resto de
--    cada función queda como estaba.
-- 4. LA ACREDITACIÓN EN UN CELULAR: la página leía metropolitano_inscripciones
--    entera (solo administración). Para el celular, metropolitano_
--    acreditacion_personas() da lo que se usa en la entrada y nada más (del
--    documento, solo los últimos 4; la fecha de nacimiento no: solo si es
--    menor; ni montos, ni contactos, ni comprobantes), y
--    metropolitano_acreditar_llegada() anota la llegada y devuelve solo eso
--    (la vieja metropolitano_acreditar devolvía la fila entera).
-- 5. EL BLOQUEO (bloqueado): lo enciende y lo apaga administración, por
--    celular o en todos. El celular lo lee cada pocos segundos
--    (metropolitano_dispositivo_yo, que además anota cuándo se vio por última
--    vez y cómo está el aparato) y, si tiene Fully Kiosk, lo bloquea o lo
--    desbloquea de verdad (fully.lockKiosk()/unlockKiosk()).
-- 6. VINCULAR: administración pide un código (metropolitano_dispositivo_
--    codigo: 15 minutos, una sola vez; en la base queda solo su sha256) y lo
--    muestra en QR; el celular lo canjea en la Edge Function, que llama a
--    metropolitano_dispositivo_canjear (solo service_role): borra las sesiones
--    viejas de esa cuenta y devuelve el correo para abrir la nueva.
--
-- Reparte accesos: lleva el trigger de la bitácora (solo las columnas que dan
-- o quitan algo; ni el pulso ni el código) y va en VIGILADAS.
--
-- Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. la tabla
create table public.metropolitano_dispositivos (
  id uuid primary key default gen_random_uuid(),
  numero int not null unique check (numero between 1 and 99),
  nombre text not null check (length(btrim(nombre)) between 2 and 60),
  funcion text not null check (funcion in ('guarda', 'acreditacion', 'porton')),
  persona_id uuid not null unique references auth.users (id) on delete cascade,
  activo boolean not null default true,
  bloqueado boolean not null default false,
  vinculo_hash text unique,
  vinculo_vence timestamptz,
  vinculado_en timestamptz,
  ultimo_uso timestamptz,
  aparato jsonb,
  creado_por uuid references auth.users (id) on delete set null,
  creado_en timestamptz not null default now()
);
comment on table public.metropolitano_dispositivos is
  'Los celulares de la organización del Metropolitano: una cuenta y una función cada uno. La escriben solo sus funciones y la Edge Function metropolitano-dispositivos.';

alter table public.metropolitano_dispositivos enable row level security;
revoke all on public.metropolitano_dispositivos from public, anon, authenticated;
-- Todo menos el hash del código de vinculación.
grant select (id, numero, nombre, funcion, persona_id, activo, bloqueado, vinculo_vence, vinculado_en, ultimo_uso, aparato, creado_por, creado_en)
  on public.metropolitano_dispositivos to authenticated;
create policy metropolitano_dispositivos_ver on public.metropolitano_dispositivos
  for select to authenticated using ((select public.soy_admin()));

create trigger auditar after insert or delete or update on public.metropolitano_dispositivos
  for each row execute function interno.auditar('numero', 'nombre', 'funcion', 'persona_id', 'activo', 'bloqueado', 'vinculado_en');

-- ---------------------------------------------------------------- 2. el permiso
create or replace function interno.metropolitano_dispositivo_puede(p_funcion text)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select exists (
    select 1 from public.metropolitano_dispositivos d
     where d.persona_id = (select auth.uid())
       and d.activo
       and d.funcion = p_funcion
       and exists (select 1 from auth.sessions s
                    where s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
                      and s.user_id = d.persona_id));
$function$;
revoke execute on function interno.metropolitano_dispositivo_puede(text) from public, anon;
grant execute on function interno.metropolitano_dispositivo_puede(text) to authenticated;

create or replace function interno.metropolitano_puede(p_funcion text)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select case when p_funcion = 'acreditacion' then coalesce((select public.soy_admin()), false)
              else coalesce((select interno.metropolitano_en_equipo()), false) end
      or coalesce((select interno.metropolitano_dispositivo_puede(p_funcion)), false);
$function$;
revoke execute on function interno.metropolitano_puede(text) from public, anon;
grant execute on function interno.metropolitano_puede(text) to authenticated;

-- ---------------------------------------------------------------- 3. las funciones de siempre
do $bloque$
declare
  v_viejo constant text := 'coalesce((select interno.metropolitano_en_equipo()), false)';
  r record;
  v_def text;
  v_veces int;
begin
  for r in select * from (values
      ('public.metropolitano_guarda_personas()'::regprocedure, 'coalesce((select interno.metropolitano_puede(''guarda'')), false)'),
      ('public.metropolitano_guarda_entregar(int, uuid, text, text, text)'::regprocedure, 'coalesce((select interno.metropolitano_puede(''guarda'')), false)'),
      ('public.metropolitano_guarda_devolver(uuid, text, text, text)'::regprocedure, 'coalesce((select interno.metropolitano_puede(''guarda'')), false)'),
      ('public.metropolitano_guarda_deshacer(uuid)'::regprocedure, 'coalesce((select interno.metropolitano_puede(''guarda'')), false)'),
      ('public.metropolitano_parqueo_lista()'::regprocedure, 'coalesce((select interno.metropolitano_puede(''porton'')), false)'),
      ('public.metropolitano_parqueo_entrada(text, date)'::regprocedure,
       '(coalesce((select interno.metropolitano_puede(''porton'')), false) or coalesce((select interno.metropolitano_dispositivo_puede(''acreditacion'')), false))')
    ) as t(f, nuevo)
  loop
    v_def := pg_get_functiondef(r.f);
    v_veces := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
    if v_veces <> 1 then
      raise exception '% lleva el permiso % veces (se esperaba 1): no se toca', r.f, v_veces;
    end if;
    execute replace(v_def, v_viejo, r.nuevo);
  end loop;
end;
$bloque$;

drop policy metropolitano_guarda_ver on public.metropolitano_guarda;
create policy metropolitano_guarda_ver on public.metropolitano_guarda
  for select to authenticated using ((select interno.metropolitano_puede('guarda')));

drop policy metropolitano_parqueo_entradas_ver on public.metropolitano_parqueo_entradas;
create policy metropolitano_parqueo_entradas_ver on public.metropolitano_parqueo_entradas
  for select to authenticated using ((select interno.metropolitano_puede('porton')) or (select interno.metropolitano_dispositivo_puede('acreditacion')));

-- ---------------------------------------------------------------- 4. la acreditación en un celular
create or replace function public.metropolitano_acreditacion_personas()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
begin
  if not coalesce((select interno.metropolitano_puede('acreditacion')), false) then
    raise exception 'Solo administración y el celular de la acreditación acreditan en la entrada.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'numero', m.numero, 'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide,
             'titulo', m.titulo, 'rol', m.rol, 'sexo', m.sexo, 'es_delegado', m.es_delegado, 'delegacion', m.delegacion,
             'torneos', m.torneos, 'pago_estado', m.pago_estado,
             'hospedaje', m.hospedaje, 'hospedaje_desde', m.hospedaje_desde, 'hospedaje_hasta', m.hospedaje_hasta,
             'acompanantes', m.acompanantes, 'acepta_hospedaje', m.acepta_hospedaje,
             'viaje', case when m.viaje is not null then jsonb_build_object('llegada', m.viaje ->> 'llegada', 'salida', m.viaje ->> 'salida') end,
             'parqueo', m.parqueo, 'placa', m.placa, 'placa2', m.placa2, 'parqueo_dias', to_jsonb(m.parqueo_dias),
             'menor', m.nacimiento is not null and m.nacimiento > date '2026-12-26' - interval '18 years',
             'responsable', case when m.nacimiento is not null and m.nacimiento > date '2026-12-26' - interval '18 years'
                                 then jsonb_build_object('nombre', m.responsable ->> 'nombre', 'telefono', m.responsable ->> 'telefono') end,
             'condicion', m.condicion, 'accesibilidad', m.accesibilidad,
             'documento4', nullif(right(regexp_replace(coalesce(m.documento, ''), '[^A-Za-z0-9]', '', 'g'), 4), ''),
             'acreditado_en', m.acreditado_en)
           order by m.numero)
      from public.metropolitano_inscripciones m
     where m.estado = 'activa'), '[]'::jsonb);
end;
$function$;
revoke execute on function public.metropolitano_acreditacion_personas() from public, anon;
grant execute on function public.metropolitano_acreditacion_personas() to authenticated;

create or replace function public.metropolitano_acreditar_llegada(p_id uuid, p_llego boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_en timestamptz;
begin
  if not coalesce((select interno.metropolitano_puede('acreditacion')), false) then
    raise exception 'Solo administración y el celular de la acreditación acreditan en la entrada.' using errcode = '42501';
  end if;
  update public.metropolitano_inscripciones
     set acreditado_en = case when p_llego then coalesce(acreditado_en, now()) end,
         acreditado_por = case when p_llego then coalesce(acreditado_por, auth.uid()) end
   where id = p_id and estado = 'activa';
  if not found then
    raise exception 'No existe esa inscripción, o está anulada.';
  end if;
  -- Se vuelve a leer: lo que quedó, no lo pedido.
  select acreditado_en into v_en from public.metropolitano_inscripciones where id = p_id;
  return jsonb_build_object('id', p_id, 'acreditado_en', v_en);
end;
$function$;
revoke execute on function public.metropolitano_acreditar_llegada(uuid, boolean) from public, anon;
grant execute on function public.metropolitano_acreditar_llegada(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- 5. administración
create or replace function public.metropolitano_dispositivo_cambiar(p_id uuid, p_nombre text, p_funcion text, p_activo boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_fila public.metropolitano_dispositivos;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración maneja los celulares de la organización.' using errcode = '42501';
  end if;
  if length(v_nombre) < 2 or length(v_nombre) > 60 then
    return jsonb_build_object('ok', false, 'error', 'Escribe el nombre del celular (de 2 a 60 letras).');
  end if;
  if p_funcion is null or p_funcion not in ('guarda', 'acreditacion', 'porton') then
    return jsonb_build_object('ok', false, 'error', 'Elige qué hace el celular.');
  end if;
  update public.metropolitano_dispositivos
     set nombre = v_nombre, funcion = p_funcion, activo = coalesce(p_activo, activo)
   where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ese celular ya no existe.');
  end if;
  select * into v_fila from public.metropolitano_dispositivos where id = p_id;
  return jsonb_build_object('ok', true, 'fila', to_jsonb(v_fila) - 'vinculo_hash');
end;
$function$;
revoke execute on function public.metropolitano_dispositivo_cambiar(uuid, text, text, boolean) from public, anon;
grant execute on function public.metropolitano_dispositivo_cambiar(uuid, text, text, boolean) to authenticated;

-- p_ids nulo = todos los celulares.
create or replace function public.metropolitano_dispositivo_bloquear(p_ids uuid[], p_bloqueado boolean)
returns int
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración bloquea los celulares de la organización.' using errcode = '42501';
  end if;
  if p_bloqueado is null then
    raise exception 'Falta decir si se bloquea o se desbloquea.';
  end if;
  update public.metropolitano_dispositivos
     set bloqueado = p_bloqueado
   where (p_ids is null or id = any (p_ids)) and bloqueado is distinct from p_bloqueado;
  get diagnostics v = row_count;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_dispositivo_bloquear(uuid[], boolean) from public, anon;
grant execute on function public.metropolitano_dispositivo_bloquear(uuid[], boolean) to authenticated;

-- El código para vincular: 15 minutos, una sola vez. En la base queda su sha256.
create or replace function public.metropolitano_dispositivo_codigo(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_codigo text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_vence timestamptz := now() + interval '15 minutes';
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración vincula los celulares de la organización.' using errcode = '42501';
  end if;
  update public.metropolitano_dispositivos
     set vinculo_hash = encode(sha256(convert_to(v_codigo, 'UTF8')), 'hex'), vinculo_vence = v_vence
   where id = p_id and activo;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ese celular no existe o está apagado: enciéndelo antes de vincularlo.');
  end if;
  return jsonb_build_object('ok', true, 'codigo', v_codigo, 'vence', v_vence);
end;
$function$;
revoke execute on function public.metropolitano_dispositivo_codigo(uuid) from public, anon;
grant execute on function public.metropolitano_dispositivo_codigo(uuid) to authenticated;

-- Desvincular: se borran las sesiones de la cuenta del celular. El aparato que la
-- tenía abierta queda afuera en el acto (metropolitano_dispositivo_puede mira la sesión).
create or replace function public.metropolitano_dispositivo_desvincular(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_persona uuid;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración desvincula los celulares de la organización.' using errcode = '42501';
  end if;
  update public.metropolitano_dispositivos
     set vinculado_en = null, vinculo_hash = null, vinculo_vence = null
   where id = p_id
  returning persona_id into v_persona;
  if v_persona is null then
    return jsonb_build_object('ok', false, 'error', 'Ese celular ya no existe.');
  end if;
  delete from auth.sessions where user_id = v_persona;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_dispositivo_desvincular(uuid) from public, anon;
grant execute on function public.metropolitano_dispositivo_desvincular(uuid) to authenticated;

-- ---------------------------------------------------------------- 6. el celular
-- Lo llama el celular cada pocos segundos: qué hace, si está encendido y si está
-- bloqueado. Anota cuándo se vio (a lo sumo cada 15 s) y cómo está el aparato.
-- A una cuenta que no es de un celular le contesta null.
create or replace function public.metropolitano_dispositivo_yo(p_aparato jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v public.metropolitano_dispositivos;
  v_sesion boolean;
begin
  select * into v from public.metropolitano_dispositivos where persona_id = (select auth.uid());
  if not found then
    return null;
  end if;
  v_sesion := exists (select 1 from auth.sessions s
                       where s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid and s.user_id = v.persona_id);
  if v_sesion and (v.ultimo_uso is null or v.ultimo_uso < now() - interval '15 seconds') then
    update public.metropolitano_dispositivos
       set ultimo_uso = now(),
           aparato = case when p_aparato is not null and jsonb_typeof(p_aparato) = 'object' and length(p_aparato::text) <= 1000
                          then p_aparato else aparato end
     where id = v.id;
  end if;
  return jsonb_build_object('numero', v.numero, 'nombre', v.nombre, 'funcion', v.funcion,
                            'activo', v.activo and v_sesion, 'bloqueado', v.bloqueado, 'sesion', v_sesion);
end;
$function$;
revoke execute on function public.metropolitano_dispositivo_yo(jsonb) from public, anon;
grant execute on function public.metropolitano_dispositivo_yo(jsonb) to authenticated;

-- Canjear el código (solo la Edge Function, con la clave de servicio).
create or replace function public.metropolitano_dispositivo_canjear(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v public.metropolitano_dispositivos;
  v_correo text;
begin
  if coalesce(p_codigo, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'Ese código no es de un celular de la organización.');
  end if;
  select * into v from public.metropolitano_dispositivos
   where vinculo_hash = encode(sha256(convert_to(p_codigo, 'UTF8')), 'hex')
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ese código ya se usó o no existe: pide otro en «Celulares de la organización».');
  end if;
  if v.vinculo_vence < now() then
    update public.metropolitano_dispositivos set vinculo_hash = null, vinculo_vence = null where id = v.id;
    return jsonb_build_object('ok', false, 'error', 'Ese código venció (dura 15 minutos): pide otro en «Celulares de la organización».');
  end if;
  if not v.activo then
    return jsonb_build_object('ok', false, 'error', 'Ese celular está apagado: enciéndelo antes de vincularlo.');
  end if;
  update public.metropolitano_dispositivos
     set vinculo_hash = null, vinculo_vence = null, vinculado_en = now(), ultimo_uso = null, aparato = null
   where id = v.id;
  -- El aparato anterior (si había) queda afuera: su sesión deja de existir.
  delete from auth.sessions where user_id = v.persona_id;
  select email into v_correo from auth.users where id = v.persona_id;
  return jsonb_build_object('ok', true, 'correo', v_correo, 'numero', v.numero, 'funcion', v.funcion);
end;
$function$;
revoke execute on function public.metropolitano_dispositivo_canjear(text) from public, anon, authenticated;
grant execute on function public.metropolitano_dispositivo_canjear(text) to service_role;
