-- Metropolitano 2026: en el albergue, quién duerme abajo y quién arriba.
--
-- Pedido del dueño (8/12/2026), al ver las fotos de las habitaciones: todas
-- las camas «individuales» (las de 4, 6 y 12) son camarotes, así que la mitad
-- de las camas están arriba. «Sí, arma lo de las camas de arriba y abajo»:
-- anotar en cada habitación quién va abajo (las personas mayores y los niños
-- pequeños) y quién arriba.
--
-- 1. metropolitano_albergue.cama: 'abajo', 'arriba' o nada (sin decidir).
-- 2. Las camas de abajo de una habitación con camarotes son la mitad de su
--    capacidad redondeada hacia arriba, y las de arriba la mitad hacia abajo
--    (una capacidad impar deja una cama sin la de encima). Tienen camarotes
--    las habitaciones cuyas camas dicen «individuales»
--    (interno.metropolitano_albergue_camarotes); las de matrimoniales, la
--    king y los espacios con colchonetas, no.
-- 3. metropolitano_albergue_cama la anota: solo administración, la persona
--    tiene que estar asignada a una habitación con camarotes, y se cuenta
--    noche por noche como el cupo (dos personas que no coinciden ninguna noche
--    usan la misma cama). Bloquea la fila de la habitación, igual que
--    metropolitano_albergue_asignar, para que dos pestañas no pongan a dos
--    personas en la última cama de abajo.
-- 4. metropolitano_albergue_asignar: mover a alguien de habitación le borra
--    la cama (era de la otra). Sacarla borra la fila entera.
-- 5. metropolitano_albergue_ver devuelve la cama de cada persona.
--
-- No se le dice a nadie: «Mi inscripción» sigue diciendo solo la habitación.
--
-- Ver «Las camas de abajo y de arriba» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la columna
alter table public.metropolitano_albergue
  add column cama text check (cama in ('abajo', 'arriba'));

-- ------------------------------------------------------------- 2. qué habitaciones tienen camarotes
create or replace function interno.metropolitano_albergue_camarotes(p_tipo text, p_camas text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_tipo, 'habitacion') = 'habitacion' and coalesce(p_camas, '') ~* 'individuales';
$$;
revoke execute on function interno.metropolitano_albergue_camarotes(text, text) from public, anon, authenticated;

-- ------------------------------------------------------------- 3. anotar la cama
create or replace function public.metropolitano_albergue_cama(p_inscripcion uuid, p_persona int, p_cama text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cama text := nullif(btrim(coalesce(p_cama, '')), '');
  v_cuarto text; v_d date; v_h date;
  v_c public.metropolitano_albergue_cuartos;
  v_hay int; v_noche date; v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if v_cama is not null and v_cama not in ('abajo', 'arriba') then
    raise exception 'La cama es «abajo» o «arriba».' using errcode = '22023';
  end if;
  select a.cuarto into v_cuarto
    from public.metropolitano_albergue a
   where a.inscripcion = p_inscripcion and a.persona = p_persona;
  if not found then
    raise exception 'Esa persona no tiene habitación asignada.' using errcode = '22023';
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
$$;
revoke execute on function public.metropolitano_albergue_cama(uuid, int, text) from public, anon;
grant execute on function public.metropolitano_albergue_cama(uuid, int, text) to authenticated;

-- ------------------------------------------------------------- 4. mover borra la cama
create or replace function public.metropolitano_albergue_asignar(p_inscripcion uuid, p_persona int, p_cuarto text)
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
  -- La primera noche de su estadía en que la habitación ya está llena, sin contarla a ella.
  select g::date, count(*) into v_noche, v_n
    from generate_series(v_d, v_h - 1, interval '1 day') g
    join public.metropolitano_albergue a
      on a.cuarto = v_c.numero and not (a.inscripcion = p_inscripcion and a.persona = p_persona)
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
         -- Moverla le quita la confirmación: lo confirmado es lo que se le dice.
         confirmada_en = case when a.cuarto = excluded.cuarto then a.confirmada_en end,
         confirmada_por = case when a.cuarto = excluded.cuarto then a.confirmada_por end,
         -- La cama (abajo o arriba) era de la otra habitación.
         cama = case when a.cuarto = excluded.cuarto then a.cama end,
         actualizado_en = now(), actualizado_por = excluded.actualizado_por;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_asignar(uuid, int, text) from public, anon;
grant execute on function public.metropolitano_albergue_asignar(uuid, int, text) to authenticated;

-- ------------------------------------------------------------- 5. la página ve la cama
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
               'nacimiento', case when e.persona = 0 then m.nacimiento::text else m.acompanantes_detalle->(e.persona - 1)->>'nacimiento' end,
               'rol', case when e.persona = 0 then m.rol else 'acompanante' end,
               'delegacion', m.delegacion, 'grupo', m.grupo, 'preferencia', m.habitacion,
               'desde', e.desde, 'hasta', e.hasta, 'pago_estado', m.pago_estado,
               'cuarto', a.cuarto, 'cama', a.cama, 'confirmada_en', a.confirmada_en)
             order by m.numero, e.persona)
        from interno.metropolitano_albergue_estadias() e
        join public.metropolitano_inscripciones m on m.id = e.inscripcion
        left join public.metropolitano_albergue a on a.inscripcion = e.inscripcion and a.persona = e.persona), '[]'::jsonb),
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
