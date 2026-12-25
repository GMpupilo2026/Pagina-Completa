-- Metropolitano 2026: el portón sin internet.
--
-- Pedido del dueño (24/12/2026): «En el dispositivo de las personas encargadas
-- del portón, que se puedan descargar los datos para que lo pueda usar sin
-- internet».
--
-- La lista de placas queda guardada en el celular y lo que se anota sin señal
-- espera ahí y se manda solo al volver. Hasta ahora la base ponía siempre la
-- hora de AHORA: una entrada de las 7 que llegaba a las 11 quedaba de las 11, y
-- una de anoche, en el día equivocado (o rechazada). Las dos funciones que
-- anotan aceptan p_entro, la hora en que pasó de verdad:
--   - sin p_entro, todo sigue igual;
--   - no puede ser del futuro (un reloj adelantado queda en ahora) ni de hace
--     más de 7 días;
--   - el día sale de esa hora, en Costa Rica, y las reglas son las de siempre.
-- Mandar dos veces lo mismo no repite nada: lo garantizan las claves únicas.
--
-- Una función con un parámetro más es otra función: se crea la nueva y se borra
-- la vieja, para que un pedido no pueda calzar con las dos.
--
-- Ver «El portón, sin internet» en docs/decisiones/cuentas-y-formularios.md.
do $bloque$
declare
  v_def text;
  v_cambio text[];
begin
  v_def := pg_get_functiondef('public.metropolitano_parqueo_entrada(text, date)'::regprocedure);
  foreach v_cambio slice 1 in array array[
    ['p_dia date DEFAULT NULL::date)', 'p_dia date DEFAULT NULL::date, p_entro timestamp with time zone DEFAULT NULL::timestamp with time zone)'],
    [$t$  v_dia date := (now() at time zone 'America/Costa_Rica')::date;$t$,
     $t$  v_entro timestamptz := least(coalesce(p_entro, now()), now());
  v_dia date := (v_entro at time zone 'America/Costa_Rica')::date;$t$],
    [$t$  -- Otro día, solo administración$t$,
     $t$  if v_entro < now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'estado', 'vieja', 'placa', v_placa, 'error', 'Esa entrada es de hace más de una semana: no se anota.');
  end if;
  -- Otro día, solo administración$t$],
    ['metropolitano_parqueo_libre_entradas (libre, dia, por) values (v_l.id, v_dia, auth.uid())',
     'metropolitano_parqueo_libre_entradas (libre, dia, entro, por) values (v_l.id, v_dia, v_entro, auth.uid())'],
    ['metropolitano_parqueo_entradas (inscripcion, dia, placa, por) values (v_r.id, v_dia, v_placa, auth.uid())',
     'metropolitano_parqueo_entradas (inscripcion, dia, placa, entro, por) values (v_r.id, v_dia, v_placa, v_entro, auth.uid())']
  ] loop
    if (length(v_def) - length(replace(v_def, v_cambio[1], ''))) / length(v_cambio[1]) <> 1 then
      raise exception 'metropolitano_parqueo_entrada no trae una sola vez: %', v_cambio[1];
    end if;
    v_def := replace(v_def, v_cambio[1], v_cambio[2]);
  end loop;
  execute v_def;

  v_def := pg_get_functiondef('public.metropolitano_parqueo_manual_anotar(text, text, text)'::regprocedure);
  foreach v_cambio slice 1 in array array[
    ['p_telefono text)', 'p_telefono text, p_entro timestamp with time zone DEFAULT NULL::timestamp with time zone)'],
    [$t$  v_dia date := (now() at time zone 'America/Costa_Rica')::date;$t$,
     $t$  v_entro timestamptz := least(coalesce(p_entro, now()), now());
  v_dia date := (v_entro at time zone 'America/Costa_Rica')::date;$t$],
    [$t$  if not exists (select 1 from interno.metropolitano_parqueo_dias()$t$,
     $t$  if v_entro < now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'estado', 'vieja', 'error', 'Esa entrada es de hace más de una semana: no se anota.');
  end if;
  if not exists (select 1 from interno.metropolitano_parqueo_dias()$t$],
    ['telefono, inscripcion, monto_crc, por)', 'telefono, inscripcion, monto_crc, entro, por)'],
    ['where p.id), 0), (select auth.uid()))', 'where p.id), 0), v_entro, (select auth.uid()))']
  ] loop
    if (length(v_def) - length(replace(v_def, v_cambio[1], ''))) / length(v_cambio[1]) <> 1 then
      raise exception 'metropolitano_parqueo_manual_anotar no trae una sola vez: %', v_cambio[1];
    end if;
    v_def := replace(v_def, v_cambio[1], v_cambio[2]);
  end loop;
  execute v_def;
end;
$bloque$;

drop function public.metropolitano_parqueo_entrada(text, date);
drop function public.metropolitano_parqueo_manual_anotar(text, text, text);
revoke execute on function public.metropolitano_parqueo_entrada(text, date, timestamptz) from public, anon;
revoke execute on function public.metropolitano_parqueo_manual_anotar(text, text, text, timestamptz) from public, anon;
grant execute on function public.metropolitano_parqueo_entrada(text, date, timestamptz) to authenticated;
grant execute on function public.metropolitano_parqueo_manual_anotar(text, text, text, timestamptz) to authenticated;
