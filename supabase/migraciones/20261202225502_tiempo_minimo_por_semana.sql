-- El tiempo mínimo por semana: el profesor le pone a cada alumno cuántos
-- minutos tiene que trabajar en la plataforma cada semana, y los dos ven
-- cuánto lleva y cuánto le falta.
--
-- Pedido del dueño (2/12/2026): «que el profesor pueda designar a los
-- estudiantes cuánto es el tiempo que deben invertir semanalmente, que al
-- estudiante le vaya saliendo cuánto tiempo le hace falta de trabajo en
-- ejercicios, de resolución o de estudio, y que el profesor tenga un mayor
-- control del tiempo mínimo que trabajan».
--
-- 1. public.metas_tiempo_semanal: UNA fila por (alumno, profesor) con los
--    minutos por semana. Lo que se guarda es solo la meta: cuánto lleva NO es
--    una columna, se calcula (la misma regla de tareas_con_avance y de
--    cobros.estado). Dos profesores del mismo alumno tienen cada uno la suya.
--    Se borra en cascada con cualquiera de las dos cuentas (ver «Borrar una
--    cuenta» en docs/decisiones/permisos-y-roles.md).
-- 2. La tabla no se escribe desde afuera: solo public.fijar_meta_semanal(),
--    que valida que quien la pone sea profesor de cada alumno (o administre)
--    y deja todo o nada. Sin minutos, quita la meta.
-- 3. public.metas_semanales_con_avance(alumno): SECURITY INVOKER, como las de
--    informes: quién ve a quién lo decide la RLS de cada tabla, y un alumno
--    recibe solo lo suyo. Cuenta lo que cuenta la meta «minutos» de Tareas:
--    platform_activity_log (ejercicios, entrenamiento y estudio; la clase en
--    vivo no, que es tiempo con el profesor y no trabajo propio), unido con
--    minutos_por_tramos() y con el mínimo por ejercicio de CENFO
--    (minutos_minimos_por_ejercicio). La semana va de lunes a domingo en hora
--    de Costa Rica; trae la actual y la anterior, para que el profesor vea
--    quién cumplió la semana que ya cerró.
--
-- Ver «El tiempo mínimo por semana» en docs/decisiones/seguimiento-del-alumno.md.

-- ------------------------------------------------------------- 1. la tabla
create table public.metas_tiempo_semanal (
  alumno_id   uuid not null references public.profiles(id) on delete cascade,
  profesor_id uuid not null references public.profiles(id) on delete cascade,
  minutos     integer not null check (minutos between 5 and 3000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (alumno_id, profesor_id)
);
create index metas_tiempo_semanal_profesor_idx on public.metas_tiempo_semanal (profesor_id);

alter table public.metas_tiempo_semanal enable row level security;
revoke all on table public.metas_tiempo_semanal from public, anon, authenticated;
grant select on table public.metas_tiempo_semanal to authenticated;

-- Lo ven el alumno, quien la puso, sus otros profesores, quien administra y
-- quien lo supervisa: los mismos que ya ven su platform_activity_log.
create policy metas_tiempo_semanal_select on public.metas_tiempo_semanal
  for select to authenticated
  using (
    alumno_id = (select auth.uid())
    or profesor_id = (select auth.uid())
    or (select mp.is_admin from public.my_profile() mp)
    or alumno_id in (select interno.alumnos_de((select auth.uid())))
    or ((select public.soy_supervisor()) and alumno_id in (select interno.supervisados_por_mi()))
  );

-- ------------------------------------------------------------- 2. ponerla o quitarla
create or replace function public.fijar_meta_semanal(p_alumnos uuid[], p_minutos integer)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_yo    uuid := auth.uid();
  v_admin boolean;
  v_rol   text;
  v_ajeno uuid;
  v_n     integer;
begin
  if v_yo is null then
    raise exception 'Hay que iniciar sesión' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_alumnos), 0) = 0 then
    raise exception 'Marca al menos un alumno' using errcode = '22023';
  end if;
  if p_minutos is not null and (p_minutos < 5 or p_minutos > 3000) then
    raise exception 'La meta va de 5 a 3000 minutos por semana' using errcode = '22023';
  end if;

  select p.is_admin, p.role into v_admin, v_rol from public.profiles p where p.id = v_yo;

  -- Todos o ninguno: si uno no es alumno suyo, no se toca a nadie.
  select a into v_ajeno
  from unnest(p_alumnos) as a
  where not coalesce(v_admin or (v_rol = 'profesor' and public.soy_profesor_de(a)), false)
  limit 1;
  if v_ajeno is not null then
    raise exception 'Solo puedes ponerles la meta a tus alumnos' using errcode = '42501';
  end if;

  if p_minutos is null then
    delete from public.metas_tiempo_semanal
    where profesor_id = v_yo and alumno_id = any(p_alumnos);
  else
    insert into public.metas_tiempo_semanal (alumno_id, profesor_id, minutos)
    select distinct a, v_yo, p_minutos from unnest(p_alumnos) as a
    on conflict (alumno_id, profesor_id)
    do update set minutos = excluded.minutos, updated_at = now();
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;

revoke execute on function public.fijar_meta_semanal(uuid[], integer) from public, anon;
grant execute on function public.fijar_meta_semanal(uuid[], integer) to authenticated;

-- ------------------------------------------------------------- 3. cuánto lleva
create or replace function public.metas_semanales_con_avance(p_alumno uuid default null::uuid)
returns table(alumno_id uuid, alumno_nombre text, profesor_id uuid, profesor_nombre text,
              minutos_meta integer, semana_desde date, minutos_semana integer,
              minutos_semana_pasada integer, actualizada_at timestamptz)
language sql
stable
security invoker
set search_path to 'public'
as $function$
with semana as (
  -- El lunes a las 00:00 en Costa Rica, como instante.
  select (date_trunc('week', now() at time zone 'America/Costa_Rica') at time zone 'America/Costa_Rica') as desde
),
metas as (
  select m.* from public.metas_tiempo_semanal m
  where p_alumno is null or m.alumno_id = p_alumno
),
alumnos as (select distinct m.alumno_id from metas m),
-- 0 = esta semana, 1 = la anterior. Un tramo cuenta en la semana en que empezó.
tramos as (
  select pa.student_id, pa.joined_at, pa.left_at,
         case when pa.joined_at >= s.desde then 0 else 1 end as cual
  from public.platform_activity_log pa
  cross join semana s
  where pa.student_id in (select a.alumno_id from alumnos a)
    and pa.joined_at >= s.desde - interval '7 days'
),
medidos as (
  select split_part(t.particion, '|', 1)::uuid as alumno_id,
         split_part(t.particion, '|', 2)::int  as cual,
         t.minutos
  from public.minutos_por_tramos((
    select array_agg(row(tr.student_id::text || '|' || tr.cual, tr.joined_at, tr.left_at)::public.tramo_crudo)
    from tramos tr
  )) t
),
-- CENFO: cada ejercicio hecho vale como mínimo 2 minutos (ver
-- minutos_minimos_por_ejercicio); para los demás grupos esto da 0.
hechos as (
  select tp.student_id as alumno_id,
         case when tp.created_at >= s.desde then 0 else 1 end as cual,
         count(*) as n
  from public.training_progress tp
  cross join semana s
  where tp.student_id in (select a.alumno_id from alumnos a)
    and tp.created_at >= s.desde - interval '7 days'
  group by 1, 2
)
select m.alumno_id, pa.full_name, m.profesor_id, pp.full_name, m.minutos,
       (s.desde at time zone 'America/Costa_Rica')::date,
       floor(greatest(coalesce(me0.minutos, 0),
                      public.minutos_minimos_por_ejercicio(pa.grupo) * coalesce(h0.n, 0)))::integer,
       floor(greatest(coalesce(me1.minutos, 0),
                      public.minutos_minimos_por_ejercicio(pa.grupo) * coalesce(h1.n, 0)))::integer,
       m.updated_at
from metas m
cross join semana s
left join public.profiles pa on pa.id = m.alumno_id
left join public.profiles pp on pp.id = m.profesor_id
left join medidos me0 on me0.alumno_id = m.alumno_id and me0.cual = 0
left join medidos me1 on me1.alumno_id = m.alumno_id and me1.cual = 1
left join hechos  h0  on h0.alumno_id  = m.alumno_id and h0.cual  = 0
left join hechos  h1  on h1.alumno_id  = m.alumno_id and h1.cual  = 1
order by coalesce(nullif(pa.full_name, ''), m.alumno_id::text) collate "es-CR-x-icu",
         coalesce(pp.full_name, '') collate "es-CR-x-icu";
$function$;

revoke execute on function public.metas_semanales_con_avance(uuid) from public, anon;
grant execute on function public.metas_semanales_con_avance(uuid) to authenticated;
