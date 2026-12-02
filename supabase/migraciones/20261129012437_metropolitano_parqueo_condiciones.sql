-- Metropolitano 2026: las condiciones del parqueo y los invitados titulados.
--
-- Pedidos del dueño (28/11/2026):
--
-- 1. «Para el parqueo solo, que salga lo de cuidar sus pertenencias, y aceptar
--    las políticas de que no nos hacemos responsables por pérdidas y todo eso».
--    Quien compra solo el parqueo no acepta «Seguro y responsabilidad» (es de
--    quien viene al torneo): acepta las condiciones del parqueo (cuida sus
--    pertenencias y exime a la organización de robos, pérdidas y daños al
--    vehículo y a lo que tenga adentro). Va en las mismas columnas que la
--    exoneración del torneo: acepta_seguro = true y exoneracion_version =
--    'metropolitano-2026-parqueo-v1' (el texto está en
--    inscripcion-metropolitano.html, #acepta-parqueo-texto; si cambia, se sube
--    la versión aquí). Sin esa casilla, la base no lo inscribe.
--
-- 2. «A los invitados preguntar si necesita hospedaje, ya que algunos puede que
--    se queden en otro lado; si no ocupa, que no le aparezcan los datos». El
--    invitado (jugador GM, IM o WGM) manda tit_hospedaje. Con false: el de
--    Costa Rica no da sus días en el Estadio Nacional, no acepta las
--    condiciones del hospedaje y no ocupa cama; el de afuera sigue dando su
--    viaje. Sin el dato (los envíos de antes), se hospeda, como siempre. Lo que
--    queda guardado es hospedaje_version: el invitado que se hospeda la tiene y
--    el que no, no; así lo leen el cupo de camas (metropolitano_noches) y la
--    logística.
--
-- 3. «A los invitados tampoco se les cobra parqueo ni alimentación». La
--    alimentación ya no se les cobraba; el parqueo, ahora tampoco: apartan su
--    espacio (cuenta en el cupo del día) sin costo.
--
-- Ver «Las condiciones del parqueo y los invitados que no se hospedan» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  -- El invitado se hospeda salvo que diga que no.
  hosp_inscribir constant text := $t$coalesce((x->>'tit_hospedaje')::boolean, true)$t$;
  cambios constant jsonb := jsonb_build_array(
    -- 1. Las condiciones del parqueo.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$                    then 'metropolitano-2026-v2-con-extranjeros' else 'metropolitano-2026-v2-nacionales' end;$a$,
      $a$                    then 'metropolitano-2026-v2-con-extranjeros' else 'metropolitano-2026-v2-nacionales' end;
  -- Quien compra solo el parqueo acepta las condiciones del parqueo, no las del torneo.
  if v_solo_parqueo then
    v_version := 'metropolitano-2026-parqueo-v1';
  end if;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  if not coalesce((p->>'acepta_datos')::boolean, false)
     or (not v_solo_parqueo and not (coalesce((p->>'acepta_imagen')::boolean, false)$a$,
      $a$  if not coalesce((p->>'acepta_datos')::boolean, false)
     or (v_solo_parqueo and not coalesce((p->>'acepta_seguro')::boolean, false))
     or (not v_solo_parqueo and not (coalesce((p->>'acepta_imagen')::boolean, false)$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        v_iva, not v_solo_parqueo, v_version,$a$,
      $a$        v_iva, true, v_version,$a$),
    -- 2. El invitado que no se hospeda: sin días en el Estadio, sin condiciones, sin cama.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and x->>'origen' = 'cr';$a$,
      $a$    -- El invitado de Costa Rica da sus días en el Estadio solo si se hospeda ahí.
    v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and x->>'origen' = 'cr' and $a$ || hosp_inscribir || ';'),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    if ((r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')))$a$,
      $a$    if ((r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and $a$ || hosp_inscribir || '))'),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        ((r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM'))) and coalesce((x->>'acepta_hospedaje')::boolean, false),$a$,
      $a$        ((r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and $a$ || hosp_inscribir || $a$)) and coalesce((x->>'acepta_hospedaje')::boolean, false),$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        case when (r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')) then 'metropolitano-2026-hospedaje-v2' end,$a$,
      $a$        case when (r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and $a$ || hosp_inscribir || $a$) then 'metropolitano-2026-hospedaje-v2' end,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$           where calc[t.k]->>'rol' = 'jugador' and calc[t.k]->>'titulo' in ('GM', 'IM', 'WGM'))$a$,
      $a$           where calc[t.k]->>'rol' = 'jugador' and calc[t.k]->>'titulo' in ('GM', 'IM', 'WGM')
             and coalesce((t.e->>'tit_hospedaje')::boolean, true))$a$),
    jsonb_build_array('interno.metropolitano_noches()',
      $a$     where m.estado = 'activa' and m.rol = 'jugador' and m.titulo in ('GM', 'IM', 'WGM')$a$,
      $a$     where m.estado = 'activa' and m.rol = 'jugador' and m.titulo in ('GM', 'IM', 'WGM')
       and m.hospedaje_version is not null  -- el invitado que se queda en otro lado no ocupa cama$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$     where a.titulado and coalesce(a.viaje->>'llegada', '')$a$,
      $a$     where a.titulado and a.hospedaje_version is not null and coalesce(a.viaje->>'llegada', '')$a$),
    -- Al corregir: el invitado de Costa Rica que no se hospeda no tiene días que dar.
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$        if v_tit and (v_viaje->>'llegada' is null$a$,
      $a$        if v_tit and (v_r.origen = 'fuera' or v_r.hospedaje_version is not null) and (v_viaje->>'llegada' is null$a$),
    -- 3. Al invitado no se le cobra el parqueo.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      r := r || jsonb_build_object('monto', (r->>'monto')::numeric + interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia),
        'parqueo', true, 'placa', v_placa, 'placa2', v_placa2, 'parqueo_dias', to_jsonb(v_pdias),
        'parqueo_usd', interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia),
        'parqueo_crc', cardinality(v_pdias) * v_parq.precio_crc_dia);$a$,
      $a$      -- Al invitado (GM, IM o WGM) el parqueo no se le cobra: aparta su espacio sin costo.
      v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM');
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric + case when v_tit then 0 else interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia) end,
        'parqueo', true, 'placa', v_placa, 'placa2', v_placa2, 'parqueo_dias', to_jsonb(v_pdias),
        'parqueo_usd', case when v_tit then 0 else interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia) end,
        'parqueo_crc', case when v_tit then 0 else cardinality(v_pdias) * v_parq.precio_crc_dia end);$a$)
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
