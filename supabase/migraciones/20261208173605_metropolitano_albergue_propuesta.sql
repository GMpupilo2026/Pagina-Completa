-- Metropolitano 2026: el albergue, una propuesta de asignación automática.
--
-- Pedido del dueño (8/12/2026): «que se le dé prioridad a las familias y a
-- las personas de no compartir […] le damos una habitación aunque sea grande
-- pero primero que esté sola […] Una vez que estén llenas es donde ahí
-- empezamos a hacer que compartan. Siempre manteniendo algún tipo de
-- equidad», y las de 2 camas para los titulados, «porque ellos van a ir
-- completamente solos». La propuesta la arma la página
-- (js/metropolitano-albergue-propuesta.js); la base solo le da lo que le
-- faltaba y la aplica de una vez.
--
-- 1. EL SEXO DE LOS ACOMPAÑANTES (metropolitano_albergue_sexo): la
--    inscripción no lo pide; la página lo deduce del parentesco («madre» →
--    mujer, «papá» → hombre) y administración lo corrige a mano cuando no se
--    puede deducir o se dedujo mal. También sirve para corregir el de quien
--    se inscribió sin tocar su inscripción. Una fila por persona; sin fila,
--    vale lo deducido. Solo administración (la tabla no tiene políticas; se
--    escribe con metropolitano_albergue_sexo_poner y se lee con _ver).
-- 2. metropolitano_albergue_ver devuelve además el título (GM, IM…) de quien
--    se inscribió y el sexo puesto a mano (`sexo_a_mano`).
-- 3. metropolitano_albergue_asignar_varios: aplica la propuesta entera o
--    nada. Asigna una por una con metropolitano_albergue_asignar (el mismo
--    cupo noche por noche, el mismo bloqueo de la habitación), y si una
--    falla se deshacen todas. No mueve a nadie: si alguien ya tiene
--    habitación (la asignaron en otra pestaña mientras se revisaba la
--    propuesta), rechaza la lista y hay que volver a proponer. Lo asignado
--    queda sin confirmar: el dueño lo revisa y confirma como siempre.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
--
-- Ver «La propuesta automática» en docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. el sexo a mano
create table public.metropolitano_albergue_sexo (
  inscripcion     uuid not null references public.metropolitano_inscripciones(id) on delete cascade,
  persona         smallint not null check (persona between 0 and 20),
  sexo            text not null check (sexo in ('m', 'f')),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid,
  primary key (inscripcion, persona)
);
alter table public.metropolitano_albergue_sexo enable row level security;
revoke all on public.metropolitano_albergue_sexo from anon, authenticated;

create or replace function public.metropolitano_albergue_sexo_poner(p_inscripcion uuid, p_persona int, p_sexo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sexo text := nullif(lower(btrim(coalesce(p_sexo, ''))), '');
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if v_sexo is null then
    delete from public.metropolitano_albergue_sexo where inscripcion = p_inscripcion and persona = p_persona;
    return jsonb_build_object('ok', true);
  end if;
  if v_sexo not in ('m', 'f') then
    raise exception 'El sexo es «m» o «f».' using errcode = '22023';
  end if;
  if not exists (select 1 from interno.metropolitano_albergue_estadias() e
                  where e.inscripcion = p_inscripcion and e.persona = p_persona) then
    raise exception 'Esa persona no tiene hospedaje en el Estadio Nacional.' using errcode = '22023';
  end if;
  insert into public.metropolitano_albergue_sexo as x (inscripcion, persona, sexo, actualizado_por)
  values (p_inscripcion, p_persona, v_sexo, (select auth.uid()))
  on conflict (inscripcion, persona) do update
     set sexo = excluded.sexo, actualizado_en = now(), actualizado_por = excluded.actualizado_por;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_sexo_poner(uuid, int, text) from public, anon;
grant execute on function public.metropolitano_albergue_sexo_poner(uuid, int, text) to authenticated;

-- ------------------------------------------------------------- 2. la página ve el título y el sexo a mano
create or replace function public.metropolitano_albergue_ver()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'cuartos', (select jsonb_agg(to_jsonb(c) order by c.piso, c.orden) from public.metropolitano_albergue_cuartos c),
    'personas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'inscripcion', e.inscripcion, 'persona', e.persona,
               'codigo', 'MET-' || lpad(m.numero::text, 4, '0'),
               'nombre', case when e.persona = 0 then btrim(m.nombre || ' ' || coalesce(m.apellidos, ''))
                              else coalesce(nullif(btrim(m.acompanantes_detalle->(e.persona - 1)->>'nombre'), ''), 'Acompañante ' || e.persona) end,
               'acompanante_de', case when e.persona > 0 then btrim(m.nombre || ' ' || coalesce(m.apellidos, '')) end,
               'parentesco', case when e.persona > 0 then m.acompanantes_detalle->(e.persona - 1)->>'parentesco' end,
               'sexo', case when e.persona = 0 then m.sexo end,
               'sexo_a_mano', x.sexo,
               'titulo', case when e.persona = 0 then m.titulo end,
               'nacimiento', case when e.persona = 0 then m.nacimiento::text else m.acompanantes_detalle->(e.persona - 1)->>'nacimiento' end,
               'rol', case when e.persona = 0 then m.rol else 'acompanante' end,
               'delegacion', m.delegacion, 'grupo', m.grupo, 'preferencia', m.habitacion,
               'desde', e.desde, 'hasta', e.hasta, 'pago_estado', m.pago_estado,
               'cuarto', a.cuarto, 'cama', a.cama, 'confirmada_en', a.confirmada_en)
             order by m.numero, e.persona)
        from interno.metropolitano_albergue_estadias() e
        join public.metropolitano_inscripciones m on m.id = e.inscripcion
        left join public.metropolitano_albergue a on a.inscripcion = e.inscripcion and a.persona = e.persona
        left join public.metropolitano_albergue_sexo x on x.inscripcion = e.inscripcion and x.persona = e.persona), '[]'::jsonb),
    -- Asignadas que ya no duermen ahí (anularon, quitaron el hospedaje o un acompañante): para liberarlas.
    'sueltas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'inscripcion', a.inscripcion, 'persona', a.persona, 'cuarto', a.cuarto,
               'codigo', 'MET-' || lpad(m.numero::text, 4, '0'),
               'nombre', btrim(m.nombre || ' ' || coalesce(m.apellidos, '')) || case when a.persona > 0 then ' (acompañante ' || a.persona || ')' else '' end)
             order by a.cuarto)
        from public.metropolitano_albergue a
        join public.metropolitano_inscripciones m on m.id = a.inscripcion
       where not exists (select 1 from interno.metropolitano_albergue_estadias() e
                          where e.inscripcion = a.inscripcion and e.persona = a.persona)), '[]'::jsonb));
end;
$$;
revoke execute on function public.metropolitano_albergue_ver() from public, anon;
grant execute on function public.metropolitano_albergue_ver() to authenticated;

-- ------------------------------------------------------------- 3. aplicar la propuesta de una vez
create or replace function public.metropolitano_albergue_asignar_varios(p_lista jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
  v_ins uuid; v_per int; v_cuarto text;
  v_n int := 0;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if p_lista is null or jsonb_typeof(p_lista) <> 'array' or jsonb_array_length(p_lista) = 0 then
    raise exception 'La propuesta viene vacía.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lista) > 500 then
    raise exception 'La propuesta trae demasiadas personas.' using errcode = '22023';
  end if;
  for v in select * from jsonb_array_elements(p_lista) loop
    v_ins := (v->>'inscripcion')::uuid;
    v_per := (v->>'persona')::int;
    v_cuarto := nullif(btrim(coalesce(v->>'cuarto', '')), '');
    if v_ins is null or v_per is null or v_cuarto is null then
      raise exception 'A la propuesta le falta la persona o la habitación.' using errcode = '22023';
    end if;
    if exists (select 1 from public.metropolitano_albergue a where a.inscripcion = v_ins and a.persona = v_per) then
      raise exception 'Alguien de la propuesta ya tiene habitación: vuelve a proponer.' using errcode = '23505';
    end if;
    -- Si falla (la habitación se llenó, ya no tiene hospedaje…), la excepción deshace todas.
    perform public.metropolitano_albergue_asignar(v_ins, v_per, v_cuarto);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'asignadas', v_n);
end;
$$;
revoke execute on function public.metropolitano_albergue_asignar_varios(jsonb) from public, anon;
grant execute on function public.metropolitano_albergue_asignar_varios(jsonb) to authenticated;
