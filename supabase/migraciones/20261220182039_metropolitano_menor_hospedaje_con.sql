-- Metropolitano 2026: el menor de edad que pide hospedaje dice con quién se queda.
--
-- Pedido del dueño (20/12/2026): «si una persona es menor de edad y solicita hospedaje,
-- que sea obligatorio que coloquen con quien se va a quedar».
--
-- - metropolitano_inscripciones.hospedaje_con: el nombre y los apellidos de esa persona adulta.
-- - metropolitano_inscribir(): lo exige al menor (la edad al 26 de diciembre) que pide
--   hospedaje, y al invitado GM, IM o WGM menor que se queda en el Estadio Nacional.
--   Las inscripciones ya hechas no se tocan.
--
-- Ver «El menor que se hospeda dice con quién se queda» en docs/decisiones/cuentas-y-formularios.md.
alter table public.metropolitano_inscripciones add column hospedaje_con text;
comment on column public.metropolitano_inscripciones.hospedaje_con is
  'La persona adulta con quien se queda en el hospedaje un menor de edad (obligatoria desde el 20/12/2026).';

do $migracion$
declare
  d text := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  cambios constant text[][] := array[
    array[$a$    -- El hospedaje es en habitación compartida: hay que aceptarlo, y cada
$a$, $b$    -- El menor de edad que se hospeda dice con qué persona adulta se queda (desde el 20/12/2026).
    if coalesce((r->>'edad')::int < 18, false)
       and ((r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and coalesce((x->>'tit_hospedaje')::boolean, true)))
       and btrim(coalesce(x->>'hospedaje_con', '')) !~ '\S{2,}\s+\S{2,}' then
      return jsonb_build_object('ok', false, 'persona', i, 'error', quien
        || 'es menor de edad y pide hospedaje: falta el nombre y los apellidos de la persona adulta con quien se va a quedar. Si no ves esa pregunta, recarga la página.');
    end if;
    -- El hospedaje es en habitación compartida: hay que aceptarlo, y cada
$b$],
    array[$a$        agregado_a, hospedaje_espera, iva_usd,$a$, $b$        hospedaje_con, agregado_a, hospedaje_espera, iva_usd,$b$],
    array[$a$        -- La lista de espera del hospedaje (desde el 29/11/2026): solo quien no se hospeda.
$a$, $b$        case when (r->>'edad')::int < 18 and ((r->>'hospedaje')::boolean or (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and coalesce((x->>'tit_hospedaje')::boolean, true)))
             then left(btrim(x->>'hospedaje_con'), 120) end,
        -- La lista de espera del hospedaje (desde el 29/11/2026): solo quien no se hospeda.
$b$]];
  k int;
begin
  for k in 1 .. array_length(cambios, 1) loop
    if (length(d) - length(replace(d, cambios[k][1], ''))) / length(cambios[k][1]) <> 1 then
      raise exception 'No encontré en metropolitano_inscribir() el lugar del cambio %.', k;
    end if;
    d := replace(d, cambios[k][1], cambios[k][2]);
  end loop;
  execute d;
end
$migracion$;
