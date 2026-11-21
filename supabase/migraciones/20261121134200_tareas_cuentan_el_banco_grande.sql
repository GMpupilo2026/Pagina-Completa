-- Las tareas de Ejercicios por tema cuentan también los del banco grande.
-- Ver «El banco grande: ejercicios a tu nivel sin tope» en
-- docs/decisiones/entrenamiento.md.
--
-- Una tarea «resuelve 10 de ataque doble» contaba los ejercicios resueltos
-- que están en la lista del tema (interno.premio_tema_items, la de
-- entreno/data/temas.json). Desde que la página trae ejercicios de la tabla
-- «Ejercicios Lichess» cuando al alumno se le acaban los de su nivel
-- (public.ejercicios_a_mi_nivel), esos no están en ninguna lista: el alumno
-- resolvía diez de ataque doble y la tarea seguía en cero, sin ningún error.
--
-- * La página anota esos con `banco: true` en el detalle y con el tema que
--   estaba abierto en `theme`. Acá se suman a los de la lista: los que
--   llevan `banco` y ese `theme`, cada id una vez.
--
-- * No se cuentan dos veces: la página no trae del banco un ejercicio que ya
--   esté en temas.json, así que uno con `banco` no está en ninguna lista.
--
-- * Lo demás de la función queda igual, letra por letra: es la definición
--   que estaba (20261028001139 y las que la siguieron) con ese sumando.

create or replace function public.tareas_con_avance(p_alumno uuid default null::uuid, p_profesor uuid default null::uuid, p_pendientes boolean default false, p_limite integer default null::integer)
 returns table(id uuid, profesor_id uuid, profesor_nombre text, alumno_id uuid, alumno_nombre text, titulo text, instrucciones text, vence_at timestamp with time zone, disponible_desde timestamp with time zone, created_at timestamp with time zone, items jsonb, renglones integer, cumplidos integer, situacion text)
 language sql
 stable
 set search_path to 'public'
as $function$
with base as (
  select t.* from public.tareas t
  where (p_alumno   is null or t.alumno_id   = p_alumno)
    and (p_profesor is null or t.profesor_id = p_profesor)
),
-- MATERIALIZED: sin esto, en el plan genérico de la función `hecho` se
-- recalcula en cada lugar que lo usa (15 785 subconsultas en vez de 340, ~6 s).
avance as materialized (
  select
    i.*,
    b.id as t_id,
    case
      -- El cuestionario: cada vez que lo contestó, guardado por la base.
      when i.material_slug = 'cuestionario' then (
        select count(*) from public.cuestionario_intentos ci where ci.tarea_item_id = i.id)

      -- La prueba de estilo: cada prueba guardada DESPUÉS de que el profe la
      -- pide (la hora la pone la base). Como el diagnóstico, es una medición:
      -- una de hace meses no cumple la tarea nueva.
      when i.material_slug = 'estilo' then (
        select count(*) from public.estilo_pruebas ep
        where ep.alumno_id = b.alumno_id and ep.created_at >= b.created_at)

      when i.meta_tipo = 'completar' then (case when i.completada_at is not null then 1 else 0 end)::bigint

      -- Ejercicios por tema: un ejercicio está en varios temas y la página lo
      -- anota UNA vez, bajo el que estaba abierto. Cuenta para todo tema que
      -- lo contenga, no solo para el de su `theme`. La lista del tema entra
      -- como CONJUNTO y se une por id: con `= any(arreglo)` o con un OR dentro
      -- del WHERE la pasada global tardaba 6-14 s en vez de 0,2 s.
      when i.meta_tipo = 'cantidad' and i.filtro_clave is not null
           and i.actividades && array['temas', 'tactica'] then (
        select count(distinct p.item)
        from interno.items_del_tema_conjunto('temas', i.filtro_clave) as p(item)
        join public.training_progress tp on tp.detail->>'puzzle_id' = p.item
        where tp.student_id = b.alumno_id
          and tp.activity in ('temas', 'tactica')
      ) + (
        -- Más los del banco grande: no están en la lista de ningún tema; la
        -- página los anota con `banco` y el tema que estaba abierto.
        select count(distinct tp.detail->>'puzzle_id')
        from public.training_progress tp
        where tp.student_id = b.alumno_id
          and tp.activity = 'temas'
          and tp.detail->>'theme' = i.filtro_clave
          and tp.detail ? 'banco'
      )

      when i.meta_tipo = 'cantidad' then (
        select count(distinct coalesce(
                 tp.detail->>'puzzle_id', tp.detail->>'lesson_id',
                 tp.detail->>'set_id',    tp.detail->>'linea_id',
                 tp.detail->>'nivel_id',  tp.detail->>'diagrama',
                 tp.id::text))
        from public.training_progress tp
        where tp.student_id = b.alumno_id
          and tp.activity = any(i.actividades)
          and (i.filtro_clave is null
               or tp.detail->>'theme'    = i.filtro_clave
               or tp.detail->>'category' = i.filtro_clave
               or tp.detail->>'linea_id' = i.filtro_clave)
          -- El diagnóstico es una medición: solo vale el rendido DESPUÉS de
          -- que el profe lo pide. Uno de hace meses daría la tarea por hecha
          -- el día que nace.
          and (tp.activity <> 'diagnostico' or tp.created_at >= b.created_at)
      )

      -- CENFO: cada ejercicio de esas actividades hecho desde que se asignó la
      -- tarea vale como mínimo 2 minutos (ver minutos_minimos_por_ejercicio).
      when i.meta_tipo = 'minutos' then greatest(coalesce((
        select floor(m.minutos)::bigint
        from public.minutos_por_tramos((
          select array_agg((i.id::text, pa.joined_at, pa.left_at)::public.tramo_crudo)
          from public.platform_activity_log pa
          where pa.student_id = b.alumno_id
            and pa.activity = any(i.actividades)
            and pa.joined_at >= b.created_at
        )) m
        limit 1), 0),
        (select floor(public.minutos_minimos_por_ejercicio(pg.grupo) * count(tp.id))::bigint
         from public.training_progress tp
         join public.profiles pg on pg.id = tp.student_id
         where tp.student_id = b.alumno_id
           and tp.activity = any(i.actividades)
           and tp.created_at >= b.created_at
         group by pg.grupo))
    end as hecho,
    -- Cómo le fue: el primer intento (el que vale como nota: después ya vio
    -- las correctas), el mejor y cuántos lleva.
    case when i.material_slug = 'cuestionario' then (
      select jsonb_build_object(
               'intentos', count(*),
               'total',    (array_agg(ci.total    order by ci.created_at))[1],
               'primero',  (array_agg(ci.aciertos order by ci.created_at))[1],
               'mejor',    max(ci.aciertos))
      from public.cuestionario_intentos ci
      where ci.tarea_item_id = i.id
      having count(*) > 0)
    end as cuestionario
  from public.tarea_items i
  join base b on b.id = i.tarea_id
),
marcado as (
  select a.*,
         (case when a.meta_tipo = 'completar' then a.hecho >= 1
               else a.hecho >= a.meta_cantidad end) as cumplido
  from avance a
),
resumen as (
  select m.t_id,
         jsonb_agg(jsonb_build_object(
           'id',             m.id,
           'orden',          m.orden,
           'material_tipo',  m.material_tipo,
           'material_slug',  m.material_slug,
           'material_label', m.material_label,
           'material_href',  m.material_href,
           'filtro_clave',   m.filtro_clave,
           'filtro_label',   m.filtro_label,
           'leccion',        m.leccion,
           'meta_tipo',      m.meta_tipo,
           'meta_cantidad',  m.meta_cantidad,
           'hecho',          m.hecho,
           'cumplido',       m.cumplido,
           'cuestionario',   m.cuestionario
         ) order by m.orden, m.id) as items,
         count(*)                           as renglones,
         count(*) filter (where m.cumplido) as cumplidos
  from marcado m
  group by m.t_id
),
final as (
  select
    b.id, b.profesor_id, pp.full_name as profesor_nombre,
    b.alumno_id, pa.full_name as alumno_nombre,
    b.titulo, b.instrucciones, b.vence_at, b.disponible_desde, b.created_at,
    coalesce(r.items, '[]'::jsonb)      as items,
    coalesce(r.renglones, 0)::integer   as renglones,
    coalesce(r.cumplidos, 0)::integer   as cumplidos,
    case
      when b.disponible_desde > now() then 'programada'
      when coalesce(r.renglones,0) > 0 and r.cumplidos >= r.renglones then 'completada'
      when b.vence_at < now() then 'vencida'
      else 'pendiente'
    end as situacion
  from base b
  left join resumen r on r.t_id = b.id
  left join public.profiles pp on pp.id = b.profesor_id
  left join public.profiles pa on pa.id = b.alumno_id
)
select * from final
where not p_pendientes or situacion <> 'completada'
order by vence_at
limit p_limite;
$function$;