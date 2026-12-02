-- Metropolitano 2026: comprar solo el parqueo.
--
-- Pedido del dueño (28/11/2026): «que la gente pueda acceder únicamente a
-- comprar espacios de vehículo, sin que se le pida tanto, que sea más
-- directo: nombre, número, correo y las placas, que pague y se le guarde el
-- campo». Y sus decisiones: el número es el teléfono (sin cédula), y solo se
-- acepta la casilla de los datos personales (no juega ni se hospeda: las
-- bases, las fotos y el seguro no le tocan).
--
-- 1. Un modo nuevo del envío, 'parqueo', con una sola persona de rol
--    'parqueo' que pide el parqueo (sus días y sus placas, con las mismas
--    reglas y el mismo cupo por día de siempre). No lleva hospedaje ni
--    alimentación. El rol 'parqueo' solo existe en ese modo.
-- 2. interno.metropolitano_persona(): el rol 'parqueo' es «simple» como el
--    entrenador y el acompañante (sin FIDE, nacimiento, sexo, emergencia ni
--    foto) y además no pide documento: documento y documento_tipo dejan de
--    ser obligatorios en la tabla (si vienen, sus checks valen).
-- 3. metropolitano_inscribir(): en el modo 'parqueo' solo exige la casilla de
--    los datos; guarda las otras tres como no aceptadas (porque no se le
--    pidieron), no como aceptadas. Por eso los checks que exigían
--    acepta_imagen y acepta_reglamento valen ahora para todos salvo ese rol.
--
-- 4. El parqueo cuenta exacto en colones (pedido del dueño, 28/11/2026: los
--    nacionales ven el total en colones): monto_crc lleva la diferencia entre
--    días × ₡ por día y lo que daba pasar por los dólares redondeados.
--
-- El espacio se aparta como el de todos: cuando administración verifica el
-- pago. Ver «Comprar solo el parqueo» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  drop constraint metropolitano_inscripciones_rol_check,
  add constraint metropolitano_inscripciones_rol_check check (rol = any (array['jugador', 'entrenador', 'acompanante', 'delegado', 'arbitro', 'parqueo'])),
  alter column documento drop not null,
  alter column documento_tipo drop not null,
  -- Quien compra solo el parqueo, lo compra: no hay rol 'parqueo' sin parqueo.
  add constraint metropolitano_solo_parqueo_con_parqueo check (rol <> 'parqueo' or parqueo),
  -- Las fotos y las bases se aceptan siempre, salvo quien compra solo el parqueo (no se le piden).
  drop constraint metropolitano_inscripciones_acepta_imagen_check,
  drop constraint metropolitano_inscripciones_acepta_reglamento_check,
  add constraint metropolitano_inscripciones_acepta_imagen_check check (acepta_imagen or rol = 'parqueo'),
  add constraint metropolitano_inscripciones_acepta_reglamento_check check (acepta_reglamento or rol = 'parqueo');

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    -- persona: el rol 'parqueo', simple y sin documento.
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  v_simple boolean := coalesce(nullif(x->>'rol', ''), 'jugador') in ('entrenador', 'acompanante');$a$,
      $a$  v_simple boolean := coalesce(nullif(x->>'rol', ''), 'jugador') in ('entrenador', 'acompanante', 'parqueo');$a$),
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  if v_rol not in ('jugador', 'entrenador', 'acompanante', 'delegado', 'arbitro') then$a$,
      $a$  if v_rol not in ('jugador', 'entrenador', 'acompanante', 'delegado', 'arbitro', 'parqueo') then$a$),
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  if btrim(coalesce(x->>'documento', '')) = '' then$a$,
      $a$  -- Quien compra solo el parqueo no da documento.
  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo' then$a$),
    -- inscribir: el modo 'parqueo'.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_grupo_modo boolean := coalesce(p->>'modo', '') = 'grupo';$a$,
      $a$  v_grupo_modo boolean := coalesce(p->>'modo', '') = 'grupo';
  v_solo_parqueo boolean := coalesce(p->>'modo', '') = 'parqueo';$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_correo_envio := lower(btrim(coalesce(v_personas->0->>'correo', '')));$a$,
      $a$  -- Solo el parqueo: una persona, con rol 'parqueo', que lo pide. Ese rol no existe fuera de este modo.
  if v_solo_parqueo and (n <> 1 or coalesce(v_personas->0->>'rol', '') <> 'parqueo' or not coalesce((v_personas->0->>'parqueo')::boolean, false)) then
    return jsonb_build_object('ok', false, 'error', 'La compra de solo el parqueo es de una persona que pide el parqueo.');
  end if;
  if not v_solo_parqueo and exists (select 1 from jsonb_array_elements(v_personas) e where e->>'rol' = 'parqueo') then
    return jsonb_build_object('ok', false, 'error', 'Para comprar solo el parqueo, usa la opción «Solo el parqueo».');
  end if;
  v_correo_envio := lower(btrim(coalesce(v_personas->0->>'correo', '')));$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and x->>'origen' = 'cr';$a$,
      $a$    -- Quien compra solo el parqueo no pide hospedaje ni alimentación.
    if r->>'rol' = 'parqueo' and ((r->>'hospedaje')::boolean or jsonb_array_length(r->'comidas') > 0 or coalesce(x->>'alimentacion', '') in ('si', 'tal_vez')) then
      return jsonb_build_object('ok', false, 'error', 'Quien compra solo el parqueo no pide hospedaje ni alimentación.');
    end if;
    v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and x->>'origen' = 'cr';$a$),
    -- inscribir: en el modo 'parqueo', solo la casilla de los datos.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  if not (coalesce((p->>'acepta_datos')::boolean, false) and coalesce((p->>'acepta_imagen')::boolean, false)
          and coalesce((p->>'acepta_reglamento')::boolean, false) and coalesce((p->>'acepta_seguro')::boolean, false)) then$a$,
      $a$  if not coalesce((p->>'acepta_datos')::boolean, false)
     or (not v_solo_parqueo and not (coalesce((p->>'acepta_imagen')::boolean, false)
          and coalesce((p->>'acepta_reglamento')::boolean, false) and coalesce((p->>'acepta_seguro')::boolean, false))) then$a$),
    -- inscribir: el documento vacío va como NULL, y lo no pedido se guarda como no aceptado.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$x->>'documento_tipo', btrim(x->>'documento'), r->>'correo',$a$,
      $a$nullif(x->>'documento_tipo', ''), nullif(btrim(coalesce(x->>'documento', '')), ''), r->>'correo',$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        v_iva, true, v_version,$a$,
      $a$        v_iva, not v_solo_parqueo, v_version,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        true, true, true, now(),$a$,
      $a$        true, not v_solo_parqueo, not v_solo_parqueo, now(),$a$),
    -- El parqueo, exacto en colones: 2 días a ₡1 500 son ₡3 000, no los ₡2 999 de pasar
    -- por los $6,52 redondeados. El monto en colones lleva esa diferencia (js/metropolitano-reglas.js, precio).
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        'parqueo_usd', interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia));$a$,
      $a$        'parqueo_usd', interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia),
        'parqueo_crc', cardinality(v_pdias) * v_parq.precio_crc_dia);$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        v_base + v_iva, round((v_base + v_iva) * 460)::int, v_comp, r->>'foto',$a$,
      $a$        v_base + v_iva, round((v_base + v_iva) * 460 + coalesce((r->>'parqueo_crc')::numeric - (r->>'parqueo_usd')::numeric * 460, 0))::int, v_comp, r->>'foto',$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    'monto_usd', v_total, 'monto_crc', round(v_total * 460)::int, 'con_iva', v_con_iva);$a$,
      $a$    'monto_usd', v_total, 'monto_crc', round(v_total * 460 + (select coalesce(sum((e->>'parqueo_crc')::numeric - (e->>'parqueo_usd')::numeric * 460), 0) from unnest(calc) e))::int,
    'con_iva', v_con_iva);$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if position(c->>1 in d) = 0 then
      raise exception 'No encontré en % el texto «%»', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
