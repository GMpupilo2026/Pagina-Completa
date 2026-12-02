-- Metropolitano 2026: el albergue, habitación por habitación.
--
-- Pedido del dueño (2/12/2026), desde los inscritos del Metropolitano: «una
-- página adicional donde se vaya asignando un espacio para las personas, y
-- que yo pueda modificar manualmente; no se le dice a nadie a dónde va sino
-- hasta que yo le dé confirmar, pero sí me interesa ir viendo gráficamente
-- cómo se puede ir llenando el albergue».
--
-- 1. LAS HABITACIONES (metropolitano_albergue_cuartos): las 58 del hotel
--    deportivo (3.er y 4.º piso de la gradería este), con las camas del Excel
--    «Habitaciones Albergue Estadio Nacional» que dio el Estadio y el área de
--    los planos de 2010. `orden` es su lugar en el arco, de norte a sur (la
--    numeración se dedujo del Excel y de los planos: falta confirmar en el
--    sitio desde qué extremo empieza). La 312 y la 313 no se prestan.
--    Administración puede cambiar la capacidad (dos matrimoniales pueden ser
--    2 o 4 personas) y si se presta (metropolitano_albergue_cuarto).
-- 2. QUIÉN DUERME AHÍ (interno.metropolitano_albergue_estadias): cada
--    persona con hospedaje y cada uno de sus acompañantes (persona 0 es quien
--    se inscribió; 1, 2… sus acompañantes, en el orden de
--    acompanantes_detalle), y los titulados invitados que se hospedan en el
--    Estadio (con sus fechas de viaje). A diferencia del cupo
--    (interno.metropolitano_noches), aquí entran también los pagos por
--    revisar: el dueño quiere ir viendo cómo se llena desde ya. Las anuladas
--    y los pagos rechazados no.
-- 3. LA ASIGNACIÓN (metropolitano_albergue): una fila por persona, con su
--    habitación para toda su estadía. NADIE la lee fuera de administración:
--    la tabla no tiene políticas, y la página la lee con
--    metropolitano_albergue_ver() (solo soy_admin()). «Confirmar» la deja
--    lista para avisar; solo lo confirmado le aparece a la persona en «Mi
--    inscripción» (metropolitano_mi_inscripcion). Moverla de habitación le
--    quita la confirmación: hay que volver a confirmar.
-- 4. EL CUPO DE CADA HABITACIÓN, noche por noche: dos personas que no
--    coinciden ninguna noche pueden usar la misma cama. La base no deja
--    asignar si alguna noche de la estadía la habitación ya está llena
--    (bloquea la fila de la habitación: dos pestañas no la llenan de más).
--    Si alguien cambia sus fechas después, la página pinta el sobrecupo.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
-- Cada fila dice quién la cambió y quién la confirmó.
--
-- Ver «El albergue, habitación por habitación» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. las habitaciones
create table public.metropolitano_albergue_cuartos (
  numero     text primary key check (numero ~ '^[34][0-9]{2}$'),
  piso       smallint not null check (piso in (3, 4)),
  orden      smallint not null check (orden between 1 and 60),
  capacidad  smallint not null check (capacidad between 0 and 20),
  camas      text not null check (length(camas) between 2 and 60),
  area       text check (area is null or length(area) <= 20),
  se_presta  boolean not null default true,
  unique (piso, orden)
);
alter table public.metropolitano_albergue_cuartos enable row level security;
revoke all on public.metropolitano_albergue_cuartos from anon, authenticated;

insert into public.metropolitano_albergue_cuartos (numero, piso, orden, capacidad, camas, area, se_presta)
select n::text, 3, n - 300,
       case when n <= 308 then 4 else 2 end,
       case when n <= 308 then '4 individuales'
            when n in (309, 310, 321, 322) then '1 king'
            else '2 matrimoniales' end,
       case when n <= 308 then '20-22' when n in (309, 310, 321, 322) then '50' else '25' end,
       n not in (312, 313)
  from generate_series(301, 330) n
union all
select n::text, 4, n - 400,
       case when n in (401, 408, 409, 420, 421, 428) then 12 else 6 end,
       case when n in (401, 408, 409, 420, 421, 428) then '12 individuales' else '6 individuales' end,
       case when n in (401, 408, 409, 420, 421, 428) then '44-52' else '24' end,
       true
  from generate_series(401, 428) n;

-- ------------------------------------------------------------- 3. la asignación
create table public.metropolitano_albergue (
  inscripcion     uuid not null references public.metropolitano_inscripciones(id) on delete cascade,
  persona         smallint not null default 0 check (persona between 0 and 20),
  cuarto          text not null references public.metropolitano_albergue_cuartos(numero),
  confirmada_en   timestamptz,
  confirmada_por  uuid references public.profiles(id) on delete set null,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid references public.profiles(id) on delete set null,
  primary key (inscripcion, persona)
);
create index metropolitano_albergue_cuarto on public.metropolitano_albergue (cuarto);
alter table public.metropolitano_albergue enable row level security;
revoke all on public.metropolitano_albergue from anon, authenticated;

-- ------------------------------------------------------------- 2. quién duerme ahí
-- Las fechas, recortadas al préstamo: de la noche del 25/12 a la salida del 3/01.
create or replace function interno.metropolitano_albergue_estadias()
returns table (inscripcion uuid, persona int, desde date, hasta date)
language sql
stable
security definer
set search_path = public
as $$
  with todas as (
    select m.id, p.n, m.hospedaje_desde d, m.hospedaje_hasta h
      from public.metropolitano_inscripciones m
      cross join lateral generate_series(0, greatest(coalesce(m.acompanantes, 0), 0)) p(n)
     where m.estado = 'activa' and m.pago_estado is distinct from 'rechazado' and m.hospedaje
       and m.hospedaje_desde is not null and m.hospedaje_hasta is not null
    union all
    select m.id, 0, (m.viaje->>'llegada')::date, (m.viaje->>'salida')::date
      from public.metropolitano_inscripciones m
     where m.estado = 'activa' and m.pago_estado is distinct from 'rechazado' and not coalesce(m.hospedaje, false)
       and m.rol = 'jugador' and m.titulo in ('GM', 'IM', 'WGM')
       and m.hospedaje_version is not null  -- el invitado que se queda en otro lado no duerme aquí
       and coalesce(m.viaje->>'llegada', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       and coalesce(m.viaje->>'salida', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
  select t.id, t.n, greatest(t.d, date '2026-12-25'), least(t.h, date '2027-01-03')
    from todas t
   where greatest(t.d, date '2026-12-25') < least(t.h, date '2027-01-03');
$$;
revoke execute on function interno.metropolitano_albergue_estadias() from public, anon, authenticated;

-- ------------------------------------------------------------- la página: todo de una vez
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
               'cuarto', a.cuarto, 'confirmada_en', a.confirmada_en)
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

-- ------------------------------------------------------------- asignar, mover o quitar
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
         actualizado_en = now(), actualizado_por = excluded.actualizado_por;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_asignar(uuid, int, text) from public, anon;
grant execute on function public.metropolitano_albergue_asignar(uuid, int, text) to authenticated;

-- ------------------------------------------------------------- confirmar (o deshacer)
-- p_personas: [{"inscripcion": "…", "persona": 0}, …]. Devuelve cuántas cambiaron.
create or replace function public.metropolitano_albergue_confirmar(p_personas jsonb, p_si boolean)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_personas) is distinct from 'array' then
    raise exception 'Falta la lista de personas.' using errcode = '22023';
  end if;
  update public.metropolitano_albergue a
     set confirmada_en = case when p_si then now() end,
         confirmada_por = case when p_si then (select auth.uid()) end
    from jsonb_to_recordset(p_personas) as x(inscripcion uuid, persona int)
   where a.inscripcion = x.inscripcion and a.persona = x.persona
     and coalesce(p_si, false) = (a.confirmada_en is null);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.metropolitano_albergue_confirmar(jsonb, boolean) from public, anon;
grant execute on function public.metropolitano_albergue_confirmar(jsonb, boolean) to authenticated;

-- ------------------------------------------------------------- la capacidad de una habitación
create or replace function public.metropolitano_albergue_cuarto(p_numero text, p_capacidad int, p_se_presta boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.metropolitano_albergue_cuartos; v_max int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if p_capacidad is null or p_capacidad not between 0 and 20 then
    raise exception 'La capacidad va de 0 a 20 personas.' using errcode = '22023';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = p_numero for update;
  if not found then
    raise exception 'No existe la habitación %.', p_numero using errcode = '22023';
  end if;
  -- La noche con más gente asignada ahí.
  select coalesce(max(n), 0) into v_max from (
    select count(*) n
      from public.metropolitano_albergue a
      join interno.metropolitano_albergue_estadias() e on e.inscripcion = a.inscripcion and e.persona = a.persona
      cross join lateral generate_series(e.desde, e.hasta - 1, interval '1 day') g
     where a.cuarto = v_c.numero
     group by g) t;
  if not coalesce(p_se_presta, true) and exists (select 1 from public.metropolitano_albergue a where a.cuarto = v_c.numero) then
    raise exception 'La habitación % tiene gente asignada: primero hay que sacarla.', v_c.numero using errcode = '23514';
  end if;
  if p_capacidad < v_max then
    raise exception 'La habitación % tiene % personas asignadas alguna noche: no puede quedar con %.', v_c.numero, v_max, p_capacidad using errcode = '23514';
  end if;
  update public.metropolitano_albergue_cuartos
     set capacidad = p_capacidad, se_presta = coalesce(p_se_presta, true)
   where numero = v_c.numero;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_cuarto(text, int, boolean) from public, anon;
grant execute on function public.metropolitano_albergue_cuarto(text, int, boolean) to authenticated;

-- ------------------------------------------------------------- «Mi inscripción»: solo lo confirmado
-- Como en las migraciones del oficio del INS Estadio: se toma la definición
-- de la base y se reemplaza solo el pedazo, que tiene que aparecer una vez.
do $do$
declare
  v text := pg_get_functiondef('public.metropolitano_mi_inscripcion(text)'::regprocedure);
  v_viejo text := $t$'pago_estado', r.pago_estado) order by r.numero)$t$;
  v_nuevo text := $t$'pago_estado', r.pago_estado,
        'albergue', (select jsonb_agg(jsonb_build_object('persona', h.persona, 'cuarto', h.cuarto, 'piso', c.piso) order by h.persona)
                       from public.metropolitano_albergue h join public.metropolitano_albergue_cuartos c on c.numero = h.cuarto
                      where h.inscripcion = r.id and h.confirmada_en is not null)) order by r.numero)$t$;
begin
  if (length(v) - length(replace(v, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'metropolitano_mi_inscripcion cambió: no se encontró una sola vez el pedazo a reemplazar.';
  end if;
  execute replace(v, v_viejo, v_nuevo);
end;
$do$;
