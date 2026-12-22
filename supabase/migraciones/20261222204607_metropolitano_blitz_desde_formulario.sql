-- Agregar el Blitz desde el formulario a quien ya está inscrito (22/12/2026).
--
-- Pedido del dueño: «si un jugador ya inscrito en el torneo desea participar en
-- el Blitz, puede volver a llenar el formulario o agregar su inscripción por
-- ese medio». Hasta entonces el formulario lo rechazaba («ya hay una
-- inscripción…») y solo servía el enlace secreto de «Mi inscripción».
--
-- 1. interno.metropolitano_blitz_de(p_id, p_nacimiento): la inscripción activa
--    de un jugador por su ID FIDE o su documento Y su fecha de nacimiento. Las
--    dos cosas: el ID FIDE es público, y solo no alcanza.
-- 2. public.metropolitano_blitz_ver(p_id, p_nacimiento): lo que ve el
--    formulario antes de cobrar: el código, sus torneos y cuánto se suma. No da
--    el nombre ni ningún otro dato. El monto sale de hacer el cambio de verdad
--    y deshacerlo: así el precio no se escribe una cuarta vez.
-- 3. public.metropolitano_blitz_agregar(p): suma el Blitz a esa inscripción
--    (interno.metropolitano_torneos_cambio, las reglas y el cierre de siempre)
--    y agrega el comprobante al envío (public.metropolitano_corregir, con el
--    enlace del envío, que no sale de aquí). Si algo falla, se deshace todo.
--    No cambia ningún otro dato, ni la forma de pago del envío: con qué se pagó
--    el Blitz queda en la nota de cobro_a_mano, que tesorería ya enseña.
--
-- Las dos públicas pasan por el freno de los envíos públicos.
-- Ver «Agregar el Blitz desde el formulario» en docs/decisiones/cuentas-y-formularios.md.

create or replace function interno.metropolitano_blitz_de(p_id text, p_nacimiento date)
 returns uuid
 language sql
 stable security definer
 set search_path to ''
as $function$
  select m.id from public.metropolitano_inscripciones m
   where m.estado = 'activa' and m.rol = 'jugador' and m.nacimiento = p_nacimiento
     and length(regexp_replace(coalesce(p_id, ''), '[^0-9A-Za-z]', '', 'g')) >= 4
     and (m.fide_id = btrim(p_id)
       or upper(regexp_replace(m.documento, '[^0-9A-Za-z]', '', 'g')) = upper(regexp_replace(p_id, '[^0-9A-Za-z]', '', 'g')))
   order by m.numero limit 1;
$function$;
revoke execute on function interno.metropolitano_blitz_de(text, date) from public, anon, authenticated;

create or replace function public.metropolitano_blitz_ver(p_id text, p_nacimiento date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_inscripciones;
  v_freno text;
  r jsonb;
begin
  if length(coalesce(p_id, '')) not between 4 and 40 or p_nacimiento is null then
    return jsonb_build_object('ok', false, 'error', 'Escribe el ID FIDE o el documento, y la fecha de nacimiento.');
  end if;
  v_freno := interno.frenar_envio_publico('formulario', 'metropolitano-blitz-ver', null);
  if v_freno is not null then
    return jsonb_build_object('ok', false, 'error', v_freno);
  end if;
  select * into v from public.metropolitano_inscripciones where id = interno.metropolitano_blitz_de(p_id, p_nacimiento);
  if not found then
    return jsonb_build_object('ok', true, 'encontrado', false);
  end if;
  if not ('BLITZ' = any (coalesce(v.torneos, '{}'))) then
    -- El cambio de verdad, deshecho: solo queda la cuenta.
    begin
      r := interno.metropolitano_torneos_cambio(v.id, coalesce(v.torneos, '{}') || array['BLITZ'], null, null, true);
      raise exception using errcode = 'MB001';
    exception
      when sqlstate 'MB001' then null;
      when raise_exception then
        return jsonb_build_object('ok', false, 'error', sqlerrm);
    end;
  end if;
  return jsonb_build_object('ok', true, 'encontrado', true, 'codigo', 'MET-' || lpad(v.numero::text, 4, '0'),
    'torneos', to_jsonb(v.torneos), 'ya_blitz', 'BLITZ' = any (coalesce(v.torneos, '{}')), 'metodo', v.pago_metodo,
    'usd', coalesce((r->>'delta_usd')::numeric, 0), 'crc', coalesce((r->>'delta_crc')::int, 0));
end;
$function$;
revoke execute on function public.metropolitano_blitz_ver(text, date) from public;
grant execute on function public.metropolitano_blitz_ver(text, date) to anon, authenticated;

create or replace function public.metropolitano_blitz_agregar(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_inscripciones;
  v_freno text;
  v_metodo text := nullif(p->>'metodo', '');
  v_comps jsonb := case when jsonb_typeof(p->'comprobantes') = 'array' then p->'comprobantes' else '[]'::jsonb end;
  v_ref text := left(btrim(coalesce(p->>'referencia', '')), 60);
  v_fecha date;
  v_token text;
  v_nota text;
  r jsonb;
  c jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 5000 then
    return jsonb_build_object('ok', false, 'error', 'El envío llegó con un formato inválido.');
  end if;
  v_freno := interno.frenar_envio_publico('formulario', 'metropolitano-blitz', null);
  if v_freno is not null then
    return jsonb_build_object('ok', false, 'error', v_freno);
  end if;
  v_fecha := nullif(p->>'fecha', '')::date;
  select * into v from public.metropolitano_inscripciones
   where id = interno.metropolitano_blitz_de(p->>'id', nullif(p->>'nacimiento', '')::date);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No hay ninguna inscripción de jugador con esos datos.');
  end if;
  begin
    r := interno.metropolitano_torneos_cambio(v.id, coalesce(v.torneos, '{}') || array['BLITZ'], null, null, true);
    v_nota := '. Lo agregó desde el formulario de inscripción.';
    if (r->>'delta_usd')::numeric > 0 and v.pago_metodo is distinct from 'sicop' then
      -- PayPal cobra su comisión, que ya va en el precio de quien se inscribió con PayPal.
      if v_metodo is null or v_metodo not in ('colones', 'dolares', 'sinpe', 'paypal')
         or (v_metodo = 'paypal') is distinct from (coalesce(v.pago_metodo, '') = 'paypal') then
        raise exception 'Elige cómo pagaste.';
      end if;
      if jsonb_array_length(v_comps) = 0 then
        raise exception 'Falta el comprobante de pago.';
      end if;
      if v_fecha is null then
        raise exception 'Falta la fecha del depósito o la transferencia.';
      end if;
      select e.token into v_token from public.metropolitano_enlaces e
        join public.metropolitano_inscripciones m on m.id = e.inscripcion
       where m.id = v.id or (v.grupo is not null and m.grupo = v.grupo) limit 1;
      c := public.metropolitano_corregir(v_token, jsonb_build_object('comprobantes', v_comps));
      if not coalesce((c->>'ok')::boolean, false) then
        raise exception '%', coalesce(c->>'error', 'No se pudo leer el comprobante: vuelve a elegirlo.');
      end if;
      v_nota := v_nota || ' Pagó el Blitz por ' || case v_metodo when 'sinpe' then 'SINPE Móvil' when 'paypal' then 'PayPal'
        when 'dolares' then 'transferencia en dólares' else 'transferencia en colones' end
        || ' el ' || to_char(v_fecha, 'DD/MM/YYYY') || case when v_ref <> '' then ', referencia ' || v_ref else '' end || '.';
    end if;
    update public.metropolitano_inscripciones
       set cobro_a_mano = jsonb_set(cobro_a_mano, '{motivo}',
             to_jsonb(replace(cobro_a_mano->>'motivo', '. Lo agregó quien mandó la inscripción, con su enlace.', v_nota)))
     where id = v.id;
  exception when raise_exception then
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  return jsonb_build_object('ok', true, 'codigo', 'MET-' || lpad(v.numero::text, 4, '0'), 'torneos', r->'torneos',
    'usd', (r->>'delta_usd')::numeric, 'crc', (r->>'delta_crc')::int, 'sicop', coalesce(v.pago_metodo = 'sicop', false));
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return jsonb_build_object('ok', false, 'error', 'Revisa los datos: alguno no tiene el formato esperado.');
end;
$function$;
revoke execute on function public.metropolitano_blitz_agregar(jsonb) from public;
grant execute on function public.metropolitano_blitz_agregar(jsonb) to anon, authenticated;
