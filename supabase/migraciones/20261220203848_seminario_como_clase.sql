-- La sala de seminario de arbitraje, como una clase de verdad.
--
-- La pidió el dueño (20/12/2026): que la pregunta salga superpuesta y que el
-- instructor decida si se puede cambiar la respuesta («lo ideal es que no»);
-- que pueda poner la presentación a los estudiantes sin distracciones; que
-- levanten la mano; y que se puedan traer los casos y las prácticas del Aula
-- de Arbitraje para que los resuelvan ahí mismo.
--
-- 1. `seminario_salas.puede_cambiar`: lo fija cada lanzamiento y lo cumple la
--    BASE (seminario_responder), no la página. Nace en falso.
-- 2. `seminario_salas.solucion`: lo que se enseña al mostrar la respuesta (la
--    explicación y, en un caso de cálculo, los valores). Nula mientras se
--    contesta, igual que `correcta`: la solución nunca viaja antes.
-- 3. Un caso de cálculo (reloj, desempates, norma) no tiene opciones sino
--    `campos`: la respuesta va en `seminario_respuestas.datos`.
-- 4. `seminario_manos`: la mano y la palabra. Tabla aparte de
--    seminario_participantes para no llenar la bitácora con cada mano. Va en
--    Realtime con su política restrictiva de dos pasos.
-- 5. `sin_distracciones`: la página del estudiante ocupa toda la pantalla.
-- 6. «Salir de la clase»: el estado 'salio', que puede volver a pedir.
--
-- seminario_preguntar y seminario_revelar quedan para las páginas que ya
-- estaban abiertas al publicar esto, con lo que hacían antes.
-- Ver «La sala de seminario de arbitraje» en docs/decisiones/permisos-y-roles.md.

alter table public.seminario_salas
  add column sin_distracciones boolean not null default true,
  add column puede_cambiar boolean not null default false,
  add column solucion jsonb;

alter table public.seminario_respuestas
  alter column opcion drop not null,
  add column datos jsonb,
  add constraint seminario_respuestas_algo check (num_nonnulls(opcion, datos) = 1);

alter table public.seminario_participantes drop constraint seminario_participantes_estado_check;
alter table public.seminario_participantes add constraint seminario_participantes_estado_check
  check (estado in ('esperando', 'admitido', 'rechazado', 'sacado', 'salio'));

create table public.seminario_manos (
  sala_id uuid not null references public.seminario_salas(id) on delete cascade,
  arbitro_id uuid not null references public.profiles(id) on delete cascade,
  levantada_en timestamptz,
  palabra_en timestamptz,
  primary key (sala_id, arbitro_id)
);
comment on table public.seminario_manos is
  'La mano levantada y la palabra de cada admitido en una sala de seminario. La escriben solo seminario_mano y seminario_palabra.';
create index seminario_manos_arbitro_idx on public.seminario_manos (arbitro_id);
alter table public.seminario_manos enable row level security;
revoke all on public.seminario_manos from public, anon, authenticated;
grant select on public.seminario_manos to authenticated;
create policy seminario_manos_ver on public.seminario_manos
  for select to authenticated
  using (arbitro_id = (select auth.uid())
         or (select public.soy_admin())
         or sala_id in (select interno.seminario_mis_salas()));
create policy verificacion_en_dos_pasos on public.seminario_manos as restrictive for all to authenticated
  using ((select interno.verificacion_al_dia())) with check ((select interno.verificacion_al_dia()));
alter publication supabase_realtime add table public.seminario_manos;

-- ---------------------------------------------------------------- el instructor
create or replace function public.seminario_lanzar(p_sala uuid, p_pregunta_id text, p_pregunta jsonb,
                                                   p_segundos integer, p_puede_cambiar boolean default false)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_ops integer := case when jsonb_typeof(p_pregunta->'opciones') = 'array' then jsonb_array_length(p_pregunta->'opciones') else 0 end;
  v_campos integer := case when jsonb_typeof(p_pregunta->'campos') = 'array' then jsonb_array_length(p_pregunta->'campos') else 0 end;
begin
  perform interno.seminario_mia_abierta(p_sala);
  if char_length(coalesce(p_pregunta->>'texto', '')) not between 1 and 1000
     or char_length(coalesce(p_pregunta_id, '')) not between 1 and 80 then
    raise exception 'Falta el texto de la pregunta.';
  end if;
  if not ((v_campos = 0 and v_ops between 2 and 6) or (v_ops = 0 and v_campos between 1 and 60)) then
    raise exception 'Una pregunta lleva de 2 a 6 opciones, o los campos para contestar.';
  end if;
  if char_length(p_pregunta::text) > 40000 then raise exception 'Ese ejercicio es demasiado largo.'; end if;
  -- La respuesta nunca viaja con la pregunta: la ven todos los admitidos.
  if p_pregunta ?| array['correcta', 'solucion', 'buena'] then
    raise exception 'La pregunta no puede llevar la respuesta.';
  end if;
  update public.seminario_salas
     set pregunta_id = p_pregunta_id,
         pregunta = p_pregunta,
         pregunta_hasta = now() + make_interval(secs => greatest(10, least(3600, coalesce(p_segundos, 45)))),
         correcta = null,
         solucion = null,
         puede_cambiar = coalesce(p_puede_cambiar, false),
         actualizada_en = now()
   where id = p_sala;
  -- La misma pregunta lanzada de nuevo empieza de cero.
  delete from public.seminario_respuestas where sala_id = p_sala and pregunta_id = p_pregunta_id;
end;
$function$;

create or replace function public.seminario_preguntar(p_sala uuid, p_pregunta_id text, p_texto text,
                                                      p_opciones text[], p_segundos integer)
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
  select public.seminario_lanzar(p_sala, p_pregunta_id,
    jsonb_build_object('texto', p_texto, 'opciones', to_jsonb(p_opciones)), p_segundos, true);
$function$;

-- Muestra la respuesta: la opción buena o los valores, con su explicación.
-- Desde acá ya no se contesta.
create or replace function public.seminario_resolver(p_sala uuid, p_correcta integer, p_solucion jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_preg jsonb;
begin
  perform interno.seminario_mia_abierta(p_sala);
  select pregunta into v_preg from public.seminario_salas where id = p_sala;
  if v_preg is null then raise exception 'No hay ninguna pregunta en curso.'; end if;
  if v_preg ? 'campos' then
    if p_correcta is not null or jsonb_typeof(p_solucion) is distinct from 'object' then raise exception 'Falta la solución.'; end if;
  elsif p_correcta is null or p_correcta < 0 or p_correcta >= jsonb_array_length(v_preg->'opciones') then
    raise exception 'Opción no válida.';
  end if;
  if char_length(coalesce(p_solucion::text, '')) > 40000 then raise exception 'Esa solución es demasiado larga.'; end if;
  update public.seminario_salas
     set correcta = p_correcta, solucion = coalesce(p_solucion, '{}'::jsonb),
         pregunta_hasta = least(pregunta_hasta, now()), actualizada_en = now()
   where id = p_sala;
end;
$function$;

create or replace function public.seminario_quitar_pregunta(p_sala uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform interno.seminario_mia_abierta(p_sala);
  update public.seminario_salas
     set pregunta_id = null, pregunta = null, pregunta_hasta = null, correcta = null, solucion = null, actualizada_en = now()
   where id = p_sala;
end;
$function$;

create or replace function public.seminario_enfoque(p_sala uuid, p_activo boolean)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform interno.seminario_mia_abierta(p_sala);
  update public.seminario_salas set sin_distracciones = coalesce(p_activo, false), actualizada_en = now()
   where id = p_sala;
end;
$function$;

-- Da la palabra (solo una persona la tiene a la vez), la quita o baja la mano.
create or replace function public.seminario_palabra(p_sala uuid, p_arbitro uuid, p_accion text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform interno.seminario_mia_abierta(p_sala);
  if p_accion is null or p_accion not in ('dar', 'quitar') then raise exception 'Acción no válida.'; end if;
  if not coalesce(exists (select 1 from public.seminario_participantes p
                           where p.sala_id = p_sala and p.arbitro_id = p_arbitro and p.estado = 'admitido'), false) then
    raise exception 'Esa persona no está en tu sala.';
  end if;
  if p_accion = 'dar' then
    update public.seminario_manos set palabra_en = null
     where sala_id = p_sala and arbitro_id <> p_arbitro and palabra_en is not null;
  end if;
  insert into public.seminario_manos (sala_id, arbitro_id, levantada_en, palabra_en)
  values (p_sala, p_arbitro, null, case when p_accion = 'dar' then now() end)
  on conflict (sala_id, arbitro_id) do update set levantada_en = null, palabra_en = excluded.palabra_en;
  update public.seminario_salas set actualizada_en = now() where id = p_sala;
end;
$function$;

-- Quien sale o es sacado deja la mano abajo.
create or replace function public.seminario_decidir(p_sala uuid, p_arbitro uuid, p_estado text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform interno.seminario_mia_abierta(p_sala);
  if p_estado is null or p_estado not in ('admitido', 'rechazado', 'sacado') then
    raise exception 'Estado no válido.';
  end if;
  update public.seminario_participantes
     set estado = p_estado, decidido_en = now(), decidido_por = (select auth.uid())
   where sala_id = p_sala and arbitro_id = p_arbitro
     -- Admitir solo a quien está esperando: quien salió tiene que volver a pedir.
     and (p_estado <> 'admitido' or estado <> 'salio');
  if not found then raise exception 'Esa persona no pidió entrar a tu sala.'; end if;
  if p_estado <> 'admitido' then
    delete from public.seminario_manos where sala_id = p_sala and arbitro_id = p_arbitro;
  end if;
  update public.seminario_salas set actualizada_en = now() where id = p_sala;
end;
$function$;

drop function public.seminario_respuestas_de(uuid, text);
create function public.seminario_respuestas_de(p_sala uuid, p_pregunta_id text)
 returns table (arbitro_id uuid, nombre text, opcion smallint, datos jsonb, respondida_en timestamptz)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select r.arbitro_id, coalesce(nullif(btrim(pr.full_name), ''), 'Árbitro sin nombre'), r.opcion, r.datos, r.respondida_en
    from public.seminario_respuestas r
    join public.profiles pr on pr.id = r.arbitro_id
    join public.seminario_salas s on s.id = r.sala_id
   where r.sala_id = p_sala and r.pregunta_id = p_pregunta_id
     and coalesce(s.instructor_id = (select auth.uid()) or public.soy_admin(), false)
   order by r.respondida_en;
$function$;

-- ---------------------------------------------------------------- el árbitro
-- Guarda la respuesta. Si el instructor no dejó cambiar, la primera es la que vale.
create or replace function interno.seminario_guardar_respuesta(p_sala uuid, p_pregunta_id text, p_opcion integer, p_datos jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare s public.seminario_salas;
begin
  if not coalesce(p_sala in (select interno.seminario_admitido_en()), false) then
    raise exception 'No estás admitido en esa sala.';
  end if;
  select * into s from public.seminario_salas where id = p_sala;
  if s.pregunta_id is distinct from p_pregunta_id or s.correcta is not null or s.solucion is not null
     or s.pregunta_hasta is null or now() > s.pregunta_hasta + interval '2 seconds' then
    raise exception 'Esa pregunta ya se cerró.';
  end if;
  if s.pregunta ? 'campos' then
    if p_opcion is not null or jsonb_typeof(p_datos) is distinct from 'object' or char_length(p_datos::text) > 8000 then
      raise exception 'Respuesta no válida.';
    end if;
  elsif p_datos is not null or p_opcion is null or p_opcion < 0 or p_opcion >= jsonb_array_length(s.pregunta->'opciones') then
    raise exception 'Opción no válida.';
  end if;
  insert into public.seminario_respuestas (sala_id, pregunta_id, arbitro_id, opcion, datos)
  values (p_sala, p_pregunta_id, (select auth.uid()), p_opcion, p_datos)
  on conflict (sala_id, pregunta_id, arbitro_id) do update
     set opcion = excluded.opcion, datos = excluded.datos, respondida_en = now()
   where s.puede_cambiar;
  if not found then raise exception 'Ya contestaste: en esta pregunta la respuesta no se puede cambiar.'; end if;
end;
$function$;
revoke execute on function interno.seminario_guardar_respuesta(uuid, text, integer, jsonb) from public, anon, authenticated;

create or replace function public.seminario_responder(p_sala uuid, p_pregunta_id text, p_opcion integer)
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
  select interno.seminario_guardar_respuesta(p_sala, p_pregunta_id, p_opcion, null);
$function$;

create or replace function public.seminario_responder_caso(p_sala uuid, p_pregunta_id text, p_datos jsonb)
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
  select interno.seminario_guardar_respuesta(p_sala, p_pregunta_id, null, p_datos);
$function$;

-- Sube o baja la propia mano. La hora es la del servidor: es el orden de la fila.
create or replace function public.seminario_mano(p_sala uuid, p_arriba boolean)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not coalesce(p_sala in (select interno.seminario_admitido_en()), false) then
    raise exception 'No estás admitido en esa sala.';
  end if;
  insert into public.seminario_manos (sala_id, arbitro_id, levantada_en)
  values (p_sala, (select auth.uid()), case when p_arriba then now() end)
  on conflict (sala_id, arbitro_id) do update
     set levantada_en = case when p_arriba then coalesce(public.seminario_manos.levantada_en, now()) end;
end;
$function$;

create or replace function public.seminario_salir(p_sala uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  update public.seminario_participantes
     set estado = 'salio', decidido_en = now(), decidido_por = (select auth.uid())
   where sala_id = p_sala and arbitro_id = (select auth.uid()) and estado in ('admitido', 'esperando');
  delete from public.seminario_manos where sala_id = p_sala and arbitro_id = (select auth.uid());
end;
$function$;

create or replace function public.seminario_pedir_entrar(p_sala uuid)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_estado text;
begin
  if not coalesce(interno.seminario_puede_pedir(p_sala, (select auth.uid())), false) then
    raise exception 'Esa sala no está abierta o no es para tu cuenta.';
  end if;
  insert into public.seminario_participantes (sala_id, arbitro_id)
  values (p_sala, (select auth.uid()))
  on conflict (sala_id, arbitro_id) do update
     set estado = 'esperando', pedido_en = now(), decidido_en = null, decidido_por = null
   where public.seminario_participantes.estado in ('rechazado', 'sacado', 'salio');
  select estado into v_estado from public.seminario_participantes
   where sala_id = p_sala and arbitro_id = (select auth.uid());
  return v_estado;
end;
$function$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.seminario_lanzar(uuid, text, jsonb, integer, boolean)',
    'public.seminario_resolver(uuid, integer, jsonb)', 'public.seminario_enfoque(uuid, boolean)',
    'public.seminario_palabra(uuid, uuid, text)', 'public.seminario_respuestas_de(uuid, text)',
    'public.seminario_responder_caso(uuid, text, jsonb)', 'public.seminario_mano(uuid, boolean)',
    'public.seminario_salir(uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
