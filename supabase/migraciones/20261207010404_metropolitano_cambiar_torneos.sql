-- Metropolitano 2026: cambiar los torneos de un jugador ya inscrito.
--
-- Pedido del dueño (6/12/2026): un jugador inscrito en grupo solo en el blitz
-- (MET-0098) también quiere jugar el clásico, y la encargada del grupo no tenía
-- cómo agregarlo: «que ella y nosotros podamos hacer modificaciones manuales».
-- Hasta hoy el torneo solo se cambiaba con SQL.
--
-- 1. interno.metropolitano_torneos_cambio(): el cambio en sí, para los dos
--    caminos. Valida como la inscripción (A, B, U14 y el blitz; a lo sumo un
--    clásico; el A pide 1900, el B menos de 1900, el U14 nacidos desde 2012) y
--    recalcula el monto: lo que se agrega, con las reglas de HOY (el recargo
--    del 17 al 20, el senior, gratis GM, IM y WGM, PayPal con su comisión), y
--    lo que se quita, con las del día en que se inscribió y su código de
--    descuento. Con factura, el IVA de la diferencia (con su exoneración). La
--    licencia FCA no cambia: es una por persona. La diferencia en colones va al
--    tipo de cambio del BCCR de hoy. Si sube el monto de un pago verificado (o
--    sin costo), el pago vuelve a «por revisar» (ese estado no manda correo).
--    Queda anotado en cobro_a_mano (quién, cuándo y por qué), que tesorería ya
--    enseña, y en la bitácora de auditoría (torneos, monto_usd, monto_crc).
--    Los precios están escritos con las MISMAS líneas que
--    interno.metropolitano_persona(): verificar-metropolitano.js las compara
--    con js/metropolitano-reglas.js también en esta migración.
-- 2. public.metropolitano_cambiar_torneos(p_id, p_torneos, p_motivo): quien
--    administra; cualquier cambio (agregar, quitar, cambiar de clásico), con
--    motivo, también después del cierre.
-- 3. public.metropolitano_cambiar_torneos_enlace(p_token, p_id, p_torneos):
--    quien mandó la inscripción, con el enlace secreto de «Mi inscripción».
--    Solo AGREGA torneos (quitar uno es devolver dinero: con la organización),
--    a una persona de su mismo envío, y mientras ese torneo esté abierto (los
--    clásicos hasta el 20, el blitz hasta el 26).
-- 4. metropolitano_mi_inscripcion() devuelve el Elo estándar y la fecha de
--    nacimiento de cada jugador (los dio quien inscribió), para que la página
--    ofrezca solo los torneos en que puede jugar. Se cambia reemplazando un
--    pedazo exacto de su definición vigente: si no está tal cual, la migración
--    se detiene sin cambiar nada.
--
-- Ver «Cambiar los torneos de un inscrito» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. el cambio
create or replace function interno.metropolitano_torneos_cambio(p_id uuid, p_torneos text[], p_motivo text, p_por uuid, p_enlace boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  hoy date := (now() at time zone 'America/Costa_Rica')::date;
  v public.metropolitano_inscripciones;
  v_torneos text[];
  v_clasico text;
  v_mas text[];
  v_menos text[];
  v_elo int;
  v_nac date;
  v_titulo text;
  v_metodo text;
  v_gratis boolean;
  v_recargo boolean;
  v_senior boolean;
  v_monto numeric;
  v_base numeric := 0;
  v_iva numeric := 0;
  v_tasa_iva numeric := 0;
  v_fac jsonb;
  v_delta numeric;
  v_tc numeric := interno.metropolitano_tc();
  v_pct int;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  t text;
  v_dia date;
  v_nombres text;
begin
  select * into v from public.metropolitano_inscripciones where id = p_id for update;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  if v.estado <> 'activa' then
    raise exception 'La inscripción está anulada: reactívala antes de cambiar sus torneos.';
  end if;
  if v.rol <> 'jugador' then
    raise exception 'Solo los jugadores juegan torneos.';
  end if;
  if not p_enlace and (v_motivo is null or char_length(v_motivo) > 500) then
    raise exception 'Escribe por qué cambias los torneos (hasta 500 caracteres): queda anotado.';
  end if;

  -- Los torneos: los mismos de la inscripción, a lo sumo un clásico.
  select coalesce(array_agg(distinct upper(btrim(e)) order by upper(btrim(e))), '{}') into v_torneos
    from unnest(coalesce(p_torneos, '{}')) e where btrim(coalesce(e, '')) <> '';
  if cardinality(v_torneos) = 0 or not (v_torneos <@ array['A', 'B', 'U14', 'BLITZ']) then
    raise exception 'Elige al menos un torneo.';
  end if;
  if (select count(*) from unnest(v_torneos) e where e <> 'BLITZ') > 1 then
    raise exception 'Solo se puede jugar un torneo clásico: A, B y U14 se juegan a la vez.';
  end if;
  select e into v_clasico from unnest(v_torneos) e where e <> 'BLITZ';
  v_mas := array(select e from unnest(v_torneos) e where not (e = any (coalesce(v.torneos, '{}'))) order by e);
  v_menos := array(select e from unnest(coalesce(v.torneos, '{}')) e where not (e = any (v_torneos)) order by e);
  if cardinality(v_mas) = 0 and cardinality(v_menos) = 0 then
    raise exception 'Ya juega exactamente esos torneos: no hay nada que cambiar.';
  end if;

  -- Quien inscribió solo agrega, y mientras se reciba ese torneo.
  if p_enlace then
    if cardinality(v_menos) > 0 then
      raise exception 'Para quitar un torneo (o cambiar de clásico), escribe a metropolitano@fcacostarica.com: cambia lo que ya se pagó.';
    end if;
    if v_clasico = any (v_mas) and hoy > date '2026-12-20' then
      raise exception 'La inscripción de los torneos clásicos cerró el 20 de diciembre. Todavía se puede inscribir en el blitz.';
    end if;
    if 'BLITZ' = any (v_mas) and hoy > date '2026-12-26' then
      raise exception 'La inscripción del blitz cerró el 26 de diciembre.';
    end if;
  end if;

  -- En qué puede jugar (mismas reglas que interno.metropolitano_persona y js/metropolitano-reglas.js).
  v_elo := case when coalesce(v.sin_fide, false) then null else nullif(v.elo_estandar, 0) end;
  v_nac := v.nacimiento;
  if v_clasico = 'A' and (v_elo is null or v_elo < 1900) then
    raise exception 'El Metropolitano A pide 1900 o más de Elo FIDE estándar.';
  end if;
  if v_clasico = 'B' and v_elo is not null and v_elo >= 1900 then
    raise exception 'El Metropolitano B es para menos de 1900 de Elo FIDE estándar.';
  end if;
  if v_clasico = 'U14' and extract(year from v_nac) < 2012 then
    raise exception 'El Metropolitano U14 es para nacidos desde el 1 de enero de 2012.';
  end if;

  -- Cuánto cambia el monto. Las mismas líneas que interno.metropolitano_persona.
  v_titulo := v.titulo;
  v_metodo := v.pago_metodo;
  v_gratis := v_titulo in ('GM', 'IM', 'WGM');
  v_senior := coalesce(2026 - extract(year from v_nac) >= 65, false);
  -- Lo que se agrega, con las reglas de hoy.
  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20';
  foreach t in array v_mas loop
    v_monto := case t
      when 'A' then case when v_metodo = 'paypal' then 79.88 else 75 end
      when 'B' then case when v_metodo = 'paypal' then 47.93 else 45 end
      when 'U14' then case when v_metodo = 'paypal' then 37.28 else 35 end
      when 'BLITZ' then case when v_metodo = 'paypal' then 12.78 else 12 end end;
    if t <> 'BLITZ' and v_recargo then v_monto := v_monto * 1.30; end if;
    if t <> 'BLITZ' and v_senior then v_monto := v_monto * 0.90; end if;
    if v_gratis then v_monto := 0; end if;
    v_base := v_base + round(v_monto, 2);
  end loop;
  -- Lo que se quita, con las del día en que se inscribió y su código de descuento.
  v_dia := (v.creado at time zone 'America/Costa_Rica')::date;
  v_recargo := v_dia > date '2026-12-16' and v_dia <= date '2026-12-20';
  v_pct := case when v.codigo_descuento is not null and (v.descuento_aplica is null or 'inscripcion' = any (v.descuento_aplica))
                then coalesce(v.descuento_pct, 0) else 0 end;
  foreach t in array v_menos loop
    v_monto := case t
      when 'A' then case when v_metodo = 'paypal' then 79.88 else 75 end
      when 'B' then case when v_metodo = 'paypal' then 47.93 else 45 end
      when 'U14' then case when v_metodo = 'paypal' then 37.28 else 35 end
      when 'BLITZ' then case when v_metodo = 'paypal' then 12.78 else 12 end end;
    if t <> 'BLITZ' and v_recargo then v_monto := v_monto * 1.30; end if;
    if t <> 'BLITZ' and v_senior then v_monto := v_monto * 0.90; end if;
    if v_gratis then v_monto := 0; end if;
    v_base := v_base - round(round(v_monto, 2) * (100 - v_pct) / 100.0, 2);
  end loop;

  -- Con factura (el IVA de la inscripción), la diferencia también lleva IVA, con su exoneración.
  if coalesce(v.iva_usd, 0) > 0 then
    select m.factura into v_fac from public.metropolitano_inscripciones m
     where (m.id = v.id or (v.grupo is not null and m.grupo = v.grupo)) and jsonb_typeof(m.factura) = 'object'
     order by m.numero limit 1;
    v_tasa_iva := 0.13;
    if jsonb_typeof(v_fac->'exoneracion') = 'object' then
      v_tasa_iva := 0.13 * (100 - (v_fac#>>'{exoneracion,porcentaje}')::numeric) / 100;
    end if;
    v_iva := round(v_base * v_tasa_iva, 2);
  end if;
  v_delta := v_base + v_iva;
  -- Nunca por debajo de cero.
  if v.monto_usd + v_delta < 0 then
    v_delta := -v.monto_usd;
  end if;

  select string_agg(case e when 'BLITZ' then 'Blitz' else e end, ' + ' order by e) into v_nombres from unnest(v_torneos) e;
  update public.metropolitano_inscripciones
     set torneos = v_torneos,
         clasico = v_clasico,
         monto_usd = monto_usd + v_delta,
         iva_usd = greatest(coalesce(iva_usd, 0) + v_iva, 0),
         monto_crc = greatest(coalesce(monto_crc, 0) + round(v_delta * v_tc)::int, 0),
         pago_estado = case when v_delta > 0 and pago_estado in ('verificado', 'no_aplica') then 'por_revisar' else pago_estado end,
         cobro_a_mano = jsonb_build_object('por', p_por, 'en', now(),
           'motivo', 'Torneos: ' || coalesce((select string_agg(case e when 'BLITZ' then 'Blitz' else e end, ' + ' order by e) from unnest(v.torneos) e), 'ninguno')
             || ' → ' || v_nombres
             || case when v_delta > 0 then ' (+$' || to_char(v_delta, 'FM9990.00') || ')'
                     when v_delta < 0 then ' (−$' || to_char(-v_delta, 'FM9990.00') || ': devolverlo o dejarlo a favor)' else ' (sin costo)' end
             || case when p_enlace then '. Lo agregó quien mandó la inscripción, con su enlace.' else '. ' || v_motivo end)
   where id = p_id;

  return jsonb_build_object('ok', true, 'id', p_id, 'torneos', to_jsonb(v_torneos), 'delta_usd', v_delta,
    'delta_crc', round(v_delta * v_tc)::int);
end;
$function$;
revoke all on function interno.metropolitano_torneos_cambio(uuid, text[], text, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. administración
create or replace function public.metropolitano_cambiar_torneos(p_id uuid, p_torneos text[], p_motivo text)
 returns public.metropolitano_inscripciones
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_inscripciones;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo quien administra cambia los torneos de una inscripción del Metropolitano.' using errcode = '42501';
  end if;
  perform interno.metropolitano_torneos_cambio(p_id, p_torneos, p_motivo, (select auth.uid()), false);
  -- Se vuelve a leer: lo que quedó es lo que se devuelve.
  select * into v from public.metropolitano_inscripciones where id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_cambiar_torneos(uuid, text[], text) from public, anon;
grant execute on function public.metropolitano_cambiar_torneos(uuid, text[], text) to authenticated;

-- ---------------------------------------------------------------- 3. con el enlace
create or replace function public.metropolitano_cambiar_torneos_enlace(p_token text, p_id uuid, p_torneos text[])
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_envio public.metropolitano_inscripciones;
  r jsonb;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no es válido. Pide uno nuevo con tu código y tu correo.');
  end if;
  select m.* into v_envio from public.metropolitano_enlaces e join public.metropolitano_inscripciones m on m.id = e.inscripcion where e.token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no es válido. Pide uno nuevo con tu código y tu correo.');
  end if;
  -- Solo a alguien de su mismo envío (como «Mi inscripción»).
  if not exists (select 1 from public.metropolitano_inscripciones m
                  where m.id = p_id and (m.id = v_envio.id or (v_envio.grupo is not null and m.grupo = v_envio.grupo))) then
    return jsonb_build_object('ok', false, 'error', 'Esa persona no es de esta inscripción.');
  end if;
  begin
    r := interno.metropolitano_torneos_cambio(p_id, p_torneos, null, null, true);
  exception when raise_exception then
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  return public.metropolitano_mi_inscripcion(p_token) || jsonb_build_object('cambio', r);
end;
$function$;
revoke execute on function public.metropolitano_cambiar_torneos_enlace(text, uuid, text[]) from public;
grant execute on function public.metropolitano_cambiar_torneos_enlace(text, uuid, text[]) to anon, authenticated;

-- ---------------------------------------------------------------- 4. mi inscripción
do $do$
declare
  d text := pg_get_functiondef('public.metropolitano_mi_inscripcion(text)'::regprocedure);
  viejo text := $$'torneos', r.torneos, 'estado', r.estado,$$;
  nuevo text := $$'torneos', r.torneos, 'elo_estandar', case when r.rol = 'jugador' and not coalesce(r.sin_fide, false) then r.elo_estandar end,
        'nacimiento', case when r.rol = 'jugador' then r.nacimiento end, 'estado', r.estado,$$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception 'metropolitano_mi_inscripcion no tiene el pedazo esperado (o lo tiene dos veces): no se cambia nada.';
  end if;
  execute replace(d, viejo, nuevo);
end;
$do$;
