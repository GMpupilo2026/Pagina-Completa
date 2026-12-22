-- La nota para el pareo, escrita desde la ficha del inscrito.
--
-- Pedido del dueño (22/12/2026): «agregar un campo para escribir yo las notas».
-- Solo administración. Vacía, la quita. Guardar la misma nota no le cambia la
-- fecha: nota_pareo_en dice cuándo se anotó el cambio.
-- Ver «Los cambios para el pareo» en docs/decisiones/cuentas-y-formularios.md.

create function public.metropolitano_pareo_nota_poner(p_id uuid, p_nota text)
returns public.metropolitano_inscripciones
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v public.metropolitano_inscripciones;
  n text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo quien administra escribe las notas para el pareo.' using errcode = '42501';
  end if;
  if char_length(n) > 300 then
    raise exception 'La nota para el pareo es de 300 letras como mucho.' using errcode = '22023';
  end if;
  update public.metropolitano_inscripciones
     set nota_pareo = n, nota_pareo_en = case when n is not null then now() end
   where id = p_id and nota_pareo is distinct from n;
  -- Se vuelve a leer: lo que quedó es lo que se devuelve.
  select * into v from public.metropolitano_inscripciones where id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.' using errcode = 'P0002';
  end if;
  return v;
end;
$function$;

revoke execute on function public.metropolitano_pareo_nota_poner(uuid, text) from public, anon;
grant execute on function public.metropolitano_pareo_nota_poner(uuid, text) to authenticated;
