-- Metropolitano 2026: el equipo organizador puede tener voluntarios.
--
-- Pedido del dueño (30/11/2026): la persona que atiende la guarda de
-- dispositivos (metropolitano-guarda.html) es un voluntario, no un profesor
-- («Es un voluntario, amplía el buscador»). La guarda la usan administración y
-- el equipo organizador (interno.metropolitano_en_equipo()), pero el buscador
-- para agregar a alguien al equipo (metropolitano_equipo_buscar) solo
-- encontraba cuentas de profesor, coordinador o administración: un voluntario
-- con cuenta de alumno no aparecía y no había cómo darle la mesa.
--
-- Ahora encuentra CUALQUIER cuenta (alumno, árbitro, profesor…), por su nombre
-- o por su correo, y devuelve también el rol y el correo, para que quien
-- administra distinga a dos personas con el mismo nombre. Sigue siendo solo de
-- administración (el correo de las cuentas solo lo ve ella), y agregar a
-- alguien sigue pasando por metropolitano_equipo_fijar (que no cambia).
--
-- Lo que eso abre: quien está en el equipo ve la checklist de la organización
-- y la guarda; nada más de la Academia. Las páginas de la organización y de la
-- guarda deciden su acceso en la base (en_equipo), no por el paquete de la
-- Academia: js/acceso-vigente.js no las tapa (FUERA_DE_LA_ACADEMIA), como la
-- tesorería del Metropolitano.
--
-- La función cambia lo que devuelve (la columna correo), así que se borra y se
-- vuelve a crear, con los mismos permisos.
--
-- Ver «La guarda de dispositivos» en docs/decisiones/cuentas-y-formularios.md.

drop function public.metropolitano_equipo_buscar(text);
create function public.metropolitano_equipo_buscar(p_texto text)
 returns table (persona_id uuid, nombre text, rol text, correo text)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  q text := translate(lower(trim(coalesce(p_texto, ''))), 'áéíóúüñ', 'aeiouun');
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma el equipo del Metropolitano.' using errcode = '42501';
  end if;
  if char_length(q) < 2 then
    return;
  end if;
  return query
    select p.id, coalesce(nullif(trim(p.full_name), ''), 'Sin nombre'),
           case when coalesce(p.is_admin, false) then 'admin' else p.role end,
           p.email
      from public.profiles p
     where translate(lower(coalesce(p.full_name, '')), 'áéíóúüñ', 'aeiouun') like '%' || q || '%'
        or lower(coalesce(p.email, '')) like '%' || q || '%'
     order by 2, 4
     limit 15;
end;
$function$;
revoke execute on function public.metropolitano_equipo_buscar(text) from public, anon;
grant execute on function public.metropolitano_equipo_buscar(text) to authenticated;
