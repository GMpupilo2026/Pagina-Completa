-- Los repasos cuentan para la racha, la meta y la semana (y para la «semana
-- sin entrenar»), sin inflar Informes ni los Puntos Ajedrez.
--
-- Qué pasaba: «Repasar fallados» (Temas, Mates, Visualización, Practicar,
-- Tipos y Finales) no escribía nada en training_progress, a propósito: el
-- ejercicio ya había contado la primera vez, y contarlo de nuevo inflaba lo
-- que ve el profesor y pagaba puntos dos veces. Pero la racha, la meta del día,
-- «Esta semana» y la «semana sin entrenar» cuentan SOLO training_progress, y
-- la misma tarjeta de «Hoy te toca» manda primero a repasar. Un alumno de
-- PZ que repasaba todos los días (al menos 38 mates el 19/11 y 29 el 23/11)
-- veía su semana en cero y perdió la mitad de sus puntos el lunes 23/11.
--
-- Cómo queda:
-- · public.entreno_repasos: un repaso por ejercicio y por día de Costa Rica
--   (el índice único lo garantiza: repetir el mismo no suma). La fila la
--   escribe la página al repasar (js/repaso-fallados.js) y el trigger fija la
--   hora y el día: no se puede anotar un repaso en otro día desde la consola.
-- · public.entreno_constancia (vista, security_invoker): training_progress
--   más los repasos. Un repaso NO se cuenta si ese mismo ejercicio ya quedó
--   en training_progress ese día (en Finales, Tipos y Visualización el primer
--   acierto de uno que estaba en la cola se registra como ejercicio normal:
--   sería contar dos veces el mismo esfuerzo).
-- · Leen de la vista solo las cuentas de CONSTANCIA: progreso_dias_y_racha
--   (días, racha y lo de hoy; el total, los tipos y por actividad siguen con
--   training_progress, que son las medallas), entreno_mi_semana,
--   entreno_resumen_hoy, entreno_mi_mes, entreno_hoy_de_mis_alumnos,
--   informes_inactivos e interno.dias_entrenados (la semana sin entrenar).
--   Informes, tareas, el plan y los puntos por ejercicio no cambian.
-- Ver «Los repasos cuentan para la racha» en docs/decisiones/entrenamiento.md.
set local lock_timeout = '8s';

create table public.entreno_repasos (
  id bigint generated always as identity primary key,
  student_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  activity text not null check (activity in ('temas', 'mates', 'visualizacion', 'practicar', 'tipos', 'finales')),
  item text not null check (length(item) between 1 and 200),
  limpio boolean not null,
  dia date not null default (now() at time zone 'America/Costa_Rica')::date,
  created_at timestamptz not null default now()
);
comment on table public.entreno_repasos is
  'Un repaso de «Repasar fallados» por ejercicio y por día de Costa Rica. Cuenta para la constancia (vista entreno_constancia), no para Informes ni puntos.';

create unique index entreno_repasos_uno_por_dia on public.entreno_repasos (student_id, activity, item, dia);
create index entreno_repasos_alumno_dia on public.entreno_repasos (student_id, created_at desc);

-- La hora y el día los pone la base: el navegador no elige en qué día repasó.
create or replace function interno.entreno_repasos_fijar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  new.dia := (now() at time zone 'America/Costa_Rica')::date;
  return new;
end;
$$;
revoke execute on function interno.entreno_repasos_fijar() from public, anon, authenticated;

create trigger entreno_repasos_fijar
  before insert on public.entreno_repasos
  for each row execute function interno.entreno_repasos_fijar();

alter table public.entreno_repasos enable row level security;

-- Las mismas reglas que training_progress: cada uno escribe lo suyo (con el
-- acceso vigente) y lo ven él, su profesor, su supervisor y administración.
-- Sin update ni delete: un repaso hecho queda hecho.
create policy entreno_repasos_insert_own on public.entreno_repasos
  for insert to authenticated
  with check (student_id = (select auth.uid()));
create policy entreno_repasos_exige_acceso_ins on public.entreno_repasos
  as restrictive for insert to authenticated
  with check ((select public.acceso_vigente()));
create policy entreno_repasos_select on public.entreno_repasos
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or ((select public.soy_supervisor()) and student_id in (select interno.supervisados_por_mi()))
    or (select my_profile.is_admin from public.my_profile() my_profile(role, is_admin, teacher_id))
    or student_id in (select interno.alumnos_de((select auth.uid())))
  );

revoke all on table public.entreno_repasos from public, anon;
grant select, insert on table public.entreno_repasos to authenticated;

-- La constancia: lo que se hizo, ejercicio nuevo o repaso, una vez cada uno.
create view public.entreno_constancia with (security_invoker = on) as
  select tp.student_id, tp.created_at,
         (tp.created_at at time zone 'America/Costa_Rica')::date as dia,
         tp.activity, tp.detail, false as repaso
    from public.training_progress tp
  union all
  select r.student_id, r.created_at, r.dia, r.activity,
         jsonb_build_object('limpio', r.limpio, 'item', r.item) as detail, true as repaso
    from public.entreno_repasos r
   where not exists (
     select 1 from public.training_progress tp
      where tp.student_id = r.student_id
        and tp.created_at >= r.dia::timestamp at time zone 'America/Costa_Rica'
        and tp.created_at < (r.dia + 1)::timestamp at time zone 'America/Costa_Rica'
        and r.item in (tp.detail->>'puzzle_id', tp.detail->>'final_id')
   );
comment on view public.entreno_constancia is
  'training_progress más los repasos (entreno_repasos) que no se registraron ya ese día. Solo para cuentas de constancia: racha, metas, semana.';
revoke all on public.entreno_constancia from public, anon;
grant select on public.entreno_constancia to authenticated;

-- La racha y la meta del día (js/logros.js). Días, racha y «hoy» con los
-- repasos; el total, los tipos y por actividad, como siempre (medallas).
create or replace function public.progreso_dias_y_racha(alumno uuid default auth.uid())
returns table(dias_activos integer, racha_actual integer, racha_record integer, total_ejercicios integer, tipos_distintos integer, hoy_ejercicios integer, primer_dia date, por_actividad jsonb)
language sql
stable
set search_path to 'public'
as $$
  with mios as (
    select tp.activity
    from public.training_progress tp
    where tp.student_id = alumno
  ),
  dias as (
    select c.dia, count(*)::int as n
    from public.entreno_constancia c
    where c.student_id = alumno
    group by c.dia
  ),
  activos as (
    select dia from dias where n >= 5
  ),
  marcados as (
    -- Islas de días consecutivos: restar el número de orden a la fecha da el
    -- mismo valor para todo un tramo sin huecos (gaps and islands de siempre).
    select dia, dia - (row_number() over (order by dia))::int as grupo
    from activos
  ),
  rachas as (
    select count(*)::int as largo, max(dia) as termina from marcados group by grupo
  ),
  hoy as (select (now() at time zone 'America/Costa_Rica')::date as d)
  select
    (select count(*) from activos)::int,
    coalesce((select largo from rachas, hoy where termina >= hoy.d - 1 order by termina desc limit 1), 0)::int,
    coalesce((select max(largo) from rachas), 0)::int,
    (select count(*) from mios)::int,
    (select count(distinct activity) from mios)::int,
    coalesce((select n from dias, hoy where dia = hoy.d), 0)::int,
    (select min(dia) from dias),
    coalesce((select jsonb_object_agg(activity, n) from (select activity, count(*)::int as n from mios group by activity) t), '{}'::jsonb);
$$;

-- «Tu semana» y sus siete barras (js/hoy-te-toca.js, js/panel-jornada.js).
create or replace function public.entreno_mi_semana(alumno uuid default auth.uid())
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  with hoy as (select (now() at time zone 'America/Costa_Rica')::date as d),
  filas as (
    select c.dia, c.detail
    from public.entreno_constancia c, hoy
    where c.student_id = alumno
      and c.created_at >= (hoy.d - 14)::timestamp at time zone 'America/Costa_Rica'
  ),
  marcadas as (
    select f.*, case when f.dia > hoy.d - 7 then 'esta' when f.dia > hoy.d - 14 then 'anterior' end as semana
    from filas f, hoy
  )
  select jsonb_build_object(
    'esta', count(*) filter (where semana = 'esta'),
    'esta_con', count(*) filter (where semana = 'esta' and detail ? 'limpio'),
    'esta_limpios', count(*) filter (where semana = 'esta' and detail->>'limpio' = 'true'),
    'anterior', count(*) filter (where semana = 'anterior'),
    'anterior_con', count(*) filter (where semana = 'anterior' and detail ? 'limpio'),
    'anterior_limpios', count(*) filter (where semana = 'anterior' and detail->>'limpio' = 'true'),
    'dias', (select jsonb_agg(jsonb_build_object('dia', g.dia, 'n', (select count(*) from marcadas m where m.dia = g.dia)) order by g.dia)
               from (select (hoy.d - k) as dia from hoy, generate_series(0, 6) k) g)
  )
  from marcadas;
$$;

-- El resumen del día. `repasos`: cuántos de los de hoy fueron repasos.
create or replace function public.entreno_resumen_hoy(alumno uuid default auth.uid())
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  with hoy as (
    select c.activity, c.detail, c.repaso
    from public.entreno_constancia c
    where c.student_id = alumno
      and c.created_at >= ((now() at time zone 'America/Costa_Rica')::date)::timestamp at time zone 'America/Costa_Rica'
      and c.dia = (now() at time zone 'America/Costa_Rica')::date
  )
  select jsonb_build_object(
    'total', (select count(*) from hoy),
    'por_actividad', coalesce((select jsonb_object_agg(activity, n) from (select activity, count(*)::int n from hoy group by activity) t), '{}'::jsonb),
    'con_como_salio', (select count(*) from hoy where detail ? 'limpio'),
    'limpios', (select count(*) from hoy where detail->>'limpio' = 'true'),
    'repasos', (select count(*) from hoy where repaso)
  );
$$;

-- «Tu mes en ajedrez» (js/tu-mes.js, js/panel-jornada.js).
create or replace function public.entreno_mi_mes(alumno uuid default auth.uid(), p_mes date default null::date)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  with m as (
    select date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Costa_Rica')::date))::date as ini
  ),
  rango as (
    select m.ini, (m.ini + interval '1 month')::date as fin, (m.ini - interval '1 month')::date as ant from m
  ),
  filas as (
    select c.dia, c.activity, c.detail
    from public.entreno_constancia c, rango
    where c.student_id = coalesce(alumno, (select auth.uid()))
      and c.created_at >= rango.ant::timestamp at time zone 'America/Costa_Rica'
      and c.created_at <  rango.fin::timestamp at time zone 'America/Costa_Rica'
  ),
  mes as (select f.* from filas f, rango where f.dia >= rango.ini),
  dias as (select dia, count(*)::int n from mes group by dia),
  activos as (select dia, dia - (row_number() over (order by dia))::int grupo from dias where n >= 5)
  select jsonb_build_object(
    'mes', to_char((select ini from rango), 'YYYY-MM'),
    'ejercicios', (select count(*) from mes),
    'dias_con_algo', (select count(*) from dias),
    'dias_activos', (select count(*) from activos),
    'racha_mejor', coalesce((select max(c) from (select count(*)::int c from activos group by grupo) t), 0),
    'mejor_dia', (select jsonb_build_object('dia', dia, 'n', n) from dias order by n desc, dia limit 1),
    'con_como_salio', (select count(*) from mes where detail ? 'limpio'),
    'limpios', (select count(*) from mes where detail->>'limpio' = 'true'),
    'por_actividad', coalesce((select jsonb_object_agg(activity, n) from (select activity, count(*)::int n from mes group by activity) t), '{}'::jsonb),
    'anterior', (select count(*) from filas f, rango where f.dia < rango.ini)
  );
$$;

-- Lo que entrenaron hoy los alumnos (panel del profesor).
create or replace function public.entreno_hoy_de_mis_alumnos()
returns table(student_id uuid, nombre text, ejercicios integer, con_como_salio integer, limpios integer)
language sql
stable
set search_path to 'public'
as $$
  select c.student_id,
         p.full_name,
         count(*)::int,
         count(*) filter (where c.detail ? 'limpio')::int,
         count(*) filter (where c.detail->>'limpio' = 'true')::int
  from public.entreno_constancia c
  join public.profiles p on p.id = c.student_id and (p.role = 'alumno' or interno.profesor_alumno_mio(p.id))
  where c.created_at >= ((now() at time zone 'America/Costa_Rica')::date)::timestamp at time zone 'America/Costa_Rica'
    and c.dia = (now() at time zone 'America/Costa_Rica')::date
    and c.student_id <> (select auth.uid())
  group by c.student_id, p.full_name
  order by count(*) desc, p.full_name;
$$;

-- Quién no entrena hace días: quien solo repasa sí está entrenando.
create or replace function public.informes_inactivos(p_dias integer default 4)
returns table(id uuid, full_name text, email text, grupo text, ultima_actividad timestamp with time zone)
language sql
stable
set search_path to 'public'
as $$
  select p.id, p.full_name, p.email, p.grupo, ua.ultima
  from public.profiles p
  left join (
    select c.student_id, max(c.created_at) as ultima
    from public.entreno_constancia c
    group by c.student_id
  ) ua on ua.student_id = p.id
  where (p.role = 'alumno' or interno.profesor_alumno_mio(p.id))
    and (ua.ultima is null or ua.ultima < now() - (greatest(coalesce(p_dias, 4), 0) || ' days')::interval)
  order by ua.ultima asc nulls first,
           coalesce(nullif(p.full_name, ''), p.email) collate "es-CR-x-icu";
$$;

-- La semana sin entrenar (puntos): un día con un repaso también es un día.
create or replace function interno.dias_entrenados(p_alumno uuid, p_lunes date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct c.dia)::integer
    from public.entreno_constancia c
   where c.student_id = p_alumno
     and c.created_at >= p_lunes::timestamp at time zone 'America/Costa_Rica'
     and c.created_at < (p_lunes + 7)::timestamp at time zone 'America/Costa_Rica';
$$;
revoke all on function interno.dias_entrenados(uuid, date) from public, anon, authenticated;
