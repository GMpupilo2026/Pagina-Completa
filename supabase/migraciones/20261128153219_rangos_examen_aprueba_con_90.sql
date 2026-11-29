-- Exámenes de rango: se aprueba con el 90 %, sin finales obligatorios (28/11/2026).
--
-- Pedido del dueño: «si pegan el 90 puedan pasar». Hasta hoy, además del 90 %,
-- cada final contra el servidor (los mates, rey y peón, Lucena, dama contra
-- peón, Philidor) era obligatorio: con un solo final perdido se reprobaba
-- aunque el porcentaje llegara. En los datos del 25 al 27/11, tres exámenes
-- con 90,91 %, 94,44 % y 96,30 % reprobaron solo por eso, y al alumno le
-- parecía que hacía falta el 100.
--
-- Los finales siguen en el examen y siguen valiendo sus puntos (perder uno
-- resta como cualquier pregunta); solo deja de exigirse ganarlos todos.
-- Lo demás de la función queda exactamente igual que en
-- 20261125005258_rangos_examen_alfil_y_verificacion.sql.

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

  -- Con el 90 % se aprueba. Los finales cuentan sus puntos, pero ya no son
  -- obligatorios (antes, uno perdido reprobaba aunque llegara al 90 %).
  v_aprobo := e.estado = 'entregado' and coalesce(e.porcentaje, 0) >= 90;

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
