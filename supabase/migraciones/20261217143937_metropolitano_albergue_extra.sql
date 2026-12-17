-- Gente de más en una habitación del albergue: colchón extra o compartiendo cama (17/12/2026).
--
-- Pedido del dueño: «permitirme agregar alguien más a las habitaciones (pueden
-- colocar colchones extra o familias de 3 en una de 2, comparten cama)».
--
-- Una columna en metropolitano_albergue: `extra` es null (duerme en una cama
-- de la habitación, lo de siempre), 'colchon' (un colchón extra en el piso) o
-- 'comparte' (comparte cama con alguien de la habitación). Quien entra de
-- extra NO cuenta contra la capacidad (las camas): la capacidad sigue diciendo
-- cuántas camas hay, y los extras se suman aparte.
--
-- - metropolitano_albergue_asignar_extra: lo mismo que asignar (solo
--   administración; que tenga hospedaje; que la habitación se preste y no esté
--   reservada) pero sin mirar el cupo de camas. Solo en habitaciones: en un
--   espacio con colchonetas se sube la capacidad. Hasta 6 extras la misma
--   noche en una habitación, para que un error de dedo no meta a 40.
-- - metropolitano_albergue_asignar: al contar si la habitación está llena,
--   salta a los extras; quien se asigna por aquí queda en una cama (extra null).
-- - metropolitano_albergue_cuarto: al bajar la capacidad, cuenta solo a los
--   que duermen en cama.
-- - metropolitano_albergue_cama: un extra no tiene cama de camarote.
-- - metropolitano_albergue_ver: devuelve `extra`.
--
-- Ver «Gente de más: colchón extra o compartiendo cama» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_albergue
  add column extra text check (extra in ('colchon', 'comparte'));

create or replace function public.metropolitano_albergue_asignar_extra(p_inscripcion uuid, p_persona int, p_cuarto text, p_como text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d date; v_h date;
  v_c public.metropolitano_albergue_cuartos;
  v_noche date; v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if p_como is null or p_como not in ('colchon', 'comparte') then
    raise exception 'Se agrega con un colchón extra o compartiendo cama.' using errcode = '22023';
  end if;
  select e.desde, e.hasta into v_d, v_h
    from interno.metropolitano_albergue_estadias() e
   where e.inscripcion = p_inscripcion and e.persona = p_persona;
  if not found then
    raise exception 'Esa persona no tiene hospedaje en el Estadio Nacional.' using errcode = '22023';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = btrim(coalesce(p_cuarto, '')) for update;
  if not found then
    raise exception 'No existe la habitación %.', p_cuarto using errcode = '22023';
  end if;
  if v_c.tipo <> 'habitacion' then
    raise exception 'En «%» no hace falta: se sube la capacidad del espacio.', v_c.nombre using errcode = '22023';
  end if;
  if not v_c.se_presta then
    raise exception 'La habitación % no se presta.', v_c.numero using errcode = '22023';
  end if;
  if v_c.reservada_para is not null then
    raise exception 'La habitación % está reservada para %.', v_c.numero, v_c.reservada_para using errcode = '22023';
  end if;
  -- La primera noche de su estadía con 6 extras ya, sin contarla a ella.
  select g::date, count(*) into v_noche, v_n
    from generate_series(v_d, v_h - 1, interval '1 day') g
    join public.metropolitano_albergue a
      on a.cuarto = v_c.numero and a.extra is not null and not (a.inscripcion = p_inscripcion and a.persona = p_persona)
    join interno.metropolitano_albergue_estadias() e
      on e.inscripcion = a.inscripcion and e.persona = a.persona and e.desde <= g::date and g::date < e.hasta
   group by g
  having count(*) >= 6
   order by g limit 1;
  if v_noche is not null then
    raise exception 'La habitación % ya tiene % personas de más la noche del %.', v_c.numero, v_n, to_char(v_noche, 'DD/MM') using errcode = '23514';
  end if;
  insert into public.metropolitano_albergue as a (inscripcion, persona, cuarto, extra, actualizado_por)
  values (p_inscripcion, p_persona, v_c.numero, p_como, (select auth.uid()))
  on conflict (inscripcion, persona) do update
     set cuarto = excluded.cuarto,
         extra = excluded.extra,
         -- Lo confirmado es lo que se le dice: si cambia la habitación o cómo duerme, deja de estarlo.
         confirmada_en = case when a.cuarto = excluded.cuarto and a.extra is not distinct from excluded.extra then a.confirmada_en end,
         confirmada_por = case when a.cuarto = excluded.cuarto and a.extra is not distinct from excluded.extra then a.confirmada_por end,
         cama = null,
         actualizado_en = now(), actualizado_por = excluded.actualizado_por;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_asignar_extra(uuid, int, text, text) from public, anon;
grant execute on function public.metropolitano_albergue_asignar_extra(uuid, int, text, text) to authenticated;

CREATE OR REPLACE FUNCTION public.metropolitano_albergue_asignar(p_inscripcion uuid, p_persona integer, p_cuarto text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_d date; v_h date;
  v_c public.metropolitano_albergue_cuartos;
  v_noche date; v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_cuarto, '')), '') is null then
    delete from public.metropolitano_albergue where inscripcion = p_inscripcion and persona = p_persona;
    return jsonb_build_object('ok', true);
  end if;
  select e.desde, e.hasta into v_d, v_h
    from interno.metropolitano_albergue_estadias() e
   where e.inscripcion = p_inscripcion and e.persona = p_persona;
  if not found then
    raise exception 'Esa persona no tiene hospedaje en el Estadio Nacional.' using errcode = '22023';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = btrim(p_cuarto) for update;
  if not found then
    raise exception 'No existe la habitación %.', p_cuarto using errcode = '22023';
  end if;
  if not v_c.se_presta then
    raise exception 'La habitación % no se presta.', v_c.numero using errcode = '22023';
  end if;
  if v_c.reservada_para is not null then
    raise exception 'La habitación % está reservada para %.', v_c.numero, v_c.reservada_para using errcode = '22023';
  end if;
  -- La primera noche de su estadía en que ya no queda cama, sin contarla a ella
  -- (los extras, en colchón o compartiendo cama, no ocupan cama).
  select g::date, count(*) into v_noche, v_n
    from generate_series(v_d, v_h - 1, interval '1 day') g
    join public.metropolitano_albergue a
      on a.cuarto = v_c.numero and a.extra is null and not (a.inscripcion = p_inscripcion and a.persona = p_persona)
    join interno.metropolitano_albergue_estadias() e
      on e.inscripcion = a.inscripcion and e.persona = a.persona and e.desde <= g::date and g::date < e.hasta
   group by g
  having count(*) >= v_c.capacidad
   order by g limit 1;
  if v_noche is not null or v_c.capacidad = 0 then
    raise exception 'La habitación % ya está llena la noche del %: % de %.', v_c.numero,
      to_char(coalesce(v_noche, v_d), 'DD/MM'), coalesce(v_n, 0), v_c.capacidad using errcode = '23514';
  end if;
  insert into public.metropolitano_albergue as a (inscripcion, persona, cuarto, actualizado_por)
  values (p_inscripcion, p_persona, v_c.numero, (select auth.uid()))
  on conflict (inscripcion, persona) do update
     set cuarto = excluded.cuarto,
         -- Moverla (o pasarla de extra a una cama) le quita la confirmación: lo confirmado es lo que se le dice.
         confirmada_en = case when a.cuarto = excluded.cuarto and a.extra is null then a.confirmada_en end,
         confirmada_por = case when a.cuarto = excluded.cuarto and a.extra is null then a.confirmada_por end,
         -- La cama (abajo o arriba) era de la otra habitación.
         cama = case when a.cuarto = excluded.cuarto then a.cama end,
         extra = null,
         actualizado_en = now(), actualizado_por = excluded.actualizado_por;
  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.metropolitano_albergue_cama(p_inscripcion uuid, p_persona integer, p_cama text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cama text := nullif(btrim(coalesce(p_cama, '')), '');
  v_cuarto text; v_extra text; v_d date; v_h date;
  v_c public.metropolitano_albergue_cuartos;
  v_hay int; v_noche date; v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if v_cama is not null and v_cama not in ('abajo', 'arriba') then
    raise exception 'La cama es «abajo» o «arriba».' using errcode = '22023';
  end if;
  select a.cuarto, a.extra into v_cuarto, v_extra
    from public.metropolitano_albergue a
   where a.inscripcion = p_inscripcion and a.persona = p_persona;
  if not found then
    raise exception 'Esa persona no tiene habitación asignada.' using errcode = '22023';
  end if;
  if v_cama is not null and v_extra is not null then
    raise exception 'Esa persona está de más (%): no tiene cama de camarote.',
      case v_extra when 'colchon' then 'colchón extra' else 'comparte cama' end using errcode = '22023';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = v_cuarto for update;
  if v_cama is not null then
    if not interno.metropolitano_albergue_camarotes(v_c.tipo, v_c.camas) then
      raise exception 'La habitación % no tiene camarotes.', v_c.numero using errcode = '22023';
    end if;
    select e.desde, e.hasta into v_d, v_h
      from interno.metropolitano_albergue_estadias() e
     where e.inscripcion = p_inscripcion and e.persona = p_persona;
    if not found then
      raise exception 'Esa persona ya no tiene hospedaje en el Estadio Nacional.' using errcode = '22023';
    end if;
    v_hay := case when v_cama = 'abajo' then (v_c.capacidad + 1) / 2 else v_c.capacidad / 2 end;
    -- La primera noche de su estadía en que ya no queda cama de ese lado, sin contarla a ella.
    select g::date, count(*) into v_noche, v_n
      from generate_series(v_d, v_h - 1, interval '1 day') g
      join public.metropolitano_albergue a
        on a.cuarto = v_c.numero and a.cama = v_cama and not (a.inscripcion = p_inscripcion and a.persona = p_persona)
      join interno.metropolitano_albergue_estadias() e
        on e.inscripcion = a.inscripcion and e.persona = a.persona and e.desde <= g::date and g::date < e.hasta
     group by g
    having count(*) >= v_hay
     order by g limit 1;
    if v_noche is not null or v_hay = 0 then
      raise exception 'En la % ya no quedan camas de %: la noche del % están las %.', v_c.numero, v_cama,
        to_char(coalesce(v_noche, v_d), 'DD/MM'), v_hay using errcode = '23514';
    end if;
  end if;
  update public.metropolitano_albergue
     set cama = v_cama, actualizado_en = now(), actualizado_por = (select auth.uid())
   where inscripcion = p_inscripcion and persona = p_persona;
  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.metropolitano_albergue_cuarto(p_numero text, p_capacidad integer, p_se_presta boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_c public.metropolitano_albergue_cuartos; v_max int; v_tope int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = p_numero for update;
  if not found then
    raise exception 'No existe la habitación %.', p_numero using errcode = '22023';
  end if;
  v_tope := case when v_c.tipo = 'habitacion' then 20 else 400 end;
  if p_capacidad is null or p_capacidad not between 0 and v_tope then
    raise exception 'La capacidad va de 0 a % personas.', v_tope using errcode = '22023';
  end if;
  -- La noche con más gente asignada ahí en cama (los extras no ocupan cama).
  select coalesce(max(n), 0) into v_max from (
    select count(*) n
      from public.metropolitano_albergue a
      join interno.metropolitano_albergue_estadias() e on e.inscripcion = a.inscripcion and e.persona = a.persona
      cross join lateral generate_series(e.desde, e.hasta - 1, interval '1 day') g
     where a.cuarto = v_c.numero and a.extra is null
     group by g) t;
  if not coalesce(p_se_presta, true) and exists (select 1 from public.metropolitano_albergue a where a.cuarto = v_c.numero) then
    raise exception '% tiene gente asignada: primero hay que sacarla.', coalesce('«' || v_c.nombre || '»', 'La habitación ' || v_c.numero) using errcode = '23514';
  end if;
  if p_capacidad < v_max then
    raise exception '% tiene gente asignada para % alguna noche: no puede quedar con %.', coalesce('«' || v_c.nombre || '»', 'La habitación ' || v_c.numero),
      v_max, p_capacidad using errcode = '23514';
  end if;
  update public.metropolitano_albergue_cuartos
     set capacidad = p_capacidad, se_presta = coalesce(p_se_presta, true)
   where numero = v_c.numero;
  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.metropolitano_albergue_ver()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
               'cuarto', a.cuarto, 'cama', a.cama, 'extra', a.extra, 'confirmada_en', a.confirmada_en,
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
$function$;
