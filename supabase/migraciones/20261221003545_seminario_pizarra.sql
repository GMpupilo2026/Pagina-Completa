-- La pizarra del seminario (20/12/2026).
--
-- El instructor pidió poder rayar la diapositiva desde su espacio, como en
-- una pizarra, y que los árbitros lo vean. Los trazos se guardan en la fila de
-- la sala, así llegan por el mismo Realtime de seminario_salas que ya escucha
-- cada árbitro (y que ya tiene su RLS y sus dos pasos): no hace falta otro
-- canal, y un canal de broadcast abierto dejaría que cualquier árbitro
-- dibujara en la pantalla de los demás.
--
-- 1. seminario_salas.pizarra: {"tema": …, "d": n.º de diapositiva,
--    "trazos": [{"c": color, "g": grosor, "p": [[x, y], …]}]}, con x e y de 0
--    a 1000 sobre la lámina. La página solo la pinta si tema y d son los de la
--    diapositiva que se ve: al cambiar de diapositiva, los trazos se quedan
--    en la que se hicieron. Tope de tamaño para que la fila no crezca sin fin.
-- 2. seminario_pizarra(p_sala, p_pizarra): solo el instructor de la sala
--    abierta (interno.seminario_mia_abierta). Con null borra.
--
-- Seguridad: SECURITY DEFINER con search_path vacío, revoke de public y anon.
-- No hay política de escritura nueva: solo escribe la función.

alter table public.seminario_salas
  add column pizarra jsonb
  check (pizarra is null or (jsonb_typeof(pizarra) = 'object' and octet_length(pizarra::text) <= 200000));
comment on column public.seminario_salas.pizarra is
  'Lo que el instructor dibujó sobre una diapositiva: {tema, d, trazos:[{c, g, p}]}. La escribe solo seminario_pizarra.';

create function public.seminario_pizarra(p_sala uuid, p_pizarra jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform interno.seminario_mia_abierta(p_sala);
  if p_pizarra is not null and (
       jsonb_typeof(p_pizarra) <> 'object'
       or jsonb_typeof(p_pizarra->'trazos') is distinct from 'array'
       or jsonb_array_length(p_pizarra->'trazos') > 400
       or octet_length(p_pizarra::text) > 200000) then
    raise exception 'La pizarra no es válida o es demasiado grande: borra un poco.';
  end if;
  update public.seminario_salas set pizarra = p_pizarra, actualizada_en = now()
   where id = p_sala;
end;
$$;
revoke execute on function public.seminario_pizarra(uuid, jsonb) from public, anon;
grant execute on function public.seminario_pizarra(uuid, jsonb) to authenticated;
