-- Ejercicios por tema: más ejercicios a la altura del alumno, del banco
-- grande. Ver «El banco grande: ejercicios a tu nivel sin tope» en
-- docs/decisiones/entrenamiento.md.
--
-- La página trabajaba solo con entreno/data/temas.json: unos 100 ejercicios
-- por tema, y de 2000 para arriba unos 13 por tema. Al alumno fuerte se le
-- acababan los de su nivel y la página le daba «cualquiera sin resolver», o
-- sea los fáciles. La tabla «Ejercicios Lichess» (343 mil, CC0) ya estaba en
-- la base y la página no la usaba.
--
-- * public.ejercicios_a_mi_nivel(tema, desde, hasta, cuántos) devuelve
--   ejercicios de ese tema con rating en [desde, hasta), sorteados. Con el
--   tema nulo, de cualquier tema (la «Mezcla equilibrada»). Solo los de
--   calidad: popularidad ≥ 85 y al menos 500 partidas jugadas, el mismo
--   criterio de entreno/data/sumar_finales_dificiles.py (uno difícil y poco
--   jugado puede tener la dificultad mal medida o una segunda solución que
--   nadie reportó).
--
-- * Devuelve las filas como vienen de Lichess (FEN antes de la jugada del
--   rival, Moves en UCI). La página las reproduce con chess.js antes de
--   mostrarlas, y la que no cuadra se descarta: ninguna posición se da por
--   buena sin comprobar.
--
-- * SECURITY INVOKER: la tabla ya tiene su política de lectura pública, no
--   hay nada de nadie adentro. Aun así solo la llama quien tiene sesión (la
--   página la exige): se le quita a public y a anon.
--
-- * A lo sumo 50 por llamada: es una tanda para seguir resolviendo, no una
--   forma de bajarse la tabla.
--
-- * Los dos índices: sin ellos cada pedido recorría las 343 mil filas. Los
--   temas vienen en un texto separado por espacios; el índice GIN va sobre
--   ese texto partido, y la función pregunta con la misma expresión.

create index if not exists ejercicios_lichess_temas_idx
  on public."Ejercicios Lichess" using gin (string_to_array("Themes", ' '));

create index if not exists ejercicios_lichess_rating_idx
  on public."Ejercicios Lichess" ("Rating");

create or replace function public.ejercicios_a_mi_nivel(
  p_tema text, p_desde integer, p_hasta integer, p_cuantos integer default 20)
 returns table(id text, fen text, moves text, rating integer, themes text, game text)
 language plpgsql
 stable
 security invoker
 set search_path to 'public'
as $function$
declare
  v_cuantos integer := least(greatest(coalesce(p_cuantos, 20), 1), 50);
begin
  if p_tema is null then
    return query
      select e."PuzzleId", e."FEN", e."Moves", e."Rating"::integer, e."Themes", e."GameUrl"
        from "Ejercicios Lichess" e
       where e."Rating" >= p_desde and e."Rating" < p_hasta
         and e."Popularity" >= 85 and e."NbPlays" >= 500
       order by random()
       limit v_cuantos;
  else
    return query
      select e."PuzzleId", e."FEN", e."Moves", e."Rating"::integer, e."Themes", e."GameUrl"
        from "Ejercicios Lichess" e
       where string_to_array(e."Themes", ' ') @> array[p_tema]
         and e."Rating" >= p_desde and e."Rating" < p_hasta
         and e."Popularity" >= 85 and e."NbPlays" >= 500
       order by random()
       limit v_cuantos;
  end if;
end;
$function$;

revoke execute on function public.ejercicios_a_mi_nivel(text, integer, integer, integer) from public, anon;
grant execute on function public.ejercicios_a_mi_nivel(text, integer, integer, integer) to authenticated;