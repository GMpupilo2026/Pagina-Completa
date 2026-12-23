-- Administración inscribe en el Metropolitano 2026 después del cierre, y sin el
-- 30 % de recargo (pedido del dueño, 23/12/2026). El recargo ya va solo por
-- fecha (del 17 al 21), así que aquí solo se abren los plazos para quien
-- administra: los clásicos (cerraron el 20), el blitz y el formulario entero
-- (el 26), subir los archivos y usar un código de descuento. Para los demás no
-- cambia nada. Los requisitos de Elo y de edad siguen iguales para todos.
-- El clásico que inscribe administración entra aceptado y con su nota: quien
-- aprueba lo de fuera de plazo es quien lo está inscribiendo.
-- Solo se reemplaza la línea del plazo de cada función, y se detiene si no la
-- encuentra exactamente una vez: el resto queda como estaba.
do $mig$
declare
  c record;
  v_oid oid;
  v_def text;
begin
  for c in select * from (values
    ('interno', 'metropolitano_persona',
     $a$    if v_clasico is not null and hoy > date '2026-12-20' and now() >= timestamptz '2026-12-21 16:00:00-06' then$a$,
     $b$    if v_clasico is not null and hoy > date '2026-12-20' and now() >= timestamptz '2026-12-21 16:00:00-06'
       and not coalesce((select public.soy_admin()), false) then$b$),
    ('public', 'metropolitano_inscribir',
     $a$  if hoy > date '2026-12-26' then$a$,
     $b$  if hoy > date '2026-12-26' and not coalesce((select public.soy_admin()), false) then$b$)
  ) as x(esquema, nombre, antes, despues) loop
    select p.oid into strict v_oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = c.esquema and p.proname = c.nombre;
    v_def := pg_get_functiondef(v_oid);
    if (length(v_def) - length(replace(v_def, c.antes, ''))) <> length(c.antes) then
      raise exception 'En % la línea del plazo no está exactamente una vez', c.nombre;
    end if;
    execute replace(v_def, c.antes, c.despues);
  end loop;
end;
$mig$;

create or replace function public.metropolitano_recibe()
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select (now() at time zone 'America/Costa_Rica')::date <= date '2026-12-26'
      or coalesce((select public.soy_admin()), false);
$$;

create or replace function interno.metropolitano_fuera_de_plazo()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.clasico is not null and (now() at time zone 'America/Costa_Rica')::date > date '2026-12-20' then
    if coalesce((select public.soy_admin()), false) then
      new.aceptada := true;
      new.nota_organizacion := left('Fuera de plazo: la inscribió administración el '
        || to_char(now() at time zone 'America/Costa_Rica', 'DD/MM "a las" HH24:MI') || ', sin recargo.'
        || coalesce(' ' || nullif(btrim(new.nota_organizacion), ''), ''), 500);
    else
      new.aceptada := false;
      new.nota_organizacion := left('Fuera de plazo: se inscribió el '
        || to_char(now() at time zone 'America/Costa_Rica', 'DD/MM "a las" HH24:MI')
        || ', con los clásicos ya cerrados (se reabrieron el 21/12 hasta las 4:00 p. m.). Pendiente de aprobación.'
        || coalesce(' ' || nullif(btrim(new.nota_organizacion), ''), ''), 500);
    end if;
  end if;
  return new;
end;
$$;
