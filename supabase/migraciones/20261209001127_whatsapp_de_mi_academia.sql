-- El WhatsApp al que escribe un alumno: el de SU academia, no el general.
--
-- Pedido del dueño (8/12/2026): el aviso «Tu acceso a la Academia vence…» de un
-- alumno de CCDR San José mandaba a escribir al WhatsApp general de consultas
-- (ajustes_academia.whatsapp_consultas, que tenía el número de ADAPZ), aunque
-- la ficha de CCDR San José ya tenía el suyo (academias.whatsapp). «Ese número
-- es para todos los de San José».
--
-- mi_whatsapp_de_contacto() contesta con el WhatsApp de la academia de quien
-- pregunta y, si no tiene una sola academia o la suya no tiene número, con el
-- general. «¿Cuál es mi academia?» no se vuelve a escribir: sale de
-- mi_marca_academia(), la misma regla del encabezado (una sola academia, o la
-- academia activa de quien supervisa varias). Si no hay ningún número devuelve
-- NULL, y la página se salta el enlace: no se inventa uno.
--
-- SECURITY DEFINER porque un alumno no lee la tabla academias. Solo devuelve
-- un número que ya se le muestra a esa misma persona: no contesta sobre nadie
-- más (no recibe parámetros).

create or replace function public.mi_whatsapp_de_contacto()
returns text
language sql stable security definer
set search_path to 'public' set row_security to off as $$
  select coalesce(
    (select nullif(trim(a.whatsapp), '')
       from public.mi_marca_academia() m
       join public.academias a on a.id = m.academia_id
      limit 1),
    (select nullif(trim(j.valor), '')
       from public.ajustes_academia j
      where j.clave = 'whatsapp_consultas')
  );
$$;

comment on function public.mi_whatsapp_de_contacto() is
  'WhatsApp al que escribe quien pregunta: el de su academia (según mi_marca_academia) o, si no hay, ajustes_academia.whatsapp_consultas. NULL si no hay ninguno.';

revoke execute on function public.mi_whatsapp_de_contacto() from public, anon;
grant execute on function public.mi_whatsapp_de_contacto() to authenticated;
