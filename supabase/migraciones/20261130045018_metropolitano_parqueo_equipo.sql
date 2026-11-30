-- Metropolitano 2026: el control de acceso vehicular, también para el equipo organizador.
--
-- Pedido del dueño (29/11/2026): «que también la pueda usar el equipo
-- organizador» (metropolitano-parqueo.html, el portón del parqueo). Hasta hoy
-- anotar una entrada y leer las entradas era solo de administración
-- (soy_admin()); la persona del portón no tiene por qué administrar el sitio,
-- como la de la guarda de dispositivos.
--
-- 1. QUIÉN: interno.metropolitano_en_equipo() (administración siempre, y
--    quien está en metropolitano_equipo), la misma de la guarda.
-- 2. LO QUE VE EL EQUIPO (metropolitano_parqueo_lista): el equipo no lee
--    metropolitano_inscripciones, así que la lista del portón sale de una
--    función con lo justo —el código, el nombre, el rol, la delegación, las
--    placas, los días apartados y si el pago está verificado (sí o no, no el
--    estado ni el monto)—, de las inscripciones activas con parqueo.
-- 3. LAS ENTRADAS: la política de lectura de metropolitano_parqueo_entradas
--    pasa a metropolitano_en_equipo(), y metropolitano_parqueo_entrada deja
--    anotar al equipo. p_dia (para probar fuera de los días del torneo) sigue
--    siendo solo de administración: el equipo anota siempre en el día de hoy.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
-- Cada entrada dice quién la anotó (por) y a qué hora.
--
-- Ver «El control de acceso vehicular» en docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 2. la lista del portón
create or replace function public.metropolitano_parqueo_lista()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador usan el control de acceso vehicular.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'numero', m.numero,
             'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide,
             'rol', m.rol, 'sexo', m.sexo, 'es_delegado', m.es_delegado, 'delegacion', m.delegacion,
             'parqueo', true, 'placa', m.placa, 'placa2', m.placa2, 'parqueo_dias', to_jsonb(m.parqueo_dias),
             'pago_verificado', m.pago_estado = 'verificado')
           order by m.numero)
      from public.metropolitano_inscripciones m
     where m.estado = 'activa' and m.parqueo), '[]'::jsonb);
end;
$$;
revoke execute on function public.metropolitano_parqueo_lista() from public, anon;
grant execute on function public.metropolitano_parqueo_lista() to authenticated;

-- ------------------------------------------------------------- 3. las entradas
drop policy metropolitano_parqueo_entradas_ver on public.metropolitano_parqueo_entradas;
create policy metropolitano_parqueo_entradas_ver on public.metropolitano_parqueo_entradas for select to authenticated
  using ((select interno.metropolitano_en_equipo()));

create or replace function public.metropolitano_parqueo_entrada(p_placa text, p_dia date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
  v_dia date := (now() at time zone 'America/Costa_Rica')::date;
  v_r public.metropolitano_inscripciones;
  v_e public.metropolitano_parqueo_entradas;
  v_quien jsonb;
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador anotan la entrada al parqueo.' using errcode = '42501';
  end if;
  -- Otro día, solo administración (para probar): el equipo anota hoy.
  if p_dia is not null and coalesce(public.soy_admin(), false) then
    v_dia := p_dia;
  end if;
  if v_placa !~ '^[A-Z0-9]{2,10}$' then
    return jsonb_build_object('ok', false, 'estado', 'sin_parqueo', 'placa', v_placa, 'error', 'Escribe la placa: de 2 a 10 letras y números.');
  end if;
  select * into v_r from public.metropolitano_inscripciones m
   where m.parqueo and m.estado = 'activa' and (m.placa = v_placa or m.placa2 = v_placa)
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'estado', 'sin_parqueo', 'placa', v_placa, 'error', 'La placa ' || v_placa || ' no tiene parqueo en ninguna inscripción.');
  end if;
  v_quien := jsonb_build_object('id', v_r.id, 'codigo', 'MET-' || lpad(v_r.numero::text, 4, '0'), 'nombre', v_r.nombre || ' ' || v_r.apellidos,
    'placa', v_r.placa, 'placa2', v_r.placa2, 'dias', to_jsonb(v_r.parqueo_dias), 'dia', v_dia);
  if v_r.pago_estado <> 'verificado' then
    return v_quien || jsonb_build_object('ok', false, 'estado', 'sin_verificar', 'placa_leida', v_placa,
      'error', 'El pago de esta inscripción no está verificado: no tiene el espacio apartado.');
  end if;
  if not v_dia = any (v_r.parqueo_dias) then
    return v_quien || jsonb_build_object('ok', false, 'estado', 'otro_dia', 'placa_leida', v_placa,
      'error', 'Hoy no tiene el espacio apartado.');
  end if;
  select * into v_e from public.metropolitano_parqueo_entradas e where e.inscripcion = v_r.id and e.dia = v_dia;
  if found then
    return v_quien || jsonb_build_object('ok', v_e.placa = v_placa, 'estado', case when v_e.placa = v_placa then 'misma_placa' else 'ya_ingreso' end,
      'placa_leida', v_placa, 'entro', v_e.entro, 'entro_placa', v_e.placa,
      'error', case when v_e.placa <> v_placa then 'Ya ingresó ese cupo hoy, con la placa ' || v_e.placa || '.' end);
  end if;
  begin
    insert into public.metropolitano_parqueo_entradas (inscripcion, dia, placa, por) values (v_r.id, v_dia, v_placa, auth.uid())
    returning * into v_e;
  exception when unique_violation then
    -- Otro celular del portón lo anotó en el mismo instante: se lee lo que quedó.
    select * into v_e from public.metropolitano_parqueo_entradas e where e.inscripcion = v_r.id and e.dia = v_dia;
    return v_quien || jsonb_build_object('ok', v_e.placa = v_placa, 'estado', case when v_e.placa = v_placa then 'misma_placa' else 'ya_ingreso' end,
      'placa_leida', v_placa, 'entro', v_e.entro, 'entro_placa', v_e.placa,
      'error', case when v_e.placa <> v_placa then 'Ya ingresó ese cupo hoy, con la placa ' || v_e.placa || '.' end);
  end;
  return v_quien || jsonb_build_object('ok', true, 'estado', 'entra', 'placa_leida', v_placa, 'entro', v_e.entro, 'entro_placa', v_e.placa);
end;
$$;
revoke execute on function public.metropolitano_parqueo_entrada(text, date) from public, anon;
grant execute on function public.metropolitano_parqueo_entrada(text, date) to authenticated;
