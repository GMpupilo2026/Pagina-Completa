-- Borrar los datos de un evento que ya terminó (ver «Borrar los datos de un evento archivado» en
-- docs/decisiones/juegos-y-torneos.md). Lo pidió el dueño el 22/11/2026, al empezar la Eliminatoria de PZ con
-- cosas del Tacho Chess a la vista: hasta hoy un evento solo se podía archivar.
--
-- Borra los torneos ARCHIVADOS del evento (los de ensayo y los abiertos no se tocan) con todo lo suyo: los
-- enlaces de los árbitros, lo anotado, la presencia, los tiempos, los avisos y lo medido por Fair Play. Si el
-- evento queda sin torneos, se borra también. No se puede deshacer.
--
-- - Solo el dueño del evento o quien administra: el equipo puede archivar, no borrar.
-- - Primero se archiva: un evento en curso no se borra de un toque.
-- - Con fotos de planillas no se borra: las imágenes están en Storage y una función SQL no las puede quitar;
--   quedarían huérfanas, con nombres de menores. Eso se resuelve aparte.
-- - Las tablas se sacan del catálogo (las que apuntan a centroamericano_torneos sin «on delete cascade»): una
--   tabla nueva con su tnr entra sola, y si algo quedara apuntando, el borrado falla entero en vez de dejar
--   la mitad.
create or replace function public.centroamericano_evento_borrar(p_evento text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_tnr text[];
  r record;
begin
  if not coalesce((select public.tengo_herramienta('mesa-arbitro')), false) then
    raise exception 'Hace falta la licencia de la Mesa del árbitro' using errcode = '42501';
  end if;
  if not coalesce(
       coalesce(public.soy_admin(), false)
       or exists (select 1 from public.centroamericano_eventos e where e.evento = p_evento and e.dueno_id = v_uid),
       false) then
    raise exception 'Solo quien creó el evento puede borrar sus datos' using errcode = '42501';
  end if;

  select array_agg(t.tnr) into v_tnr
    from public.centroamericano_torneos t
   where t.evento = p_evento and t.archivado and not t.prueba;
  if v_tnr is null then
    raise exception 'Ese evento no tiene torneos archivados: primero se archiva' using errcode = '22023';
  end if;
  if exists (select 1 from public.centroamericano_planillas p where p.tnr = any (v_tnr)) then
    raise exception 'Ese evento tiene fotos de planillas guardadas: todavía no se puede borrar desde aquí' using errcode = '22023';
  end if;

  for r in
    select c.conrelid::regclass as tabla, a.attname as columna
      from pg_catalog.pg_constraint c
      join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.centroamericano_torneos'::regclass
       and c.confdeltype <> 'c'
       and c.conrelid <> 'public.centroamericano_asignaciones'::regclass
  loop
    execute format('delete from %s where %I = any ($1)', r.tabla, r.columna) using v_tnr;
  end loop;
  -- Los enlaces al final: se llevan su avance, sus avisos, sus listas y su cola (on delete cascade).
  delete from public.centroamericano_asignaciones a where a.tnr = any (v_tnr);
  delete from public.centroamericano_torneos t where t.tnr = any (v_tnr);
  delete from public.centroamericano_eventos e
   where e.evento = p_evento
     and not exists (select 1 from public.centroamericano_torneos t where t.evento = e.evento);
  return cardinality(v_tnr);
end;
$function$;

revoke execute on function public.centroamericano_evento_borrar(text) from public, anon;
grant execute on function public.centroamericano_evento_borrar(text) to authenticated;

comment on function public.centroamericano_evento_borrar(text) is
  'Mesa del árbitro: borra los torneos archivados de un evento con todo lo anotado, sus enlaces y lo medido; si el evento queda vacío, también. Solo su dueño o administración. No se deshace.';
