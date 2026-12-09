-- El WhatsApp de los correos a la casa: el de la academia del alumno.
--
-- Pedido del dueño (8/12/2026), después de whatsapp_de_mi_academia: «que los
-- correos también usen el de la academia». Los correos (informes a la casa,
-- informe de un examen, avisos de cobro) llevaban siempre
-- ajustes_academia.whatsapp_consultas; ahora llevan el de la academia del
-- alumno del que hablan.
--
-- La regla de «¿de qué academia es?» es la de marca_de_alumno(), que ya decide
-- el logo y el remitente del mismo correo: solo si es de UNA academia. Con dos
-- o con ninguna, o si su academia no tiene número, va el general. NULL si no
-- hay ninguno: el correo se salta el párrafo, no se inventa un número.
--
-- Solo la service role, como marca_de_alumno: la llaman las Edge Functions
-- que mandan el correo (también la tanda de pg_cron, que no trae sesión).

create or replace function public.whatsapp_de_alumno(p_alumno uuid)
returns text
language sql stable security definer
set search_path to 'public' set row_security to off as $$
  select coalesce(
    (select nullif(trim(a.whatsapp), '')
       from public.academia_miembros m
       join public.academias a on a.id = m.academia_id
      where m.persona_id = p_alumno
        and (select count(*) from public.academia_miembros x where x.persona_id = p_alumno) = 1
      limit 1),
    (select nullif(trim(j.valor), '')
       from public.ajustes_academia j
      where j.clave = 'whatsapp_consultas')
  );
$$;

comment on function public.whatsapp_de_alumno(uuid) is
  'WhatsApp de los correos sobre ese alumno: el de su academia (si es de una sola, como marca_de_alumno) o ajustes_academia.whatsapp_consultas. Solo service_role.';

revoke execute on function public.whatsapp_de_alumno(uuid) from public, anon, authenticated;
grant execute on function public.whatsapp_de_alumno(uuid) to service_role;
