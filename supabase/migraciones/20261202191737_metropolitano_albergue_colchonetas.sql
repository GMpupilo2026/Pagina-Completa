-- Metropolitano 2026: el albergue también con colchonetas fuera de las habitaciones.
--
-- Pedido del dueño (2/12/2026): «agrega también las colchonetas fuera de las
-- habitaciones». El oficio del INS Estadio (ENCR-GG-377-2026) presta el
-- albergue para 370 personas con 159 colchonetas, y las 56 habitaciones que se
-- prestan dan 276 camas: el resto duerme en colchonetas en otros espacios del
-- Estadio. Cuáles espacios y para cuántas personas no lo dice el oficio, así
-- que no se inventa: administración los crea con su nombre y su capacidad
-- («Salón de prensa, 40») y se asignan igual que una habitación.
--
-- 1. Un espacio con colchonetas es una fila más de metropolitano_albergue_cuartos
--    con tipo = 'colchonetas', número C1, C2… (lo pone la base), su nombre y
--    sin piso. Así sirven sin cambios el cupo noche por noche y el bloqueo de
--    metropolitano_albergue_asignar, la confirmación y «Mi inscripción».
--    Hasta 400 personas por espacio (una habitación, hasta 20).
-- 2. metropolitano_albergue_espacio_crear y metropolitano_albergue_espacio_quitar
--    (solo vacío y solo si es de colchonetas: las habitaciones no se borran).
-- 3. metropolitano_albergue_cuarto acepta la capacidad según el tipo.
-- 4. metropolitano_mi_inscripcion devuelve también el tipo y el nombre, para
--    decir «colchoneta en el Salón de prensa» en vez de un número.
--
-- Ver «El albergue, habitación por habitación» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. el tipo y el nombre
alter table public.metropolitano_albergue_cuartos
  add column tipo text not null default 'habitacion' check (tipo in ('habitacion', 'colchonetas')),
  add column nombre text check (nombre is null or length(btrim(nombre)) between 2 and 60);

alter table public.metropolitano_albergue_cuartos
  drop constraint metropolitano_albergue_cuartos_numero_check,
  drop constraint metropolitano_albergue_cuartos_piso_check,
  drop constraint metropolitano_albergue_cuartos_capacidad_check,
  alter column piso drop not null;

alter table public.metropolitano_albergue_cuartos
  add constraint metropolitano_albergue_cuartos_tipo_numero check (
    (tipo = 'habitacion' and numero ~ '^[34][0-9]{2}$' and piso in (3, 4))
    or (tipo = 'colchonetas' and numero ~ '^C[0-9]{1,3}$' and piso is null and nombre is not null)),
  add constraint metropolitano_albergue_cuartos_capacidad check (
    capacidad >= 0 and capacidad <= case when tipo = 'habitacion' then 20 else 400 end);

-- Dos espacios no se llaman igual.
create unique index metropolitano_albergue_cuartos_nombre
  on public.metropolitano_albergue_cuartos (lower(btrim(nombre))) where tipo = 'colchonetas';

-- ------------------------------------------------------------- 2. crear y quitar un espacio
create or replace function public.metropolitano_albergue_espacio_crear(p_nombre text, p_capacidad int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_n int; v_num text;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_nombre, ''))) not between 2 and 60 then
    raise exception 'El nombre del espacio va de 2 a 60 letras.' using errcode = '22023';
  end if;
  if p_capacidad is null or p_capacidad not between 1 and 400 then
    raise exception 'La capacidad de un espacio con colchonetas va de 1 a 400 personas.' using errcode = '22023';
  end if;
  if exists (select 1 from public.metropolitano_albergue_cuartos
              where tipo = 'colchonetas' and lower(btrim(nombre)) = lower(btrim(p_nombre))) then
    raise exception 'Ya hay un espacio que se llama «%».', btrim(p_nombre) using errcode = '23505';
  end if;
  -- El número siguiente (C1, C2…), bajo un candado: dos pestañas no sacan el mismo.
  perform pg_advisory_xact_lock(hashtext('metropolitano_albergue_espacio'));
  select coalesce(max(substr(numero, 2)::int), 0) + 1 into v_n
    from public.metropolitano_albergue_cuartos where tipo = 'colchonetas';
  if v_n > 60 then
    raise exception 'No caben más espacios con colchonetas.' using errcode = '22023';
  end if;
  v_num := 'C' || v_n;
  insert into public.metropolitano_albergue_cuartos (numero, piso, orden, capacidad, camas, area, se_presta, tipo, nombre)
  values (v_num, null, v_n, p_capacidad, 'colchonetas', null, true, 'colchonetas', btrim(p_nombre));
  return v_num;
end;
$$;
revoke execute on function public.metropolitano_albergue_espacio_crear(text, int) from public, anon;
grant execute on function public.metropolitano_albergue_espacio_crear(text, int) to authenticated;

create or replace function public.metropolitano_albergue_espacio_quitar(p_numero text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.metropolitano_albergue_cuartos;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración asigna el albergue.' using errcode = '42501';
  end if;
  select * into v_c from public.metropolitano_albergue_cuartos where numero = p_numero for update;
  if not found or v_c.tipo <> 'colchonetas' then
    raise exception 'Solo se quitan los espacios con colchonetas.' using errcode = '22023';
  end if;
  if exists (select 1 from public.metropolitano_albergue a where a.cuarto = v_c.numero) then
    raise exception '«%» tiene gente asignada: primero hay que sacarla.', v_c.nombre using errcode = '23514';
  end if;
  delete from public.metropolitano_albergue_cuartos where numero = v_c.numero;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_albergue_espacio_quitar(text) from public, anon;
grant execute on function public.metropolitano_albergue_espacio_quitar(text) to authenticated;

-- ------------------------------------------------------------- 3. la capacidad según el tipo
create or replace function public.metropolitano_albergue_cuarto(p_numero text, p_capacidad int, p_se_presta boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
  -- La noche con más gente asignada ahí.
  select coalesce(max(n), 0) into v_max from (
    select count(*) n
      from public.metropolitano_albergue a
      join interno.metropolitano_albergue_estadias() e on e.inscripcion = a.inscripcion and e.persona = a.persona
      cross join lateral generate_series(e.desde, e.hasta - 1, interval '1 day') g
     where a.cuarto = v_c.numero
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
$$;
revoke execute on function public.metropolitano_albergue_cuarto(text, int, boolean) from public, anon;
grant execute on function public.metropolitano_albergue_cuarto(text, int, boolean) to authenticated;

-- ------------------------------------------------------------- 4. «Mi inscripción»: el tipo y el nombre
do $do$
declare
  v text := pg_get_functiondef('public.metropolitano_mi_inscripcion(text)'::regprocedure);
  v_viejo text := $t$'cuarto', h.cuarto, 'piso', c.piso)$t$;
  v_nuevo text := $t$'cuarto', h.cuarto, 'piso', c.piso, 'tipo', c.tipo, 'nombre', c.nombre)$t$;
begin
  if (length(v) - length(replace(v, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'metropolitano_mi_inscripcion cambió: no se encontró una sola vez el pedazo a reemplazar.';
  end if;
  execute replace(v, v_viejo, v_nuevo);
end;
$do$;
