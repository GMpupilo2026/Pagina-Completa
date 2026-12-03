-- Cerrar un formulario de inscripción y que quien llega lo sepa.
--
-- Pedido del dueño (3/12/2026): «poder cerrar el formulario para que ya las
-- personas no se puedan inscribir y que se den cuenta, como que ya se venció
-- el plazo».
--
-- Cerrar ya se podía (formularios.abierto y formularios.cierra_el, que
-- responder_formulario() respeta), pero formulario_publico() no devuelve los
-- cerrados, así que quien abría el enlace veía «Este formulario no existe»:
-- no se enteraba de que el plazo había vencido.
--
-- 1. formularios.mensaje_cierre: una nota opcional de quien organiza para el
--    que llega tarde («Escríbenos al WhatsApp si quedó un cupo…»). Texto
--    plano, con techo de 600 caracteres.
-- 2. public.formulario_cerrado(slug): SECURITY DEFINER, para anon. Devuelve
--    una fila SOLO si el formulario existe y está cerrado, y solo lo que hace
--    falta para avisar: título, equipo, fecha de cierre, por qué cerró
--    ('fecha' o 'cerrado'), la nota y la marca de la academia. Ni las
--    preguntas, ni quién lo creó, ni cuántas respuestas tiene: el enlace de
--    un formulario cerrado no enseña más que el de uno abierto.
--
-- Ver «Cerrar un formulario» en docs/decisiones/cuentas-y-formularios.md.

alter table public.formularios
  add column if not exists mensaje_cierre text;

alter table public.formularios
  add constraint formularios_mensaje_cierre_largo
  check (mensaje_cierre is null or char_length(mensaje_cierre) <= 600);

create or replace function public.formulario_cerrado(p_slug text)
returns table(titulo text, grupo text, cierra_el timestamptz, motivo text, mensaje_cierre text,
              academia_nombre text, academia_color text, academia_logo text)
language sql stable security definer set search_path to 'public' as $$
  select f.titulo, f.grupo, f.cierra_el,
         case when f.cierra_el is not null and f.cierra_el <= now() then 'fecha' else 'cerrado' end,
         f.mensaje_cierre,
         a.nombre, a.color, a.logo_path
  from public.formularios f
  left join public.academias a on a.id = f.academia_id
  where f.slug = p_slug
    and not (f.abierto and (f.cierra_el is null or f.cierra_el > now()));
$$;

revoke execute on function public.formulario_cerrado(text) from public;
grant execute on function public.formulario_cerrado(text) to anon, authenticated, service_role;
