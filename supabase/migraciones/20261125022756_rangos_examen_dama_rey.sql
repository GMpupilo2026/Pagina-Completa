-- El examen de Dama o Rey.
--
-- Decisión del dueño (24/11/2026): a sus 10 de táctica (1800-2099) se suman
-- * la posición de Lucena contra el servidor (final «krp», 5 minutos,
--   OBLIGATORIA como los demás finales): coronar con el final todavía
--   ganado. No hay tabla propia para torres y peones, así que examen-mate le
--   pregunta cada jugada a la tabla de finales de Lichess
--   (tablebase.lichess.ovh, exacta hasta 7 piezas; solo viaja la posición).
--   Si la tabla no contesta, la pregunta queda «anulada»: cuenta como
--   acertada, porque la culpa no es del alumno y un final obligatorio
--   perdido por eso le haría reprobar el examen entero;
-- * dos de «Aguanta» (la única defensa, comprobada con Stockfish) y dos de
--   «El Detective» (¿qué jugada se acaba de hacer?, una sola posible), con su
--   forma compacta en el banco: {"t":"agu",…} y {"t":"det",…}.

-- ---------------- «anulada» ----------------
alter table public.examen_mate_partidas drop constraint examen_mate_partidas_resultado_check;
alter table public.examen_mate_partidas add constraint examen_mate_partidas_resultado_check
  check (resultado in ('mate', 'corona', 'tiempo', 'tablas', 'anulada'));

create or replace function interno.mate_finalizar(p_item uuid, p_resultado text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  p public.examen_mate_partidas;
  it public.examen_items;
  -- «anulada»: el servicio de la tabla no contestó; no se le resta al alumno.
  v_bien boolean := p_resultado in ('mate', 'corona', 'anulada');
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
  if p_resultado in ('mate', 'corona', 'tablas', 'anulada') then perform interno.mate_finalizar(p_item, p_resultado); end if;
  return public.mate_estado(p_item, p_alumno);
end;
$$;
revoke execute on function public.mate_registrar(uuid, uuid, text, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.mate_registrar(uuid, uuid, text, text, jsonb, text, text) to service_role;

-- ---------------- Las preguntas: Lucena, Aguanta y Detective ----------------
create or replace function interno.pregunta_de_rango(p_item jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select case
  when p_item->>'t' = 'mate' then
    jsonb_build_object(
      'tipo', 'mate', 'banco', 'mate',
      'area', case p_item->>'fin' when 'q' then 'Mate de dama' when 'rr' then 'Mate de dos torres'
                                  when 'r' then 'Mate de torre' when 'bb' then 'Mate de dos alfiles'
                                  when 'bn' then 'Mate de alfil y caballo' when 'kp' then 'Rey y peón'
                                  when 'krp' then 'Final de Lucena' end,
      'peso', 2,
      'visible', jsonb_build_object(
        'enunciado', case p_item->>'fin'
          when 'kp' then 'Esta posición se gana: corona el peón en menos de 3 minutos. El rey negro se defiende solo; '
                         || 'si dejas escapar la victoria, lo ahogas o se come el peón o la pieza nueva, son tablas.'
          when 'krp' then 'La posición de Lucena se gana: corona el peón en menos de 5 minutos con el final todavía ganado. '
                          || 'El negro se defiende con la tabla de finales; si una jugada deja escapar la victoria, son tablas.'
          else 'Da mate con ' || case p_item->>'fin' when 'q' then 'la dama y el rey' when 'rr' then 'las dos torres'
                                                     when 'r' then 'la torre y el rey' when 'bb' then 'los dos alfiles y el rey'
                                                     when 'bn' then 'el alfil, el caballo y el rey' end
               || ' en menos de ' || case p_item->>'fin' when 'bn' then '6' when 'bb' then '4' when 'r' then '3' else '2' end
               || ' minutos. El rey negro se defiende solo; si lo ahogas, son tablas.' end,
        'fen', p_item->>'f'),
      'clave', jsonb_build_object('final', p_item->>'fin',
        'segundos', case p_item->>'fin' when 'bn' then 360 when 'krp' then 300 when 'bb' then 240
                                        when 'r' then 180 when 'kp' then 180 else 120 end))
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

-- ---------------- Armar: táctica, las preguntas propias del rango y los finales ----------------
create or replace function interno.revisar_examen_rango(p_alumno uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_pend uuid;
  v_actual text;
  v_sig text;
  v_verifica boolean;
  v_ultimo integer;
  v_prof uuid;
  v_examen uuid;
  v_finales integer;
  v_min integer;
  v_nombres text;
  v_propias integer;
  v_texto_propias text;
begin
  if p_alumno is null or coalesce((select role from public.profiles where id = p_alumno), '') <> 'alumno' then
    return null;
  end if;
  select examen_id into v_pend from public.rango_examenes where alumno_id = p_alumno and resultado = 'pendiente';
  if v_pend is not null then
    if interno.resolver_examen_rango(v_pend) = 'pendiente' then return v_pend; end if;
  end if;

  -- Reprobó hace poco: el siguiente examen, cuando junte 500 puntos más.
  select puntos_al_resolver into v_ultimo from public.rango_examenes
   where alumno_id = p_alumno and resultado = 'reprobado' order by resuelto_at desc nulls last limit 1;
  if v_ultimo is not null and interno.puntos_ganados(p_alumno) < v_ultimo + 500 then return null; end if;

  -- Primero, los rangos que ya tiene y no rindió; después, el siguiente por puntos.
  v_sig := interno.rango_por_verificar(p_alumno);
  v_verifica := v_sig is not null;
  if not v_verifica then
    v_actual := coalesce((select rango from public.rangos_alumno where alumno_id = p_alumno), 'peon');
    v_sig := interno.rango_siguiente(v_actual);
    if v_sig is null or interno.puntos_para_rango(p_alumno) < interno.umbral_rango(v_sig) then
      return null;
    end if;
  end if;
  if not exists (select 1 from interno.rango_examen_banco where rango = v_sig and item->>'t' is null) then return null; end if;

  select x into v_prof from interno.profesores_de(p_alumno) x order by x limit 1;
  if v_prof is null then
    select a.supervisor_id into v_prof from public.academia_miembros m join public.academias a on a.id = m.academia_id
     where m.persona_id = p_alumno and a.supervisor_id is not null order by a.nombre limit 1;
  end if;
  if v_prof is null then return null; end if;

  -- Los finales del rango (uno de cada uno), su reloj y sus nombres para las instrucciones.
  select count(*), coalesce(sum(ceil(((q->'clave'->>'segundos')::integer) / 60.0) + 1), 0)::integer,
         string_agg(lower(q->>'area'), ', ' order by fin)
    into v_finales, v_min, v_nombres
    from (select distinct on (item->>'fin') item->>'fin' fin, interno.pregunta_de_rango(item) q
            from interno.rango_examen_banco where rango = v_sig and item->>'t' = 'mate' order by item->>'fin') f;
  -- Las preguntas propias del rango, dos de cada tipo que tenga: rey y peón
  -- (Torre), defensa y análisis retrógrado (Dama o Rey).
  select coalesce(sum(n), 0)::integer,
         coalesce(string_agg(', ' || n || case t when 'kp1' then ' de rey y peón (solo una jugada gana)'
                                                 when 'agu' then ' de defensa (la única que aguanta)'
                                                 when 'det' then ' de análisis retrógrado (qué jugada se acaba de hacer)' end, '' order by t), '')
    into v_propias, v_texto_propias
    from (select item->>'t' t, least(2, count(*))::integer n from interno.rango_examen_banco
           where rango = v_sig and item->>'t' in ('kp1', 'agu', 'det') group by item->>'t') x;

  insert into public.examenes (profesor_id, alumno_id, titulo, instrucciones, minutos, vence_at, salidas_permitidas)
  values (v_prof, p_alumno, 'Examen de rango: ' || interno.nombre_rango(v_sig),
          case when v_verifica
            then 'Los rangos ahora se ganan con un examen, y te toca rendir los de los rangos que ya tienes, empezando por abajo. '
                 || 'Este es el de ' || interno.nombre_rango(v_sig) || ': diez ejercicios de táctica'
            else 'Juntaste los puntos para subir a ' || interno.nombre_rango(v_sig) || '. Diez ejercicios de táctica' end
          || v_texto_propias
          || case when v_finales = 1 then ' y un final contra el servidor (' || v_nombres || '), con su reloj'
                  when v_finales > 1 then ' y ' || v_finales || ' finales contra el servidor (' || v_nombres || '), cada uno con su reloj' else '' end
          || '. Se aprueba con el 90 %' || case when v_finales = 1 then ' y ganando el final' when v_finales > 1 then ' y ganando todos los finales' else '' end || '. '
          || case when v_verifica
            then 'Si lo apruebas, sigues en tu rango y recibes el diploma de ' || interno.nombre_rango(v_sig) || '. '
                 || 'Si no, quedas en el rango ' || interno.nombre_rango(interno.rango_anterior(v_sig))
                 || ' y lo vuelves a intentar cuando juntes 500 puntos más.'
            else 'Si lo apruebas, subes de rango y recibes tu diploma. Si no, se te restan 500 puntos del avance y, cuando juntes 500 puntos más, te sale otra vez.' end,
          20 + 2 * v_propias + v_min, now() + interval '7 days', 2)
  returning id into v_examen;

  insert into public.examen_items (examen_id, orden, tipo, banco, item_id, area, peso, visible, clave)
  select v_examen, row_number() over (order by b.grupo, b.azar) - 1, q->>'tipo', q->>'banco', b.item_id, q->>'area',
         (q->>'peso')::integer, q->'visible', q->'clave'
    from (
      (select 0 grupo, random() azar, item_id, interno.pregunta_de_rango(item) q
         from interno.rango_examen_banco where rango = v_sig and item->>'t' is null order by random() limit 10)
      union all
      (select 1, azar, item_id, q from (
         select random() azar, item_id, interno.pregunta_de_rango(item) q,
                row_number() over (partition by item->>'t' order by random()) n
           from interno.rango_examen_banco where rango = v_sig and item->>'t' in ('kp1', 'agu', 'det')) p
        where n <= 2)
      union all
      (select distinct on (item->>'fin') 2, random(), item_id, interno.pregunta_de_rango(item)
         from interno.rango_examen_banco where rango = v_sig and item->>'t' = 'mate' order by item->>'fin', random())
    ) b;

  insert into public.rango_examenes (examen_id, alumno_id, rango, verifica) values (v_examen, p_alumno, v_sig, v_verifica);
  return v_examen;
end;
$$;
revoke all on function interno.revisar_examen_rango(uuid) from public, anon, authenticated;
