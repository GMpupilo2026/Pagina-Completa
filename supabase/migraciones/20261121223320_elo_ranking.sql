-- El ranking del Elo interno, por modalidad.
--
-- Quién va arriba en una modalidad, entre la gente de MIS academias: las
-- academias son privadas y un ranking es justo la clase de lista que no pasa
-- por una relación directa, así que se acota con gente_de_mis_academias()
-- (quien administra ve a todos; quien no tiene academia, a los que tampoco).
-- La RLS de elo_juego no alcanza para esto —a cada quien le deja ver lo suyo
-- y lo de sus alumnos—, por eso es una función que valida.
--
-- Sale quien jugó al menos una partida que contó en esa modalidad. Los 50
-- primeros y, siempre, uno mismo aunque esté más abajo. Con el mismo Elo
-- (redondeado, que es el que se ve) se comparte el puesto. El nombre es el de
-- la persona, nunca su correo.
create function public.elo_ranking(p_variant text)
 returns table (player_id uuid, nombre text, elo integer, partidas integer, puesto integer, soy_yo boolean)
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  with yo as (select auth.uid() as id),
  tabla as (
    select e.player_id, round(e.elo)::integer as elo, e.partidas,
           (rank() over (order by round(e.elo) desc))::integer as puesto
      from public.elo_juego e
     where e.variant = p_variant and e.partidas > 0
       and (select y.id from yo y) is not null
       and e.player_id in (select interno.gente_de_mis_academias())
  )
  select t.player_id, coalesce(nullif(btrim(p.full_name), ''), 'Alumno'), t.elo, t.partidas, t.puesto,
         t.player_id = (select y.id from yo y)
    from tabla t
    join public.profiles p on p.id = t.player_id
   where t.puesto <= 50 or t.player_id = (select y.id from yo y)
   order by t.puesto, t.partidas desc, 2;
$function$;
revoke execute on function public.elo_ranking(text) from public, anon;
grant execute on function public.elo_ranking(text) to authenticated;
