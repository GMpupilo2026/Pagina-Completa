-- Las instrucciones del examen nombran sus finales en minúscula: con lower()
-- entero salía «final de lucena». Ahora baja solo la primera letra
-- («final de Lucena», «mate de dama»). El resto de la función, igual que en
-- 20261125022756_rangos_examen_dama_rey.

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
         string_agg(lower(left(q->>'area', 1)) || substr(q->>'area', 2), ', ' order by fin)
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
