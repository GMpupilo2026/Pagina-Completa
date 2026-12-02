-- Las horas del taller: el tiempo en clase cuenta entero, aunque la sesión se
-- alargue (pedido del dueño el 27/11/2026). La Sesión VI estaba programada de
-- 8:00 a 11:00 y la clase siguió hasta las 12:03; la II y la V también se
-- pasaron unos minutos. Antes cada sesión contaba, como mucho, lo programado
-- (duracion_min), y a quien se quedó la hora de más no se le contaba.
--
-- La regla nueva:
--  - min_clase es el tiempo real dentro de la clase, sin tope.
--  - La grabación sigue reponiendo hasta lo programado: quien faltó la ve
--    para completar la sesión, no para pasar de ella. Por eso una sesión en
--    línea cuenta greatest(min_clase, least(duracion_min, min_clase + min_grabacion)).
--  - La que vale completa con asistencia cuenta lo programado o, si estuvo
--    más, lo que estuvo.
--  - La presencial, igual: la práctica aprobada vale lo programado.
-- Lo demás (de dónde sale cada tramo, la grabación sin los tramos sin clase)
-- queda exactamente como en 20261117204234_grabaciones_sin_clase.
-- create or replace conserva los permisos (sin execute para authenticated).
create or replace function interno.taller_horas_de(p_persona uuid)
 returns table(horario_id uuid, titulo text, fecha date, inicio timestamp with time zone, fin timestamp with time zone, modalidad text, duracion_min integer, min_clase integer, min_grabacion integer, conectado boolean, completa_por_asistencia boolean, practica_estado text, min_contados integer)
 language sql
 stable security definer
 set search_path to ''
as $function$
  with ses as (
    select h.id, nullif(btrim(h.titulo), '') as titulo, h.desde as fecha, o.inicio, o.fin,
           coalesce(h.modalidad, 'en_linea') as modalidad, h.duracion_min, h.profesor_id,
           h.asistencia_cuenta_completa
      from public.horario_clases h
      cross join lateral public.ocurrencias_horario(h.profesor_id, h.desde, h.desde) o
     where h.id in (select interno.horarios_del_alumno(p_persona))
       and h.desde is not null and h.desde = h.hasta
       and o.horario_id = h.id
  ), clase as (
    -- La clase en vivo de cada sesión: la que abrió ese profe desde dos horas
    -- antes de la hora de inicio hasta la de fin.
    select s.id as horario_id, c.id as clase_id, c.started_at,
           coalesce(c.ended_at, least(now(), s.fin + interval '2 hours')) as cerrada
      from ses s
      join public.class_sessions c
        on c.created_by = s.profesor_id
       and c.started_at >= s.inicio - interval '2 hours' and c.started_at < s.fin
  ), tramos as (
    select k.horario_id,
           array_agg(row(k.horario_id::text, greatest(p.joined_at, k.started_at),
                         case when p.left_at is null then null else least(p.left_at, k.cerrada) end
                        )::public.tramo_crudo) as t
      from clase k
      join public.class_presence_log p on p.session_id = k.clase_id and p.student_id = p_persona
     where p.joined_at < k.cerrada
       and coalesce(p.left_at, p.joined_at) >= k.started_at
     group by k.horario_id
  ), en_clase as (
    select (m.particion)::uuid as horario_id, m.minutos
      from tramos, public.minutos_por_tramos(tramos.t) m
  ), video as (
    -- Lo visto útil entre la duración útil: los tramos sin clase no cuentan
    -- ni para lo visto ni para lo que había que ver.
    select s.id as horario_id,
           least(1.0, sum(interno.segundos_utiles(v.vistos, g.sin_clase, g.duracion_seg))::numeric
                      / nullif(sum(interno.segundos_utiles(pg_catalog.int4multirange(pg_catalog.int4range(0, g.duracion_seg)), g.sin_clase, g.duracion_seg)), 0)) as parte
      from ses s
      join public.grabaciones_clase g on g.horario_id = s.id and g.fecha = s.fecha
      left join public.grabaciones_vistas v
        on v.horario_id = g.horario_id and v.fecha = g.fecha and v.parte = g.parte and v.persona_id = p_persona
     group by s.id
  ), cuenta as (
    select s.*,
           floor(coalesce(e.minutos, 0))::integer as m_clase,
           round(coalesce(v.parte, 0) * s.duracion_min)::integer as m_video,
           exists (select 1 from clase k join public.class_attendance a
                     on a.session_id = k.clase_id and a.student_id = p_persona
                    where k.horario_id = s.id) as conectado,
           (select tp.estado from public.taller_practicas tp
             where tp.horario_id = s.id and tp.persona_id = p_persona) as practica
      from ses s
      left join en_clase e on e.horario_id = s.id
      left join video v on v.horario_id = s.id
  )
  select c.id, c.titulo, c.fecha, c.inicio, c.fin, c.modalidad, c.duracion_min,
         c.m_clase, c.m_video, c.conectado,
         (c.asistencia_cuenta_completa and c.conectado),
         c.practica,
         case
           when c.modalidad = 'presencial' then case when c.practica = 'aprobada' then c.duracion_min else 0 end
           when c.asistencia_cuenta_completa and c.conectado then greatest(c.duracion_min, c.m_clase)
           else greatest(c.m_clase, least(c.duracion_min, c.m_clase + c.m_video))
         end
    from cuenta c
   order by c.inicio;
$function$;
