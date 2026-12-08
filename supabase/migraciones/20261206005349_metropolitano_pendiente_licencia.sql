-- Metropolitano 2026: «licencia FCA» como pendiente al aceptar una inscripción.
--
-- Pedido del dueño (5/12/2026): «agregar pendiente la licencia de la FCA».
-- Hasta ahora lo pendiente podía ser foto, documento, datos u otro; se suma
-- 'licencia' (la licencia de la Federación Costarricense de Ajedrez, que se
-- cobra con la inscripción o se tramita aparte). La lista de inscritos, «Quién
-- viene» y el correo de lo pendiente ya la nombran.
--
-- metropolitano_aceptar() queda igual salvo la lista de valores válidos.
-- Ver «Aceptar con pendientes» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  drop constraint metropolitano_pendientes_validos,
  add constraint metropolitano_pendientes_validos check (pendientes <@ array['foto', 'documento', 'datos', 'licencia', 'otro']);

create or replace function public.metropolitano_aceptar(p_id uuid, p_aceptada boolean, p_pendientes text[])
 returns public.metropolitano_inscripciones
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v public.metropolitano_inscripciones;
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo quien administra acepta las inscripciones del Metropolitano.' using errcode = '42501';
  end if;
  if p_aceptada is null or not (coalesce(p_pendientes, '{}') <@ array['foto', 'documento', 'datos', 'licencia', 'otro']) then
    raise exception 'Pendiente inválido.';
  end if;
  update public.metropolitano_inscripciones
     set aceptada = p_aceptada,
         pendientes = array(select distinct e from unnest(coalesce(p_pendientes, '{}')) e order by e),
         revisado_por = auth.uid(), revisado_en = now()
   where id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  -- Se vuelve a leer: lo que quedó es lo que se devuelve.
  select * into v from public.metropolitano_inscripciones where id = p_id;
  return v;
end;
$function$;

revoke execute on function public.metropolitano_aceptar(uuid, boolean, text[]) from public, anon;
grant execute on function public.metropolitano_aceptar(uuid, boolean, text[]) to authenticated;
