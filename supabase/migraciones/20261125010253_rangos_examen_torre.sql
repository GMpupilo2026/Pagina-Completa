-- El examen de Torre y su umbral nuevo.
--
-- Decisiones del dueño (24/11/2026):
-- * El rango Torre pide 10 000 puntos ganados (eran 7000). Quien ya es Torre
--   no baja por esto: igual rinde los exámenes de sus rangos como todos.
--   La otra copia del umbral está en js/rangos.js (verificar-rangos-examen.js
--   compara las dos).
-- * El examen de Torre suma a sus 10 de táctica (1500-1799):
--     - el mate de alfil y caballo contra el rey solo, 6 minutos, OBLIGATORIO
--       como los demás finales (hasta 33 jugadas; el rey se defiende con la
--       heurística de «Con lo justo», que huye de las esquinas del color del
--       alfil: su tabla exacta tarda unos 13 s y no cabe en la función);
--     - dos preguntas de «La única jugada» de Rey y peón: solo una jugada
--       gana (la oposición, las casillas clave). Son de jugada, como las
--       tácticas, y van en el banco con su propia forma compacta
--       {"t":"kp1","f":fen,"j":[[desde, hasta]],"s":jugada}.

-- ---------------- El umbral ----------------
create or replace function interno.umbral_rango(p_rango text)
returns integer language sql immutable set search_path to '' as $$
  select case p_rango when 'peon' then 0 when 'caballo' then 1000 when 'alfil' then 3000
                      when 'torre' then 10000 when 'dama_rey' then 15000 when 'dragon' then 30000 end;
$$;
revoke all on function interno.umbral_rango(text) from public, anon, authenticated;

-- ---------------- Las preguntas: alfil y caballo, y «La única jugada» ----------------
create or replace function interno.pregunta_de_rango(p_item jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select case
  when p_item->>'t' = 'mate' then
    jsonb_build_object(
      'tipo', 'mate', 'banco', 'mate',
      'area', case p_item->>'fin' when 'q' then 'Mate de dama' when 'rr' then 'Mate de dos torres'
                                  when 'r' then 'Mate de torre' when 'bb' then 'Mate de dos alfiles'
                                  when 'bn' then 'Mate de alfil y caballo' when 'kp' then 'Rey y peón' end,
      'peso', 2,
      'visible', jsonb_build_object(
        'enunciado', case p_item->>'fin'
          when 'kp' then 'Esta posición se gana: corona el peón en menos de 3 minutos. El rey negro se defiende solo; '
                         || 'si dejas escapar la victoria, lo ahogas o se come el peón o la pieza nueva, son tablas.'
          else 'Da mate con ' || case p_item->>'fin' when 'q' then 'la dama y el rey' when 'rr' then 'las dos torres'
                                                     when 'r' then 'la torre y el rey' when 'bb' then 'los dos alfiles y el rey'
                                                     when 'bn' then 'el alfil, el caballo y el rey' end
               || ' en menos de ' || case p_item->>'fin' when 'bn' then '6' when 'bb' then '4' when 'r' then '3' else '2' end
               || ' minutos. El rey negro se defiende solo; si lo ahogas, son tablas.' end,
        'fen', p_item->>'f'),
      'clave', jsonb_build_object('final', p_item->>'fin',
        'segundos', case p_item->>'fin' when 'bn' then 360 when 'bb' then 240 when 'r' then 180 when 'kp' then 180 else 120 end))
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

-- ---------------- Armar: 10 de táctica, las de rey y peón y los finales ----------------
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
  v_unicas integer;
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
  -- «La única jugada» de rey y peón: dos, si el rango las tiene.
  select least(2, count(*))::integer into v_unicas from interno.rango_examen_banco where rango = v_sig and item->>'t' = 'kp1';

  insert into public.examenes (profesor_id, alumno_id, titulo, instrucciones, minutos, vence_at, salidas_permitidas)
  values (v_prof, p_alumno, 'Examen de rango: ' || interno.nombre_rango(v_sig),
          case when v_verifica
            then 'Los rangos ahora se ganan con un examen, y te toca rendir los de los rangos que ya tienes, empezando por abajo. '
                 || 'Este es el de ' || interno.nombre_rango(v_sig) || ': diez ejercicios de táctica'
            else 'Juntaste los puntos para subir a ' || interno.nombre_rango(v_sig) || '. Diez ejercicios de táctica' end
          || case when v_unicas > 0 then ', ' || v_unicas || ' de rey y peón (solo una jugada gana)' else '' end
          || case when v_finales = 1 then ' y un final contra el servidor (' || v_nombres || '), con su reloj'
                  when v_finales > 1 then ' y ' || v_finales || ' finales contra el servidor (' || v_nombres || '), cada uno con su reloj' else '' end
          || '. Se aprueba con el 90 %' || case when v_finales = 1 then ' y ganando el final' when v_finales > 1 then ' y ganando todos los finales' else '' end || '. '
          || case when v_verifica
            then 'Si lo apruebas, sigues en tu rango y recibes el diploma de ' || interno.nombre_rango(v_sig) || '. '
                 || 'Si no, quedas en el rango ' || interno.nombre_rango(interno.rango_anterior(v_sig))
                 || ' y lo vuelves a intentar cuando juntes 500 puntos más.'
            else 'Si lo apruebas, subes de rango y recibes tu diploma. Si no, se te restan 500 puntos del avance y, cuando juntes 500 puntos más, te sale otra vez.' end,
          20 + 2 * v_unicas + v_min, now() + interval '7 days', 2)
  returning id into v_examen;

  insert into public.examen_items (examen_id, orden, tipo, banco, item_id, area, peso, visible, clave)
  select v_examen, row_number() over (order by b.grupo, b.azar) - 1, q->>'tipo', q->>'banco', b.item_id, q->>'area',
         (q->>'peso')::integer, q->'visible', q->'clave'
    from (
      (select 0 grupo, random() azar, item_id, interno.pregunta_de_rango(item) q
         from interno.rango_examen_banco where rango = v_sig and item->>'t' is null order by random() limit 10)
      union all
      (select 1, random(), item_id, interno.pregunta_de_rango(item)
         from interno.rango_examen_banco where rango = v_sig and item->>'t' = 'kp1' order by random() limit 2)
      union all
      (select distinct on (item->>'fin') 2, random(), item_id, interno.pregunta_de_rango(item)
         from interno.rango_examen_banco where rango = v_sig and item->>'t' = 'mate' order by item->>'fin', random())
    ) b;

  insert into public.rango_examenes (examen_id, alumno_id, rango, verifica) values (v_examen, p_alumno, v_sig, v_verifica);
  return v_examen;
end;
$$;
revoke all on function interno.revisar_examen_rango(uuid) from public, anon, authenticated;
