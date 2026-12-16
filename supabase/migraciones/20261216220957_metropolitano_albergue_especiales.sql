-- Los invitados especiales del albergue del Metropolitano 2026 (16/12/2026).
--
-- Pedido del dueño: «poder también marcar si son invitados especiales, a ellos
-- nosotros les pondremos toda la ropa de cama entonces para que las de
-- limpieza sepan cuáles darles más prioridad». Las condiciones del hospedaje
-- dicen que solo los titulados reciben ropa de cama; esta marca suma a otras
-- personas (un invitado de la federación, un árbitro de afuera…).
--
-- 1. metropolitano_albergue_especial: una fila por persona marcada (la
--    inscripción y `persona`: 0 quien se inscribió, 1, 2… sus acompañantes),
--    igual que metropolitano_albergue_sexo. Va aparte de
--    metropolitano_albergue porque se marca aunque todavía no tenga
--    habitación. Sin políticas: nadie la lee fuera de administración; la
--    escribe metropolitano_albergue_especial_poner y la lee _ver.
-- 2. metropolitano_albergue_ver devuelve además `especial` (true o false).
--    Los titulados NO se guardan aquí: la página los cuenta como especiales
--    por su título, que ya viene en `titulo`.
--
-- Ver «Los invitados especiales y la lista para limpieza» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la marca
create table public.metropolitano_albergue_especial (
  inscripcion uuid not null references public.metropolitano_inscripciones(id) on delete cascade,
  persona int not null check (persona >= 0),
  marcado_en timestamptz not null default now(),
  marcado_por uuid default auth.uid(),
  primary key (inscripcion, persona)
);
alter table public.metropolitano_albergue_especial enable row level security;
revoke all on public.metropolitano_albergue_especial from anon, authenticated;

create or replace function public.metropolitano_albergue_especial_poner(p_inscripcion uuid, p_persona int, p_si boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if not coalesce(p_si, false) then
    delete from public.metropolitano_albergue_especial where inscripcion = p_inscripcion and persona = p_persona;
    return jsonb_build_object('ok', true);
  end if;
  if not exists (select 1 from interno.metropolitano_albergue_estadias() e
                  where e.inscripcion = p_inscripcion and e.persona = p_persona) then
    raise exception 'Esa persona no tiene hospedaje en el Estadio Nacional.' using errcode = '22023';
  end if;
  insert into public.metropolitano_albergue_especial (inscripcion, persona, marcado_por)
  values (p_inscripcion, p_persona, (select auth.uid()))
  on conflict (inscripcion, persona) do nothing;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_especial_poner(uuid, int, boolean) from public, anon;
grant execute on function public.metropolitano_albergue_especial_poner(uuid, int, boolean) to authenticated;

-- ------------------------------------------------------------- 2. _ver con la marca
-- Igual a la de 20261208173605_metropolitano_albergue_propuesta (comprobada contra
-- la base el 16/12/2026), con `especial` y su left join.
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
               'cuarto', a.cuarto, 'cama', a.cama, 'confirmada_en', a.confirmada_en,
               'especial', s.inscripcion is not null)
             order by m.numero, e.persona)
        from interno.metropolitano_albergue_estadias() e
        join public.metropolitano_inscripciones m on m.id = e.inscripcion
        left join public.metropolitano_albergue a on a.inscripcion = e.inscripcion and a.persona = e.persona
        left join public.metropolitano_albergue_sexo x on x.inscripcion = e.inscripcion and x.persona = e.persona
        left join public.metropolitano_albergue_especial s on s.inscripcion = e.inscripcion and s.persona = e.persona), '[]'::jsonb),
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
