-- Metropolitano 2026: el parqueo no se le cobra al árbitro.
--
-- Pedido del dueño (16/12/2026): «que el parqueo sea gratis para los
-- árbitros». Hasta hoy el árbitro no pagaba inscripción pero sí el parqueo
-- (solo el jugador GM, IM o WGM invitado lo tenía sin costo). Ahora el
-- árbitro —también «Delegado y árbitro», que va con rol 'arbitro'— aparta su
-- espacio como cualquiera (sus días, su placa, el cupo de cada día), pero
-- `monto`, `parqueo_usd` y `parqueo_crc` quedan en cero, igual que los del
-- invitado. La página hace la misma cuenta en MetropolitanoReglas.precio().
--
-- Se cambia SOLO el bloque del parqueo de metropolitano_inscribir(): el
-- bloque se reemplaza entero y la migración se detiene si no lo encuentra
-- exactamente una vez. `v_tit` no se toca (la alimentación la vuelve a
-- calcular a su manera): el árbitro se pregunta aparte, por su rol.
-- `create or replace` conserva los permisos de la función.
--
-- Las inscripciones de árbitros ya guardadas con el parqueo cobrado no se
-- tocan aquí: si hay alguna, la corrige administración (ver «El parqueo» en
-- docs/decisiones/cuentas-y-formularios.md).

do $bloque$
declare
  v_viejo constant text := $v$      -- Al invitado (GM, IM o WGM) el parqueo no se le cobra: aparta su espacio sin costo.
      v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM');
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric + case when v_tit then 0 else interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia) end,
        'parqueo', true, 'placa', v_placa, 'placa2', v_placa2, 'parqueo_dias', to_jsonb(v_pdias),
        'parqueo_usd', case when v_tit then 0 else interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia) end,
        'parqueo_crc', case when v_tit then 0 else cardinality(v_pdias) * v_parq.precio_crc_dia end);$v$;
  v_nuevo constant text := $v$      -- Al invitado (GM, IM o WGM) el parqueo no se le cobra: aparta su espacio sin costo.
      -- Al árbitro tampoco (16/12/2026), tenga o no título.
      v_tit := r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM');
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric + case when v_tit or r->>'rol' = 'arbitro' then 0 else interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia) end,
        'parqueo', true, 'placa', v_placa, 'placa2', v_placa2, 'parqueo_dias', to_jsonb(v_pdias),
        'parqueo_usd', case when v_tit or r->>'rol' = 'arbitro' then 0 else interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia) end,
        'parqueo_crc', case when v_tit or r->>'rol' = 'arbitro' then 0 else cardinality(v_pdias) * v_parq.precio_crc_dia end);$v$;
  v_def text := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  v_veces int;
begin
  v_veces := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
  if v_veces <> 1 then
    raise exception 'metropolitano_inscribir lleva el bloque del parqueo % veces (se esperaba 1): no se toca', v_veces;
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end;
$bloque$;
