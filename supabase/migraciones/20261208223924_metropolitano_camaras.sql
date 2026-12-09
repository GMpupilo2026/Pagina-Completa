-- Metropolitano 2026: los celulares como cámaras y la transmisión del torneo.
--
-- Pedido del dueño (8/12/2026): «usar celulares como cámaras, transmitir lo
-- que pasa dentro del torneo y tirar la señal a una página de la
-- organización». Eligió las dos cosas: una sala de control para la
-- organización con todas las cámaras, y una al aire para el público, con el
-- retraso que la organización elija (puede ser 0) para que nadie le pase
-- jugadas a un jugador desde afuera mirando un tablero.
--
-- 1. LA FUNCIÓN «camara»: un celular de la organización más
--    (metropolitano_dispositivos) que solo manda su video a la sala de
--    LiveKit de las cámaras. Se suma a la lista de funciones de la tabla y
--    de metropolitano_dispositivo_cambiar() (el bloque reemplaza SOLO esa
--    línea y se detiene si no la encuentra exactamente una vez).
-- 2. QUIÉN ES QUIÉN: metropolitano_camaras_quien() le dice a la Edge
--    Function metropolitano-camaras, con el token de quien pide, si es una
--    cámara (un celular encendido con esa función y la sesión viva),
--    administración (decide qué sale al aire y con cuánto retraso) o del
--    equipo de la organización (solo mira la sala de control).
-- 3. LO QUE ESTÁ AL AIRE: metropolitano_transmision (una sola fila: qué
--    cámara y con cuánto retraso) y metropolitano_transmision_tramos (cada
--    vez que se pone una cámara al aire, LiveKit graba en Cloudflare R2 en
--    una carpeta nueva: un tramo). Nadie tiene política de escritura: las
--    escribe metropolitano_transmision_poner() (solo administración), que la
--    Edge Function llama con el token de quien pide después de arrancar la
--    grabación en LiveKit. Así la bitácora sabe quién puso qué al aire.
-- 4. LO PÚBLICO: metropolitano_transmision_publica() la puede llamar
--    cualquiera (la llama el worker, sin sesión): el retraso y los tramos que
--    todavía pueden verse. NO dice nada de los celulares. Quien recorta lo
--    que se ve según el retraso es el worker (worker-en-vivo.js), que es el
--    único que puede leer la cubeta de R2: el navegador nunca recibe un
--    pedazo de video más nuevo de lo que el retraso deja.
--
-- Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. la función «camara»
alter table public.metropolitano_dispositivos drop constraint metropolitano_dispositivos_funcion_check;
alter table public.metropolitano_dispositivos add constraint metropolitano_dispositivos_funcion_check
  check (funcion in ('guarda', 'acreditacion', 'porton', 'camara'));

do $bloque$
declare
  v_viejo constant text := 'p_funcion not in (''guarda'', ''acreditacion'', ''porton'')';
  v_nuevo constant text := 'p_funcion not in (''guarda'', ''acreditacion'', ''porton'', ''camara'')';
  v_def text := pg_get_functiondef('public.metropolitano_dispositivo_cambiar(uuid, text, text, boolean)'::regprocedure);
  v_veces int;
begin
  v_veces := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
  if v_veces <> 1 then
    raise exception 'metropolitano_dispositivo_cambiar lleva la lista % veces (se esperaba 1): no se toca', v_veces;
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end;
$bloque$;

-- ---------------------------------------------------------------- 2. quién es quién
create or replace function public.metropolitano_camaras_quien()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v public.metropolitano_dispositivos;
begin
  if coalesce((select interno.metropolitano_dispositivo_puede('camara')), false) then
    select * into v from public.metropolitano_dispositivos where persona_id = (select auth.uid());
    return jsonb_build_object('rol', 'camara', 'yo', (select auth.uid()), 'id', v.id, 'numero', v.numero, 'nombre', v.nombre);
  end if;
  if coalesce((select public.soy_admin()), false) then
    return jsonb_build_object('rol', 'organiza', 'yo', (select auth.uid()));
  end if;
  if coalesce((select interno.metropolitano_en_equipo()), false) then
    return jsonb_build_object('rol', 'mira', 'yo', (select auth.uid()));
  end if;
  return null;
end;
$function$;
revoke execute on function public.metropolitano_camaras_quien() from public, anon;
grant execute on function public.metropolitano_camaras_quien() to authenticated;

-- ---------------------------------------------------------------- 3. lo que está al aire
create table public.metropolitano_transmision (
  id boolean primary key default true check (id),
  camara uuid references public.metropolitano_dispositivos (id) on delete set null,
  retraso_s int not null default 900 check (retraso_s between 0 and 3600),
  egress_id text,
  cambiado_por uuid references auth.users (id) on delete set null,
  cambiado_en timestamptz
);
comment on table public.metropolitano_transmision is
  'Lo que la transmisión pública del Metropolitano tiene al aire (una sola fila): qué cámara y con cuánto retraso. La escribe solo la Edge Function metropolitano-camaras.';
insert into public.metropolitano_transmision (id) values (true);

alter table public.metropolitano_transmision enable row level security;
revoke all on public.metropolitano_transmision from public, anon, authenticated;
grant select (id, camara, retraso_s, cambiado_en) on public.metropolitano_transmision to authenticated;
create policy metropolitano_transmision_ver on public.metropolitano_transmision
  for select to authenticated using ((select interno.metropolitano_en_equipo()));

create trigger auditar after update on public.metropolitano_transmision
  for each row execute function interno.auditar('camara', 'retraso_s');

create table public.metropolitano_transmision_tramos (
  id bigint generated always as identity primary key,
  camara uuid references public.metropolitano_dispositivos (id) on delete set null,
  numero int,
  prefijo text not null unique check (prefijo ~ '^metropolitano/[a-z0-9-]{8,80}$'),
  egress_id text,
  empezo timestamptz not null default now(),
  termino timestamptz
);
comment on table public.metropolitano_transmision_tramos is
  'Cada vez que una cámara sale al aire, LiveKit graba en una carpeta nueva de R2 (prefijo). El worker arma la transmisión pública con los tramos, según el retraso.';
create index metropolitano_transmision_tramos_empezo on public.metropolitano_transmision_tramos (empezo desc);

alter table public.metropolitano_transmision_tramos enable row level security;
revoke all on public.metropolitano_transmision_tramos from public, anon, authenticated;
grant select (id, camara, numero, empezo, termino) on public.metropolitano_transmision_tramos to authenticated;
create policy metropolitano_transmision_tramos_ver on public.metropolitano_transmision_tramos
  for select to authenticated using ((select interno.metropolitano_en_equipo()));

-- Poner una cámara al aire (o ninguna, con p_camara nulo) y el retraso.
-- Cierra el tramo que estaba abierto y, si hay cámara, abre uno con la carpeta
-- donde LiveKit ya está grabando. Con p_solo_retraso cambia solo el retraso y
-- no toca los tramos.
create or replace function public.metropolitano_transmision_poner(
  p_camara uuid, p_retraso_s int, p_prefijo text default null, p_egress text default null, p_solo_retraso boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_numero int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide qué sale al aire.' using errcode = '42501';
  end if;
  if p_retraso_s is null or p_retraso_s < 0 or p_retraso_s > 3600 then
    return jsonb_build_object('ok', false, 'error', 'El retraso va de 0 a 60 minutos.');
  end if;
  if coalesce(p_solo_retraso, false) then
    update public.metropolitano_transmision
       set retraso_s = p_retraso_s, cambiado_por = (select auth.uid()), cambiado_en = now()
     where id;
    return jsonb_build_object('ok', true);
  end if;
  if p_camara is not null then
    select numero into v_numero from public.metropolitano_dispositivos where id = p_camara and funcion = 'camara';
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Ese celular no es una cámara.');
    end if;
    if p_prefijo is null or p_prefijo !~ '^metropolitano/[a-z0-9-]{8,80}$' then
      return jsonb_build_object('ok', false, 'error', 'Falta la carpeta de la grabación.');
    end if;
  end if;
  update public.metropolitano_transmision_tramos set termino = now() where termino is null;
  if p_camara is not null then
    insert into public.metropolitano_transmision_tramos (camara, numero, prefijo, egress_id)
    values (p_camara, v_numero, p_prefijo, p_egress);
  end if;
  update public.metropolitano_transmision
     set camara = p_camara, retraso_s = p_retraso_s, egress_id = p_egress,
         cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean) from public, anon;
grant execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------- 4. lo público
-- El retraso y los tramos que todavía pueden verse: los que siguen al aire o
-- terminaron hace menos que el retraso (más dos minutos, para que el
-- reproductor no se quede sin el último pedazo justo al cambiar de cámara).
create or replace function public.metropolitano_transmision_publica()
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'retraso_s', t.retraso_s,
    'al_aire', t.camara is not null,
    'tramos', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'prefijo', x.prefijo, 'empezo', x.empezo, 'termino', x.termino) order by x.empezo)
        from public.metropolitano_transmision_tramos x
       where x.termino is null or x.termino > now() - make_interval(secs => t.retraso_s + 120)), '[]'::jsonb))
    from public.metropolitano_transmision t;
$function$;
revoke execute on function public.metropolitano_transmision_publica() from public;
grant execute on function public.metropolitano_transmision_publica() to anon, authenticated;
