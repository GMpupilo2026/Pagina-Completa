-- El encargado de cada habitación del albergue, elegido a mano (16/12/2026).
--
-- Pedido del dueño: «que se pueda elegir el encargado a mano». Hasta hoy la
-- página lo calculaba con una regla (adultos primero; entrenador, delegado,
-- árbitro, acompañantes, jugadores; a igual rol, con foto y de más edad). Con
-- esto, administración puede fijar a una persona de la habitación; la regla
-- queda para las habitaciones sin elegido.
--
-- Va en la misma habitación (metropolitano_albergue_cuartos), dos columnas:
-- la inscripción y la `persona` (0 quien se inscribió, 1, 2… sus
-- acompañantes). metropolitano_albergue_ver ya devuelve la fila entera de cada
-- habitación (to_jsonb), así que no hay que tocarla.
--
-- No se borra cuando la persona sale o se mueve de habitación: la página solo
-- lo usa si la persona sigue asignada ahí y duerme esa noche; si no, vuelve a
-- la regla y lo dice. Quien lo elige solo puede elegir a alguien asignado a
-- esa habitación.
--
-- Ver «Quién duerme en cada habitación y quién queda a cargo» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_albergue_cuartos
  add column encargado_inscripcion uuid references public.metropolitano_inscripciones(id) on delete set null,
  add column encargado_persona int check (encargado_persona >= 0);

create or replace function public.metropolitano_albergue_encargado_poner(p_cuarto text, p_inscripcion uuid, p_persona int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.metropolitano_albergue_cuartos where numero = p_cuarto) then
    raise exception 'Esa habitación no existe.' using errcode = '22023';
  end if;
  -- Sin persona: vuelve a la regla automática.
  if p_inscripcion is null or p_persona is null then
    update public.metropolitano_albergue_cuartos
       set encargado_inscripcion = null, encargado_persona = null
     where numero = p_cuarto;
    return jsonb_build_object('ok', true);
  end if;
  if not exists (select 1 from public.metropolitano_albergue a
                  where a.inscripcion = p_inscripcion and a.persona = p_persona and a.cuarto = p_cuarto) then
    raise exception 'Esa persona no está asignada a esta habitación.' using errcode = '22023';
  end if;
  update public.metropolitano_albergue_cuartos
     set encargado_inscripcion = p_inscripcion, encargado_persona = p_persona
   where numero = p_cuarto;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_encargado_poner(text, uuid, int) from public, anon;
grant execute on function public.metropolitano_albergue_encargado_poner(text, uuid, int) to authenticated;
