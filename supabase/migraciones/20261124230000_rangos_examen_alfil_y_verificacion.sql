-- Los exámenes de rango: el de Alfil con sus tres finales, y todos rinden los
-- rangos que ya tienen.
--
-- Decisiones del dueño (24/11/2026):
-- * El examen de Alfil suma a sus 10 de táctica (1200-1499) tres finales
--   contra el servidor, OBLIGATORIOS como los mates de Caballo:
--     - mate con rey y torre contra rey (3 minutos; el rey se defiende con la
--       distancia exacta al mate, como con la dama);
--     - mate con los dos alfiles (4 minutos; el rey de «Con lo justo»);
--     - rey y peón contra rey desde una posición ganada: coronar sin dejar
--       escapar la victoria (3 minutos). Aprueba al coronar con la pieza
--       nueva viva y sin ahogado; dejar escapar la victoria son tablas.
--   El reloj de cada final va en su clave (`segundos`), ya no fijo en 120.
-- * Los rangos se ganaban juntando puntos hasta el 18/11 y nadie rindió un
--   examen. Ahora TODOS rinden los de los rangos que ya tienen, de abajo
--   hacia arriba, y van juntando los diplomas: un Torre rinde primero el de
--   Caballo, después el de Alfil y después el de Torre. Es un examen de
--   verificación (`rango_examenes.verifica`):
--     - si lo aprueba, sigue en su rango y recibe el diploma de ese rango;
--     - si lo reprueba, queda en el rango de ABAJO del examen que reprobó
--       (Torre que reprueba Caballo queda en Peón: conserva solo lo que
--       demostró), y desde ahí sigue el camino normal.
-- * Reintentar, en los dos casos, pide juntar 500 puntos ganados después de
--   reprobar (`puntos_al_resolver`). Antes bastaba con la resta de 500 del
--   avance, pero a quien baja de Torre a Peón el avance le sobra: sin esta
--   regla le volvería a salir el examen en el acto. La resta del avance
--   sigue igual.

-- ---------------- Rey y peón: «corona» también es acertar ----------------
alter table public.examen_mate_partidas drop constraint examen_mate_partidas_resultado_check;
alter table public.examen_mate_partidas add constraint examen_mate_partidas_resultado_check
  check (resultado in ('mate', 'corona', 'tiempo', 'tablas'));
comment on table public.examen_mate_partidas is
  'Un final de un examen de rango (mate contra el rey solo, o coronar en rey y peón), jugado contra el servidor (Edge Function examen-mate). El reloj (clave.segundos) corre desde empezo_at; la escriben solo mate_estado()/mate_registrar() con la clave de servicio.';

create or replace function interno.mate_finalizar(p_item uuid, p_resultado text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  p public.examen_mate_partidas;
  it public.examen_items;
  v_bien boolean := p_resultado in ('mate', 'corona');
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

-- mate_registrar() acepta el resultado nuevo.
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
  if p_resultado in ('mate', 'corona', 'tablas') then perform interno.mate_finalizar(p_item, p_resultado); end if;
  return public.mate_estado(p_item, p_alumno);
end;
$$;
revoke execute on function public.mate_registrar(uuid, uuid, text, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.mate_registrar(uuid, uuid, text, text, jsonb, text, text) to service_role;

-- ---------------- El banco: cada final con su nombre y su reloj ----------------
-- {"t":"mate","fin":"q"|"rr"|"r"|"bb"|"kp","f":fen}
create or replace function interno.pregunta_de_rango(p_item jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select case when p_item->>'t' = 'mate' then
    jsonb_build_object(
      'tipo', 'mate', 'banco', 'mate',
      'area', case p_item->>'fin' when 'q' then 'Mate de dama' when 'rr' then 'Mate de dos torres'
                                  when 'r' then 'Mate de torre' when 'bb' then 'Mate de dos alfiles'
                                  when 'kp' then 'Rey y peón' end,
      'peso', 2,
      'visible', jsonb_build_object(
        'enunciado', case p_item->>'fin'
          when 'kp' then 'Esta posición se gana: corona el peón en menos de 3 minutos. El rey negro se defiende solo; '
                         || 'si dejas escapar la victoria, lo ahogas o se come el peón o la pieza nueva, son tablas.'
          else 'Da mate con ' || case p_item->>'fin' when 'q' then 'la dama y el rey' when 'rr' then 'las dos torres'
                                                     when 'r' then 'la torre y el rey' when 'bb' then 'los dos alfiles y el rey' end
               || ' en menos de ' || case p_item->>'fin' when 'bb' then '4' when 'r' then '3' else '2' end
               || ' minutos. El rey negro se defiende solo; si lo ahogas, son tablas.' end,
        'fen', p_item->>'f'),
      'clave', jsonb_build_object('final', p_item->>'fin',
        'segundos', case p_item->>'fin' when 'bb' then 240 when 'r' then 180 when 'kp' then 180 else 120 end))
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

-- ---------------- El rango de abajo ----------------
create or replace function interno.rango_anterior(p_rango text)
returns text language sql immutable set search_path to '' as $$
  select case p_rango when 'caballo' then 'peon' when 'alfil' then 'caballo' when 'torre' then 'alfil'
                      when 'dama_rey' then 'torre' when 'dragon' then 'dama_rey' end;
$$;
revoke all on function interno.rango_anterior(text) from public, anon, authenticated;

-- ---------------- Verificación y reintento ----------------
alter table public.rango_examenes
  add column verifica boolean not null default false,
  add column puntos_al_resolver integer;
comment on column public.rango_examenes.verifica is
  'Examen de un rango que el alumno ya tenía (los rangos se ganaban por puntos hasta el 18/11): aprobarlo da el diploma y no cambia el rango; reprobarlo lo deja en el rango de abajo del examen.';
comment on column public.rango_examenes.puntos_al_resolver is
  'Puntos ganados (interno.puntos_ganados) al reprobar: el siguiente examen sale cuando junte 500 más.';

-- El rango que le falta verificar: el más bajo, hasta el que tiene, sin examen aprobado.
create or replace function interno.rango_por_verificar(p_alumno uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select r from unnest(array['caballo', 'alfil', 'torre', 'dama_rey', 'dragon']) with ordinality as x(r, n)
   where n <= array_position(array['peon', 'caballo', 'alfil', 'torre', 'dama_rey', 'dragon'],
                             coalesce((select rango from public.rangos_alumno where alumno_id = p_alumno), 'peon')) - 1
     and not exists (select 1 from public.rango_examenes e where e.alumno_id = p_alumno and e.rango = x.r and e.resultado = 'aprobado')
   order by n limit 1;
$$;
revoke all on function interno.rango_por_verificar(uuid) from public, anon, authenticated;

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

  insert into public.examenes (profesor_id, alumno_id, titulo, instrucciones, minutos, vence_at, salidas_permitidas)
  values (v_prof, p_alumno, 'Examen de rango: ' || interno.nombre_rango(v_sig),
          case when v_verifica
            then 'Los rangos ahora se ganan con un examen, y te toca rendir los de los rangos que ya tienes, empezando por abajo. '
                 || 'Este es el de ' || interno.nombre_rango(v_sig) || ': diez ejercicios de táctica'
            else 'Juntaste los puntos para subir a ' || interno.nombre_rango(v_sig) || '. Diez ejercicios de táctica' end
          || case when v_finales > 0 then ' y ' || v_finales || ' finales contra el servidor (' || v_nombres || '), cada uno con su reloj' else '' end
          || '. Se aprueba con el 90 %' || case when v_finales > 0 then ' y ganando todos los finales' else '' end || '. '
          || case when v_verifica
            then 'Si lo apruebas, sigues en tu rango y recibes el diploma de ' || interno.nombre_rango(v_sig) || '. '
                 || 'Si no, quedas en el rango ' || interno.nombre_rango(interno.rango_anterior(v_sig))
                 || ' y lo vuelves a intentar cuando juntes 500 puntos más.'
            else 'Si lo apruebas, subes de rango y recibes tu diploma. Si no, se te restan 500 puntos del avance y, cuando juntes 500 puntos más, te sale otra vez.' end,
          20 + v_min, now() + interval '7 days', 2)
  returning id into v_examen;

  insert into public.examen_items (examen_id, orden, tipo, banco, item_id, area, peso, visible, clave)
  select v_examen, row_number() over (order by b.grupo, b.azar) - 1, q->>'tipo', q->>'banco', b.item_id, q->>'area',
         (q->>'peso')::integer, q->'visible', q->'clave'
    from (
      (select 0 grupo, random() azar, item_id, interno.pregunta_de_rango(item) q
         from interno.rango_examen_banco where rango = v_sig and item->>'t' is null order by random() limit 10)
      union all
      (select distinct on (item->>'fin') 1, random(), item_id, interno.pregunta_de_rango(item)
         from interno.rango_examen_banco where rango = v_sig and item->>'t' = 'mate' order by item->>'fin', random())
    ) b;

  insert into public.rango_examenes (examen_id, alumno_id, rango, verifica) values (v_examen, p_alumno, v_sig, v_verifica);
  return v_examen;
end;
$$;
revoke all on function interno.revisar_examen_rango(uuid) from public, anon, authenticated;

create or replace function interno.resolver_examen_rango(p_examen uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare
  r public.rango_examenes;
  e public.examenes;
  v_aprobo boolean;
  v_cert uuid;
  v_ac record;
  v_codigo text;
  v_abajo text;
begin
  select * into r from public.rango_examenes where examen_id = p_examen and resultado = 'pendiente' for update;
  if r.examen_id is null then return null; end if;
  select * into e from public.examenes where id = p_examen;
  if e.estado <> 'entregado' and e.vence_at > now() then return 'pendiente'; end if;

  -- 90 % y, si el examen trae finales, todos ganados: son obligatorios.
  v_aprobo := e.estado = 'entregado' and coalesce(e.porcentaje, 0) >= 90
    and not exists (select 1 from public.examen_items it
                     where it.examen_id = p_examen and it.tipo = 'mate'
                       and not exists (select 1 from public.examen_respuestas er where er.item_id = it.id and er.correcta));

  if v_aprobo then
    -- Subir solo si es el siguiente; el de verificación deja el rango como está.
    if not r.verifica then
      insert into public.rangos_alumno (alumno_id, rango, titulo, desde)
      values (r.alumno_id, r.rango, null, now())
      on conflict (alumno_id) do update set rango = excluded.rango,
        titulo = case when excluded.rango = 'dama_rey' then null else public.rangos_alumno.titulo end,
        desde = now();
    end if;
    select a.id, a.nombre, a.logo_path into v_ac
      from public.academia_miembros m join public.academias a on a.id = m.academia_id
     where m.persona_id = r.alumno_id order by a.nombre limit 1;
    loop
      v_codigo := substr(md5(gen_random_uuid()::text), 1, 10);
      exit when not exists (select 1 from public.certificados where codigo = v_codigo);
    end loop;
    insert into public.certificados (codigo, student_id, curso, curso_titulo, lecciones, alumno_nombre,
                                     academia_id, academia_nombre, academia_logo_path, profesor_id, profesor_nombre)
    values (v_codigo, r.alumno_id, 'rango:' || r.rango, 'Rango ' || interno.nombre_rango(r.rango), 0,
            coalesce((select full_name from public.profiles where id = r.alumno_id), ''),
            v_ac.id, v_ac.nombre, v_ac.logo_path, e.profesor_id,
            coalesce((select full_name from public.profiles where id = e.profesor_id), 'Ajedrez Integral'))
    returning id into v_cert;
    update public.rango_examenes set resultado = 'aprobado', porcentaje = e.porcentaje, resuelto_at = now(), certificado_id = v_cert
     where examen_id = p_examen;
    return 'aprobado';
  else
    -- El de verificación reprobado: queda en el rango de abajo del examen.
    if r.verifica then
      v_abajo := interno.rango_anterior(r.rango);
      if v_abajo = 'peon' then
        delete from public.rangos_alumno where alumno_id = r.alumno_id;
      else
        update public.rangos_alumno
           set rango = v_abajo, titulo = case when v_abajo = 'dama_rey' then titulo end, desde = now()
         where alumno_id = r.alumno_id;
      end if;
    end if;
    update public.rango_examenes set resultado = 'reprobado', porcentaje = e.porcentaje, resuelto_at = now(),
           puntos_al_resolver = interno.puntos_ganados(r.alumno_id)
     where examen_id = p_examen;
    return 'reprobado';
  end if;
end;
$$;
revoke all on function interno.resolver_examen_rango(uuid) from public, anon, authenticated;

-- ---------------- mi_rango: qué examen es y los diplomas juntados ----------------
drop function public.mi_rango(uuid);
create function public.mi_rango(p_alumno uuid default auth.uid())
returns table(rango text, titulo text, nombre text, desde timestamptz, puntos integer,
              siguiente text, siguiente_nombre text, umbral_siguiente integer,
              examen_id uuid, examen_vence timestamptz, examen_estado text,
              reprobados integer, diploma text,
              examen_rango text, examen_rango_nombre text, examen_verifica boolean,
              puntos_para_reintentar integer, diplomas jsonb)
language plpgsql security definer set search_path to 'public' as $$
begin
  if not coalesce(p_alumno = auth.uid() or public.soy_profesor_de(p_alumno) or public.soy_admin(), false) then
    raise exception 'No puedes ver el rango de esa cuenta.' using errcode = '42501';
  end if;
  -- El propio alumno, al mirar su rango, dispara el examen si ya le toca.
  if p_alumno = auth.uid() then perform interno.revisar_examen_rango(p_alumno); end if;
  return query
  with ra as (select coalesce(x.rango, 'peon') rango, x.titulo, x.desde
                from (select 1) u left join public.rangos_alumno x on x.alumno_id = p_alumno),
       pe as (select r.examen_id, e.vence_at, e.estado, r.rango, r.verifica from public.rango_examenes r join public.examenes e on e.id = r.examen_id
               where r.alumno_id = p_alumno and r.resultado = 'pendiente'),
       ul as (select r.puntos_al_resolver from public.rango_examenes r
               where r.alumno_id = p_alumno and r.resultado = 'reprobado' order by r.resuelto_at desc nulls last limit 1)
  select ra.rango, ra.titulo, interno.nombre_rango(ra.rango, ra.titulo), ra.desde,
         interno.puntos_para_rango(p_alumno),
         interno.rango_siguiente(ra.rango), interno.nombre_rango(interno.rango_siguiente(ra.rango)),
         interno.umbral_rango(interno.rango_siguiente(ra.rango)),
         (select pe.examen_id from pe), (select pe.vence_at from pe), (select pe.estado from pe),
         (select count(*)::integer from public.rango_examenes r where r.alumno_id = p_alumno and r.resultado = 'reprobado'),
         (select c.codigo from public.rango_examenes r join public.certificados c on c.id = r.certificado_id
           where r.alumno_id = p_alumno and r.resultado = 'aprobado' and r.rango = ra.rango and c.anulado_at is null
           order by r.resuelto_at desc limit 1),
         (select pe.rango from pe), (select interno.nombre_rango(pe.rango) from pe), (select pe.verifica from pe),
         -- Cuántos puntos le faltan para reintentar tras reprobar (0 si no espera nada).
         greatest(0, coalesce((select ul.puntos_al_resolver from ul) + 500 - interno.puntos_ganados(p_alumno), 0)),
         coalesce((select jsonb_agg(jsonb_build_object('rango', r.rango, 'nombre', interno.nombre_rango(r.rango), 'codigo', c.codigo)
                                    order by array_position(array['caballo', 'alfil', 'torre', 'dama_rey', 'dragon'], r.rango))
                     from public.rango_examenes r join public.certificados c on c.id = r.certificado_id
                    where r.alumno_id = p_alumno and r.resultado = 'aprobado' and c.anulado_at is null), '[]'::jsonb)
    from ra;
end;
$$;
revoke execute on function public.mi_rango(uuid) from public, anon;
grant execute on function public.mi_rango(uuid) to authenticated;
