-- Exámenes de rango: los finales vuelven a ser obligatorios, con 3 intentos cada uno (28/11/2026).
--
-- La migración anterior (20261128153219_rangos_examen_aprueba_con_90) dejó de
-- exigir los finales. El dueño lo corrigió el mismo día: «que sea obligatorio
-- hacer los ejercicios contra el servidor y ganarlos, solo que le daremos 3
-- intentos». Así que:
--
-- 1. resolver_examen_rango vuelve a ser la de 20261125005258: 90 % y todos los
--    finales ganados.
-- 2. Cada final se puede jugar hasta 3 veces. Si se pierde (tablas, tiempo o
--    «pierde» en Philidor) y quedan intentos, mate_finalizar NO anota la
--    respuesta: la partida vuelve a la posición inicial con su reloj entero y
--    el examen se alarga esos mismos segundos (el tiempo de cada final ya
--    estaba sumado al del examen; sin alargarlo, el tercer intento casi nunca
--    cabría). Al tercer fallo se anota como siempre: vale cero y, como es
--    obligatorio, reprueba.
--    No hay intento nuevo si el examen ya se cerró o se le acabó el tiempo.
-- 3. Lo jugado en cada intento perdido queda en intentos_anteriores (para el
--    profesor), y mate_estado le dice a la pantalla en qué intento va y cómo
--    terminó el anterior.
-- Todo vive en la base, como el reloj: la página no puede pedir otro intento.

alter table public.examen_mate_partidas
  add column intento integer not null default 1 check (intento between 1 and 3),
  add column intentos_anteriores jsonb not null default '[]'::jsonb;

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

-- ---------------- mate_finalizar: perder con intentos de sobra vuelve a empezar ----------------
create or replace function interno.mate_finalizar(p_item uuid, p_resultado text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  p public.examen_mate_partidas;
  it public.examen_items;
  e public.examenes;
  -- «anulada»: el servicio de la tabla no contestó; no se le resta al alumno.
  v_bien boolean := p_resultado in ('mate', 'corona', 'gana', 'salva', 'anulada');
  v_seg integer;
begin
  select * into p from public.examen_mate_partidas where item_id = p_item and terminado_at is null for update;
  if p.item_id is null then return; end if;
  select * into it from public.examen_items where id = p_item;

  -- Perdió y le quedan intentos: la partida vuelve a empezar, con su reloj entero.
  if not v_bien and p.intento < 3 then
    select * into e from public.examenes where id = p.examen_id;
    if e.estado = 'en_curso' and (e.termina_at is null or now() < e.termina_at) then
      v_seg := coalesce((it.clave->>'segundos')::integer, 120);
      update public.examen_mate_partidas
         set intento = p.intento + 1,
             intentos_anteriores = p.intentos_anteriores
               || jsonb_build_array(jsonb_build_object('intento', p.intento, 'resultado', p_resultado, 'jugadas', p.jugadas)),
             fen = it.visible->>'fen',
             posiciones = jsonb_build_array(array_to_string((string_to_array(it.visible->>'fen', ' '))[1:4], ' ')),
             jugadas = '[]'::jsonb,
             empezo_at = now()
       where item_id = p_item;
      -- El intento nuevo trae su tiempo: el examen se alarga lo mismo.
      update public.examenes set termina_at = termina_at + make_interval(secs => v_seg)
       where id = e.id and termina_at is not null;
      return;
    end if;
  end if;

  update public.examen_mate_partidas set terminado_at = now(), resultado = p_resultado where item_id = p_item;
  insert into public.examen_respuestas (item_id, examen_id, respuesta, correcta, puntos, segundos)
  values (p_item, p.examen_id,
          jsonb_build_object('resultado', p_resultado, 'jugadas', p.jugadas,
                             'intento', p.intento, 'intentos_anteriores', p.intentos_anteriores),
          v_bien, case when v_bien then it.peso else 0 end,
          greatest(0, extract(epoch from (now() - p.empezo_at))::integer))
  on conflict (item_id) do nothing;
end;
$$;
revoke all on function interno.mate_finalizar(uuid, text) from public, anon, authenticated;

-- ---------------- mate_estado: dice el intento y cómo terminó el anterior ----------------
create or replace function public.mate_estado(p_item uuid, p_alumno uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  it public.examen_items;
  e public.examenes;
  p public.examen_mate_partidas;
  v_seg integer;
  v_rest numeric;
begin
  select * into it from public.examen_items where id = p_item;
  if it.id is null or it.tipo <> 'mate' then return jsonb_build_object('error', 'Esa pregunta no es de mate.'); end if;
  select * into e from public.examenes where id = it.examen_id;
  if e.alumno_id is distinct from p_alumno then return jsonb_build_object('error', 'Ese examen no es tuyo.'); end if;
  v_seg := coalesce((it.clave->>'segundos')::integer, 120);

  select * into p from public.examen_mate_partidas where item_id = p_item;
  if p.item_id is null then
    if e.estado <> 'en_curso' then return jsonb_build_object('error', 'El examen no está en curso.'); end if;
    if e.termina_at is not null and now() > e.termina_at then return jsonb_build_object('error', 'Se acabó el tiempo del examen.'); end if;
    if exists (select 1 from public.examen_respuestas where item_id = p_item) then
      return jsonb_build_object('error', 'Esa pregunta ya está contestada.');
    end if;
    insert into public.examen_mate_partidas (item_id, examen_id, alumno_id, fen, posiciones)
    values (p_item, e.id, p_alumno, it.visible->>'fen',
            jsonb_build_array(array_to_string((string_to_array(it.visible->>'fen', ' '))[1:4], ' ')))
    on conflict (item_id) do nothing;
    select * into p from public.examen_mate_partidas where item_id = p_item;
  end if;

  v_rest := v_seg - extract(epoch from (now() - p.empezo_at));
  if p.terminado_at is null and (v_rest <= 0 or e.estado <> 'en_curso' or (e.termina_at is not null and now() > e.termina_at)) then
    perform interno.mate_finalizar(p_item, 'tiempo');
    select * into p from public.examen_mate_partidas where item_id = p_item;
    select * into e from public.examenes where id = it.examen_id;
    v_rest := v_seg - extract(epoch from (now() - p.empezo_at));
  end if;

  return jsonb_build_object('fen', p.fen, 'final', it.clave->>'final', 'segundos', v_seg,
    'restantes', greatest(0, floor(v_rest))::integer, 'terminado', p.terminado_at is not null,
    'resultado', p.resultado, 'posiciones', p.posiciones, 'jugadas', p.jugadas,
    'intento', p.intento, 'intentos', 3,
    'anterior', p.intentos_anteriores->-1->>'resultado',
    'termina_at', e.termina_at);
end;
$$;
revoke execute on function public.mate_estado(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mate_estado(uuid, uuid) to service_role;
