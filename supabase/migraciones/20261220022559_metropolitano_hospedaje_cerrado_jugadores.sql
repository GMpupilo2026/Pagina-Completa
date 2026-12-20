-- El hospedaje del Metropolitano ya no se le ofrece a los jugadores nuevos.
--
-- Pedido del dueño (19/12/2026): «inscripciones nuevas de jugadores, ya no permita más
-- hospedaje, si necesita que se contacte conmigo por WhatsApp para ver si lo puedo acomodar».
-- No se usa el tope de camas porque ese cierra a todos: el acompañante de un menor que ya
-- tiene cama, el delegado, el entrenador y el árbitro lo siguen pidiendo. Los GM, IM y WGM
-- invitados tampoco cambian (su hospedaje lo da la organización). Las inscripciones ya
-- hechas no se tocan. Para volver a abrirlo: jugadores_cerrado = false.
--
-- Ver «El hospedaje, cerrado para los jugadores nuevos» en docs/decisiones/cuentas-y-formularios.md.
alter table public.metropolitano_hospedaje add column jugadores_cerrado boolean not null default false;
comment on column public.metropolitano_hospedaje.jugadores_cerrado is
  'true: una inscripción nueva de jugador no puede pedir hospedaje (se le manda a escribir por WhatsApp).';
update public.metropolitano_hospedaje set jugadores_cerrado = true where id;

-- Lo que lee el formulario: ahora dice también si está cerrado para los jugadores.
create or replace function public.metropolitano_hospedaje_ver()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_camas int;
  v_cerrado boolean;
begin
  select h.camas, h.jugadores_cerrado into v_camas, v_cerrado from public.metropolitano_hospedaje h where h.id;
  v_cerrado := coalesce(v_cerrado, false);
  if v_camas is null then
    return jsonb_build_object('limite', false, 'jugadores_cerrado', v_cerrado);
  end if;
  return (select jsonb_build_object('limite', true, 'jugadores_cerrado', v_cerrado,
      'quedan', jsonb_object_agg(o.noche::text, greatest(v_camas - o.personas, 0)),
      'lleno', bool_and(v_camas - o.personas <= 0) filter (where o.noche between date '2026-12-25' and date '2026-12-29'))
    from interno.metropolitano_noches() o);
end;
$function$;

-- La puerta de verdad: la base rechaza el envío aunque la página esté abierta desde antes.
do $migracion$
declare
  d text := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  ancla constant text := $a$    -- El hospedaje es en habitación compartida: hay que aceptarlo, y cada
$a$;
begin
  if (length(d) - length(replace(d, ancla, ''))) / length(ancla) <> 1 then
    raise exception 'No encontré en metropolitano_inscribir() dónde cerrar el hospedaje.';
  end if;
  execute replace(d, ancla, $a$    -- Cerrado para los jugadores nuevos (metropolitano_hospedaje.jugadores_cerrado).
    if (r->>'hospedaje')::boolean and r->>'rol' = 'jugador' and coalesce(r->>'titulo', '') not in ('GM', 'IM', 'WGM')
       and exists (select 1 from public.metropolitano_hospedaje h where h.id and h.jugadores_cerrado) then
      return jsonb_build_object('ok', false, 'persona', i, 'error', quien
        || 'el hospedaje ya está lleno para los jugadores nuevos. Quita el hospedaje para seguir con la inscripción; si lo necesitas, escribe por WhatsApp al +506 8309-2291.');
    end if;
$a$ || ancla);
end
$migracion$;
