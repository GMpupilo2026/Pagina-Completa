-- «¿Quién viene?» del Metropolitano 2026: deja de publicar lo pendiente y a
-- los que no autorizaron su nombre.
--
-- Pedido del dueño el 05/12/2026: en la lista pública no sale lo que le falta
-- a cada jugador aceptado («Pendiente: pago») ni la línea «y 2 más que no
-- autorizaron publicar su nombre». La página ya no lo pinta, pero esta función
-- se llama sin cuenta: lo que devuelve lo puede leer cualquiera desde la
-- consola. Por eso sale de aquí también:
--   - 'pendientes' ya no va en cada jugador (el estado del pago es asunto de
--     administración, que lo ve en la lista de inscritos);
--   - 'total' cuenta solo a quienes salen con su nombre (acepta_publicidad):
--     de los demás no se publica nada, ni cuántos son.
-- Quién entra en la lista no cambia: activa, jugador, y pago verificado o
-- aceptada. Los permisos (anon y authenticated) siguen como estaban: un
-- create or replace no los toca.
create or replace function public.metropolitano_quien_viene()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with j as (
    select m.*, t
      from public.metropolitano_inscripciones m, unnest(m.torneos) t
     where m.estado = 'activa' and (m.pago_estado = 'verificado' or m.aceptada) and m.rol = 'jugador'
       and m.acepta_publicidad)
  select coalesce(jsonb_object_agg(x.t, jsonb_build_object('total', x.total, 'lista', x.lista)), '{}'::jsonb)
    from (select j.t, count(*) total,
                 jsonb_agg(jsonb_build_object('nombre', j.nombre || ' ' || j.apellidos, 'titulo', j.titulo,
                     'fed', coalesce(j.federacion, case when j.origen = 'cr' then 'CRC' end),
                     'elo', case when j.t = 'BLITZ' then j.elo_blitz else j.elo_estandar end,
                     'delegacion', coalesce(j.delegacion, j.club))
                   order by (case when j.t = 'BLITZ' then j.elo_blitz else j.elo_estandar end) desc nulls last, j.apellidos) lista
            from j group by j.t) x;
$function$;
