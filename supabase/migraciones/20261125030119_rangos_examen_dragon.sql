-- El examen de Dragón.
--
-- Decisión del dueño (24/11/2026): a sus 10 de táctica (2100-2700) se suman
-- dos finales OBLIGATORIOS contra el servidor, arbitrados con la tabla de
-- finales de Lichess como Lucena (5 minutos cada uno):
-- * dama contra peón en séptima («qp», con blancas): «gana» al comerse el
--   peón con el final todavía ganado (o «mate»); si una jugada deja escapar
--   la victoria, «tablas»;
-- * la defensa de Philidor («phil», el alumno juega con NEGRAS): «salva» si
--   aguanta 20 jugadas sin que la tabla diga que las blancas ganan, o si
--   llega antes a unas tablas o se come el peón; «pierde» si la posición se
--   pierde.
-- «gana» y «salva» cuentan como acertar; «pierde», como fallar.

alter table public.examen_mate_partidas drop constraint examen_mate_partidas_resultado_check;
alter table public.examen_mate_partidas add constraint examen_mate_partidas_resultado_check
  check (resultado in ('mate', 'corona', 'gana', 'salva', 'tiempo', 'tablas', 'pierde', 'anulada'));
comment on table public.examen_mate_partidas is
  'Un final de un examen de rango (mate, coronar, ganar el peón o salvar las tablas), jugado contra el servidor (Edge Function examen-mate). El reloj (clave.segundos) corre desde empezo_at; la escriben solo mate_estado()/mate_registrar() con la clave de servicio.';

create or replace function interno.mate_finalizar(p_item uuid, p_resultado text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  p public.examen_mate_partidas;
  it public.examen_items;
  -- «anulada»: el servicio de la tabla no contestó; no se le resta al alumno.
  v_bien boolean := p_resultado in ('mate', 'corona', 'gana', 'salva', 'anulada');
begin
  update public.examen_mate_partidas set terminado_at = now(), resultado = p_resultado
   where item_id = p_item and terminado_at is null
   returning * into p;
  if p.item_id is null then return; end if;
  select * into it from public.examen_items where id = p_item;
  insert into public.examen_respuestas (item_id, examen_id, respuesta, correcta, puntos, segundos)
  values (p_item, p.examen_id,
          jsonb_build_object('resultado', p_resultado, 'jugadas', p.jugadas),
          v_bien, case when v_bien then it.peso else 0 end,
          greatest(0, extract(epoch from (now() - p.empezo_at))::integer))
  on conflict (item_id) do nothing;
end;
$$;
revoke all on function interno.mate_finalizar(uuid, text) from public, anon, authenticated;

create or replace function public.mate_registrar(p_item uuid, p_alumno uuid, p_fen_antes text, p_fen_despues text,
                                                 p_jugada jsonb, p_posicion text, p_resultado text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  p public.examen_mate_partidas;
  it public.examen_items;
  e public.examenes;
begin
  select * into p from public.examen_mate_partidas where item_id = p_item for update;
  if p.item_id is null or p.alumno_id is distinct from p_alumno then return jsonb_build_object('error', 'No hay partida.'); end if;
  if p.terminado_at is not null then return public.mate_estado(p_item, p_alumno); end if;
  if p.fen <> p_fen_antes then return jsonb_build_object('error', 'La posición cambió: vuelve a cargar la pregunta.'); end if;
  select * into it from public.examen_items where id = p_item;
  select * into e from public.examenes where id = p.examen_id;
  -- El reloj de la base: llegar tarde es perderla, aunque la jugada fuera mate.
  if now() - p.empezo_at > make_interval(secs => coalesce((it.clave->>'segundos')::integer, 120))
     or e.estado <> 'en_curso' or (e.termina_at is not null and now() > e.termina_at) then
    perform interno.mate_finalizar(p_item, 'tiempo');
    return public.mate_estado(p_item, p_alumno);
  end if;
  update public.examen_mate_partidas
     set fen = p_fen_despues, jugadas = jugadas || jsonb_build_array(p_jugada), posiciones = posiciones || to_jsonb(p_posicion)
   where item_id = p_item;
  if p_resultado in ('mate', 'corona', 'gana', 'salva', 'tablas', 'pierde', 'anulada') then
    perform interno.mate_finalizar(p_item, p_resultado);
  end if;
  return public.mate_estado(p_item, p_alumno);
end;
$$;
revoke execute on function public.mate_registrar(uuid, uuid, text, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.mate_registrar(uuid, uuid, text, text, jsonb, text, text) to service_role;

-- ---------------- Las preguntas: dama contra peón y Philidor ----------------
create or replace function interno.pregunta_de_rango(p_item jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select case
  when p_item->>'t' = 'mate' then
    jsonb_build_object(
      'tipo', 'mate', 'banco', 'mate',
      'area', case p_item->>'fin' when 'q' then 'Mate de dama' when 'rr' then 'Mate de dos torres'
                                  when 'r' then 'Mate de torre' when 'bb' then 'Mate de dos alfiles'
                                  when 'bn' then 'Mate de alfil y caballo' when 'kp' then 'Rey y peón'
                                  when 'krp' then 'Final de Lucena' when 'qp' then 'Dama contra peón'
                                  when 'phil' then 'Defensa de Philidor' end,
      'peso', 2,
      'visible', jsonb_build_object(
        'enunciado', case p_item->>'fin'
          when 'kp' then 'Esta posición se gana: corona el peón en menos de 3 minutos. El rey negro se defiende solo; '
                         || 'si dejas escapar la victoria, lo ahogas o se come el peón o la pieza nueva, son tablas.'
          when 'krp' then 'La posición de Lucena se gana: corona el peón en menos de 5 minutos con el final todavía ganado. '
                          || 'El negro se defiende con la tabla de finales; si una jugada deja escapar la victoria, son tablas.'
          when 'qp' then 'Dama contra peón en séptima: esta posición se gana. Cómete el peón (o da mate) en menos de 5 minutos '
                         || 'con el final todavía ganado. El negro se defiende con la tabla de finales; si una jugada deja escapar la victoria, son tablas.'
          when 'phil' then 'La defensa de Philidor: juegas con las negras y la posición son tablas. Aguanta 20 jugadas sin perderla, '
                           || 'en menos de 5 minutos (o llega antes a unas tablas). Las blancas atacan con la tabla de finales; '
                           || 'si una jugada tuya deja la posición perdida, la pregunta vale cero.'
          else 'Da mate con ' || case p_item->>'fin' when 'q' then 'la dama y el rey' when 'rr' then 'las dos torres'
                                                     when 'r' then 'la torre y el rey' when 'bb' then 'los dos alfiles y el rey'
                                                     when 'bn' then 'el alfil, el caballo y el rey' end
               || ' en menos de ' || case p_item->>'fin' when 'bn' then '6' when 'bb' then '4' when 'r' then '3' else '2' end
               || ' minutos. El rey negro se defiende solo; si lo ahogas, son tablas.' end,
        'fen', p_item->>'f'),
      'clave', jsonb_build_object('final', p_item->>'fin',
        'segundos', case p_item->>'fin' when 'bn' then 360 when 'krp' then 300 when 'qp' then 300 when 'phil' then 300
                                        when 'bb' then 240 when 'r' then 180 when 'kp' then 180 else 120 end))
  when p_item->>'t' = 'kp1' then
    jsonb_build_object(
      'tipo', 'jugada', 'banco', 'peones', 'area', 'Rey y peón', 'peso', 2,
      'visible', jsonb_build_object(
        'enunciado', 'Juegan las blancas: solo una jugada gana. ¿Cuál?',
        'fen', p_item->>'f',
        'explica', 'Rey y peón. La única que gana: ' || (p_item->>'s')
                   || '. Calculado con la tabla completa de rey y peón contra rey: con cualquier otra son tablas.'),
      'clave', jsonb_build_object('jugadas',
        (select coalesce(jsonb_agg(jsonb_build_object('from', j->>0, 'to', j->>1)), '[]'::jsonb) from jsonb_array_elements(p_item->'j') j)))
  when p_item->>'t' = 'agu' then
    jsonb_build_object(
      'tipo', 'jugada', 'banco', 'aguanta', 'area', 'Defensa', 'peso', 3,
      'visible', jsonb_build_object(
        'enunciado', 'Juegan las ' || case split_part(p_item->>'f', ' ', 2) when 'w' then 'blancas' else 'negras' end
                     || ': el rival amenaza algo serio. Encuentra la única defensa.',
        'fen', p_item->>'f',
        'explica', 'Defensa. La amenaza era ' || (p_item->>'a') || '; la única jugada que la frena es ' || (p_item->>'s')
                   || '. Comprobado con Stockfish: con cualquier otra se pierde material o hay mate.'),
      'clave', jsonb_build_object('jugadas',
        (select coalesce(jsonb_agg(jsonb_build_object('from', j->>0, 'to', j->>1)), '[]'::jsonb) from jsonb_array_elements(p_item->'j') j)))
  when p_item->>'t' = 'det' then
    jsonb_build_object(
      'tipo', 'opcion_tablero', 'banco', 'detective', 'area', 'Análisis retrógrado', 'peso', 3,
      'visible', jsonb_build_object(
        'enunciado', 'Juegan las ' || case split_part(p_item->>'f', ' ', 2) when 'w' then 'blancas' else 'negras' end
                     || ', en jaque. ¿Cuál fue la última jugada de las '
                     || case split_part(p_item->>'f', ' ', 2) when 'w' then 'negras' else 'blancas' end
                     || '? Solo una de estas es posible.',
        'opciones', p_item->'o',
        'fen', p_item->>'f',
        'explica', 'Análisis retrógrado. ' || (p_item->>'x')),
      'clave', jsonb_build_object('correcta', p_item->>'c'))
  else
    jsonb_build_object(
      'tipo', 'jugada', 'banco', 'tactica', 'area', p_item->>'a', 'peso', (p_item->>'p')::integer,
      'visible', jsonb_build_object(
        'enunciado', 'Juegan las ' || case split_part(p_item->>'f', ' ', 2) when 'w' then 'blancas' else 'negras' end
                     || ': ' || case when (p_item->>'m')::integer = 1 then 'encuentra el mate' else 'encuentra la mejor jugada' end || '.',
        'fen', p_item->>'f',
        'explica', (p_item->>'a') || '. La solución: ' || (p_item->>'s') || ' — Ejercicio de Lichess de dificultad ' || (p_item->>'r') || '.'),
      'clave', jsonb_build_object('jugadas',
        (select coalesce(jsonb_agg(jsonb_build_object('from', j->>0, 'to', j->>1)), '[]'::jsonb) from jsonb_array_elements(p_item->'j') j)))
  end;
$$;
revoke all on function interno.pregunta_de_rango(jsonb) from public, anon, authenticated;
