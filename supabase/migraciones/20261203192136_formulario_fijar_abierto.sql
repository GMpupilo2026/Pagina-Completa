-- Cerrar y reabrir un formulario también desde la cuenta con la que se
-- compartió.
--
-- Pedido del dueño (3/12/2026), con una captura de la cuenta «Campeones»: el
-- formulario «Confirmación · II Torneo Campeones Colegiales» lo armó
-- administración y se lo compartió a esa cuenta, que es la que lleva el
-- torneo; en su lista no salía «Cerrar inscripciones», porque la política
-- formularios_update solo deja escribir a quien lo creó (y a administración).
--
-- Compartir sigue sin dar «editar»: las preguntas, el título y borrar son de
-- quien lo creó. Pero abrir o cerrar las inscripciones es justo lo que hace
-- quien lleva la actividad, así que se le da SOLO eso, por una función que
-- valida y toca dos columnas, no abriendo la política de UPDATE (que dejaría
-- cambiar cualquier columna).
--
-- public.formulario_fijar_abierto(formulario, abierto):
--   · puede quien administra, quien lo creó (con la función 'formularios' de
--     su coordinación, como pide la política) o un coordinador con quien se
--     compartió (también con 'formularios', como para verlo);
--   · reabrir uno que cerró su FECHA le quita la fecha (si no, seguiría
--     cerrado para todos);
--   · vuelve a leer la fila y devuelve cómo quedó.
--
-- Ver «Cerrar un formulario» en docs/decisiones/cuentas-y-formularios.md.

create or replace function public.formulario_fijar_abierto(p_formulario uuid, p_abierto boolean)
returns table(abierto boolean, cierra_el timestamptz)
language plpgsql security definer set search_path to 'public' as $$
declare
  f public.formularios;
begin
  select * into f from public.formularios where id = p_formulario;
  if not found then
    raise exception 'Ese formulario no existe' using errcode = 'P0002';
  end if;
  if not coalesce(
       public.soy_admin()
       or (public.coordinador_puede('formularios')
           and (f.creado_por = (select auth.uid()) or public.formulario_compartido_conmigo(p_formulario))),
       false) then
    raise exception 'No puedes abrir ni cerrar este formulario' using errcode = '42501';
  end if;
  if p_abierto is null then
    raise exception 'Falta decir si queda abierto o cerrado' using errcode = '22004';
  end if;

  update public.formularios
     set abierto = p_abierto,
         cierra_el = case when p_abierto and formularios.cierra_el is not null and formularios.cierra_el <= now()
                          then null else formularios.cierra_el end,
         updated_at = now()
   where id = p_formulario;

  return query select x.abierto, x.cierra_el from public.formularios x where x.id = p_formulario;
end;
$$;

revoke execute on function public.formulario_fijar_abierto(uuid, boolean) from public, anon;
grant execute on function public.formulario_fijar_abierto(uuid, boolean) to authenticated, service_role;
