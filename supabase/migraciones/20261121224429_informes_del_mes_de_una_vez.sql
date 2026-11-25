-- Los resúmenes del mes, armados de una sola vez en vez de clase por clase.
--
-- resumen_del_mes() y ventajas_perdidas_del_mes() llamaban a
-- resumen_de_la_clase() / ventajas_perdidas() UNA VEZ POR CLASE del mes. Las
-- dos son SECURITY INVOKER, así que en cada llamada la base volvía a calcular
-- desde cero las subconsultas de las políticas de RLS de cada tabla
-- (my_profile, la lista de alumnos, coordinación, supervisión…), aunque los
-- datos de una clase sean diez o veinte filas. Medido el 21/11/2026 con un
-- profesor de 16 clases en el mes: 150 ms y 105 ms; en pg_stat_statements,
-- 222 ms y 284 ms de promedio con picos de 4 s, y son de lo que más tiempo de
-- base gasta en total (las pide el panel en cada carga).
--
-- Ahora la lógica vive en una versión que recibe VARIAS clases
-- (resumen_de_las_clases, ventajas_perdidas_de_las_clases): una sola consulta
-- para todas, y la RLS se calcula una vez. resumen_de_la_clase() y
-- ventajas_perdidas() quedan como esa misma función con una clase, así que la
-- lógica sigue estando en un solo lugar y lo que devuelven no cambia.
--
-- Siguen SECURITY INVOKER: lo que cada quien ve lo decide la RLS, igual que
-- antes. El filtro «solo lo propio» de las del mes (la fila es de quien
-- pregunta o de una clase que dio él) no cambia, ni la forma de elegir las
-- clases (interno.clases_donde_aparezco() en el resumen, las partidas de
-- práctica propias en las ventajas).
--
-- El profe que juega en su propia clase no cuenta como alumno: antes se
-- comparaba con un «select created_by» suelto que, si la RLS no dejaba ver la
-- clase, daba NULL y no excluía a nadie. Por eso va con LEFT JOIN, que hace lo
-- mismo; con un JOIN, una clase invisible se habría llevado todas sus filas.
--
-- ventajas_perdidas_del_mes() tenía además otro costo, el mayor para los
-- alumnos: elegir sus clases. Ver el comentario dentro de la función.
--
-- Comprobado ANTES de aplicar, impersonando cuentas reales en una transacción
-- que se deshizo: la huella (md5 de todas las filas, ordenadas) de cada
-- respuesta es idéntica antes y después en los 104 casos probados (46 con
-- filas): 4 profesores y 6 alumnos, cada uno con y sin p_profesor, más las de
-- una clase (las dos últimas de cada profe, vistas por el profe y por cada
-- alumno). Tiempos, el mejor de 4:
--   profesor con 16 clases  resumen 136 → 39 ms   ventajas 108 → 20 ms
--   alumnos                 resumen igual (18-78)  ventajas 95-130 → 5-41 ms

create or replace function public.resumen_de_las_clases(p_clases uuid[])
returns table (
  clase uuid, student_id uuid, nombre text, preguntas integer,
  respondidas integer, correctas integer, incorrectas integer, sin_calificar integer,
  practicas integer, ganadas integer, tablas integer, perdidas integer,
  partidas integer, partidas_ganadas integer, partidas_tablas integer, partidas_perdidas integer,
  turnos integer, turnos_bien integer, turnos_casi integer
)
language sql
stable
security invoker
set search_path = public
as $$
with pq as (
  select q.class_session_id as clase, q.id, q.para_alumno
    from public.questions q where q.class_session_id = any (p_clases)
),
ps as (
  select s.class_session_id as clase, s.id
    from public.practice_sessions s where s.class_session_id = any (p_clases)
),
resp as (
  select pq.clase, a.student_id,
         count(*)::int as respondidas,
         count(*) filter (where a.is_correct is true)::int as correctas,
         count(*) filter (where a.is_correct is false)::int as incorrectas,
         count(*) filter (where a.is_correct is null)::int as sin_calificar
    from public.question_answers a
    join pq on pq.id = a.question_id
   group by pq.clase, a.student_id
),
prac as (
  select ps.clase, g.student_id,
         count(*)::int as practicas,
         count(*) filter (where g.status = 'checkmate_win')::int as ganadas,
         count(*) filter (where g.status = 'draw')::int as tablas,
         count(*) filter (where g.status in ('checkmate_loss', 'resigned', 'timeout'))::int as perdidas
    from public.practice_games g
    join ps on ps.id = g.session_id
   group by ps.clase, g.student_id
),
-- Cada partida entre alumnos cuenta para los dos, desde su lado.
lados as (
  select r.class_session_id as clase, r.white_id as student_id,
         case r.result when 'white' then 'g' when 'black' then 'p' when 'draw' then 't' end as res
    from public.game_rooms r where r.class_session_id = any (p_clases)
  union all
  select r.class_session_id, r.black_id,
         case r.result when 'black' then 'g' when 'white' then 'p' when 'draw' then 't' end
    from public.game_rooms r where r.class_session_id = any (p_clases)
),
part as (
  select l.clase, l.student_id,
         count(*)::int as partidas,
         count(*) filter (where l.res = 'g')::int as partidas_ganadas,
         count(*) filter (where l.res = 't')::int as partidas_tablas,
         count(*) filter (where l.res = 'p')::int as partidas_perdidas
    from lados l
   where l.student_id is not null
   group by l.clase, l.student_id
),
-- La participación oral: los turnos al azar y por mano levantada.
turn as (
  select e.class_session_id as clase, e.student_id,
         count(*)::int as turnos,
         count(*) filter (where e.resultado = 'bien')::int as turnos_bien,
         count(*) filter (where e.resultado = 'casi')::int as turnos_casi
    from public.clase_elegidos e
   where e.class_session_id = any (p_clases)
   group by e.class_session_id, e.student_id
),
gente as (
  select ca.session_id as clase, ca.student_id from public.class_attendance ca where ca.session_id = any (p_clases)
  union select clase, student_id from resp
  union select clase, student_id from prac
  union select clase, student_id from part
  union select clase, student_id from turn
)
select g.clase, g.student_id,
       coalesce(nullif(p.full_name, ''), p.email, 'Alumno'),
       -- Las de toda la clase y las que eran para él; las dirigidas a otro, no.
       (select count(*)::int from pq where pq.clase = g.clase and (pq.para_alumno is null or pq.para_alumno = g.student_id)),
       coalesce(r.respondidas, 0), coalesce(r.correctas, 0), coalesce(r.incorrectas, 0), coalesce(r.sin_calificar, 0),
       coalesce(x.practicas, 0), coalesce(x.ganadas, 0), coalesce(x.tablas, 0), coalesce(x.perdidas, 0),
       coalesce(y.partidas, 0), coalesce(y.partidas_ganadas, 0), coalesce(y.partidas_tablas, 0), coalesce(y.partidas_perdidas, 0),
       coalesce(t.turnos, 0), coalesce(t.turnos_bien, 0), coalesce(t.turnos_casi, 0)
  from gente g
  left join public.profiles p on p.id = g.student_id
  left join resp r on r.clase = g.clase and r.student_id = g.student_id
  left join prac x on x.clase = g.clase and x.student_id = g.student_id
  left join part y on y.clase = g.clase and y.student_id = g.student_id
  left join turn t on t.clase = g.clase and t.student_id = g.student_id
  -- Quien juega contra su profe también aparece en game_rooms: el profe no es
  -- un alumno de su propia clase. LEFT JOIN: ver la cabecera.
  left join public.class_sessions cs on cs.id = g.clase
 where g.student_id is distinct from cs.created_by
 order by g.clase, 3;
$$;
revoke execute on function public.resumen_de_las_clases(uuid[]) from public, anon;
grant execute on function public.resumen_de_las_clases(uuid[]) to authenticated, service_role;

create or replace function public.resumen_de_la_clase(p_clase uuid)
returns table (
  student_id uuid, nombre text, preguntas integer,
  respondidas integer, correctas integer, incorrectas integer, sin_calificar integer,
  practicas integer, ganadas integer, tablas integer, perdidas integer,
  partidas integer, partidas_ganadas integer, partidas_tablas integer, partidas_perdidas integer,
  turnos integer, turnos_bien integer, turnos_casi integer
)
language sql
stable
security invoker
set search_path = public
as $$
  select r.student_id, r.nombre, r.preguntas,
         r.respondidas, r.correctas, r.incorrectas, r.sin_calificar,
         r.practicas, r.ganadas, r.tablas, r.perdidas,
         r.partidas, r.partidas_ganadas, r.partidas_tablas, r.partidas_perdidas,
         r.turnos, r.turnos_bien, r.turnos_casi
    from public.resumen_de_las_clases(array[p_clase]) r
   order by r.nombre;
$$;

create or replace function public.resumen_del_mes(p_profesor uuid default null)
returns table (
  student_id uuid, nombre text, clases integer,
  respondidas integer, correctas integer, turnos_bien integer, turnos_casi integer,
  ganadas integer, tablas integer, partidas_ganadas integer, partidas_tablas integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with mias as (
    -- Solo las clases que pueden aportar un renglón: las propias y en las que aparezco.
    select cs.id, cs.created_by
      from public.class_sessions cs
     where cs.started_at >= (date_trunc('month', now() at time zone 'America/Costa_Rica') at time zone 'America/Costa_Rica')
       and (p_profesor is null or cs.created_by = p_profesor)
       and (cs.created_by = (select auth.uid())
            or cs.id in (select interno.clases_donde_aparezco(
                           date_trunc('month', now() at time zone 'America/Costa_Rica') at time zone 'America/Costa_Rica')))
  )
  select r.student_id, max(r.nombre), count(distinct r.clase)::int,
         sum(r.respondidas)::int, sum(r.correctas)::int, sum(r.turnos_bien)::int, sum(r.turnos_casi)::int,
         sum(r.ganadas)::int, sum(r.tablas)::int, sum(r.partidas_ganadas)::int, sum(r.partidas_tablas)::int
    from public.resumen_de_las_clases((select array_agg(id) from mias)) r
    join mias m on m.id = r.clase
   where (r.student_id = (select auth.uid()) or m.created_by = (select auth.uid()))
   group by r.student_id;
$$;

create or replace function public.ventajas_perdidas_de_las_clases(p_clases uuid[])
returns table (clase uuid, student_id uuid, perdidas integer)
language sql
stable
security invoker
set search_path = public
as $$
  with ps as (
    select s.class_session_id as clase, s.id
      from public.practice_sessions s where s.class_session_id = any (p_clases)
  ),
  intentos as (
    select ps.clase, g.session_id, g.student_id, g.status, g.ventaja_max_cp
      from public.practice_games g join ps on ps.id = g.session_id
    union all
    select ps.clase, i.session_id, i.student_id, i.status, i.ventaja_max_cp
      from public.practice_intentos i join ps on ps.id = i.session_id
  )
  select x.clase, x.student_id, count(distinct x.session_id)::int
    from intentos x
    left join public.class_sessions cs on cs.id = x.clase
   where x.ventaja_max_cp > 300
     and x.status in ('draw', 'checkmate_loss', 'resigned', 'timeout')
     and x.student_id is distinct from cs.created_by
   group by x.clase, x.student_id;
$$;
revoke execute on function public.ventajas_perdidas_de_las_clases(uuid[]) from public, anon;
grant execute on function public.ventajas_perdidas_de_las_clases(uuid[]) to authenticated, service_role;

create or replace function public.ventajas_perdidas(p_clase uuid)
returns table (student_id uuid, perdidas integer)
language sql
stable
security invoker
set search_path = public
as $$
  select v.student_id, v.perdidas from public.ventajas_perdidas_de_las_clases(array[p_clase]) v;
$$;

create or replace function public.ventajas_perdidas_del_mes(p_profesor uuid default null)
returns table (student_id uuid, perdidas integer)
language sql
stable
security invoker
set search_path = public
as $$
  with mias as (
    select cs.id, cs.created_by
      from public.class_sessions cs
     where cs.started_at >= (date_trunc('month', now() at time zone 'America/Costa_Rica') at time zone 'America/Costa_Rica')
       and (p_profesor is null or cs.created_by = p_profesor)
       and (cs.created_by = (select auth.uid())
            -- Las sesiones de práctica de mis partidas, buscadas POR LLAVE: con un
            -- JOIN, el planificador recorría todas las practice_sessions visibles
            -- evaluando su política (es_mi_profesor(), ~0,35 ms por fila) para
            -- quedarse con unas pocas. Mismas clases; de ~96 a 8-14 ms por alumno.
            or cs.id in (select s.class_session_id from public.practice_sessions s
                          where s.id = any (array(select g.session_id from public.practice_games g
                                                   where g.student_id = (select auth.uid())))
                            and s.class_session_id is not null))
  )
  select v.student_id, sum(v.perdidas)::int
    from public.ventajas_perdidas_de_las_clases((select array_agg(id) from mias)) v
    join mias m on m.id = v.clase
   where (v.student_id = (select auth.uid()) or m.created_by = (select auth.uid()))
   group by v.student_id;
$$;
