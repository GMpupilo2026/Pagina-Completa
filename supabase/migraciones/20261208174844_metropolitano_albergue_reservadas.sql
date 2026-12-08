-- Metropolitano 2026: habitaciones del albergue reservadas para alguien que
-- no está inscrito (la organización).
--
-- Pedido del dueño (8/12/2026): «agregarme a mí a la habitación 321 y 322.
-- Oscar Angulo Cubero, Organizador del evento». El albergue solo asigna a
-- personas con inscripción y hospedaje (interno.metropolitano_albergue_estadias),
-- y el organizador no está inscrito: en vez de inventarle una inscripción, la
-- habitación queda reservada a su nombre.
--
-- 1. metropolitano_albergue_cuartos.reservada_para: para quién está reservada
--    (texto libre, lo escribe administración). Mientras lo esté, no se le
--    asigna a nadie, no cuenta en las camas para los participantes y la
--    propuesta automática no la toca. metropolitano_albergue_ver ya la
--    devuelve (to_jsonb de la fila).
-- 2. metropolitano_albergue_reservar la pone o la quita: solo
--    administración, y no se reserva una habitación con alguien asignado
--    (primero hay que sacarlo: si no, quedaría en una habitación reservada
--    sin que nadie lo note).
-- 3. metropolitano_albergue_asignar rechaza una habitación reservada.
-- 4. La 321 y la 322 (dos de las king del 3.er piso), reservadas
--    para el organizador.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
--
-- Ver «Habitaciones reservadas para la organización» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la columna
alter table public.metropolitano_albergue_cuartos
  add column reservada_para text check (reservada_para is null or length(btrim(reservada_para)) between 2 and 120);

-- ------------------------------------------------------------- 2. reservar o quitar la reserva
create or replace function public.metropolitano_albergue_reservar(p_numero text, p_para text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_para text := nullif(btrim(coalesce(p_para, '')), '');
  v_c public.metropolitano_albergue_cuartos;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = btrim(coalesce(p_numero, '')) for update;
  if not found then
    raise exception 'No existe la habitación %.', p_numero using errcode = '22023';
  end if;
  if v_para is not null and length(v_para) > 120 then
    raise exception 'El nombre de la reserva es demasiado largo.' using errcode = '22023';
  end if;
  if v_para is not null and exists (select 1 from public.metropolitano_albergue a where a.cuarto = v_c.numero) then
    raise exception 'La habitación % tiene personas asignadas: sácalas antes de reservarla.', v_c.numero using errcode = '23514';
  end if;
  update public.metropolitano_albergue_cuartos set reservada_para = v_para where numero = v_c.numero;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_reservar(text, text) from public, anon;
grant execute on function public.metropolitano_albergue_reservar(text, text) to authenticated;

-- ------------------------------------------------------------- 3. no se asigna una reservada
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
  if v_c.reservada_para is not null then
    raise exception 'La habitación % está reservada para %.', v_c.numero, v_c.reservada_para using errcode = '22023';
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

-- ------------------------------------------------------------- 4. la 321 y la 322, para el organizador
update public.metropolitano_albergue_cuartos
   set reservada_para = 'Oscar Angulo Cubero, organizador del evento'
 where numero in ('321', '322')
   and not exists (select 1 from public.metropolitano_albergue a where a.cuarto in ('321', '322'));
