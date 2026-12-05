-- examen_para_alumno() ya no le entrega al alumno la explicación de cada
-- pregunta.
--
-- Mandaba `visible` entero, y `visible.explica` es la corrección: la usa
-- solo el informe del profesor (examen_informe() la da con `v_docente`), y en
-- las preguntas de táctica —las de los exámenes de rango, 4170 al 04/12/2026—
-- dice «La solución: …». La página del examen no la pinta, pero viajaba en la
-- respuesta de la red: cualquier alumno la leía en las herramientas del
-- navegador, con el reloj corriendo. Lo mismo habría pasado con las
-- posiciones de «Mide tu fuerza», que entran a Exámenes en este cambio.
--
-- Lo único distinto es `i.visible - 'explica'`. El resto de la función es la
-- definición en vivo, copiada de pg_get_functiondef() antes de aplicar.
-- Ver «Lo que NO puede pasar, y dónde se impide» en
-- docs/decisiones/seguimiento-del-alumno.md.
create or replace function public.examen_para_alumno(p_examen uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  e public.examenes%rowtype;
  v_items jsonb;
  v_resp jsonb;
begin
  select * into e from public.examenes where id = p_examen;
  if not found then
    raise exception 'Ese examen no existe.';
  end if;
  if e.alumno_id is distinct from auth.uid() then
    raise exception 'Ese examen no es tuyo.';
  end if;
  if now() < e.disponible_desde then
    raise exception 'Todavía no está disponible este examen.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'orden', i.orden, 'tipo', i.tipo,
           'area', i.area, 'peso', i.peso, 'visible', i.visible - 'explica'
         ) order by i.orden), '[]'::jsonb)
    into v_items
    from public.examen_items i where i.examen_id = p_examen;

  select coalesce(jsonb_agg(jsonb_build_object('item_id', r.item_id)), '[]'::jsonb)
    into v_resp
    from public.examen_respuestas r where r.examen_id = p_examen;

  return jsonb_build_object(
    'id', e.id,
    'titulo', e.titulo,
    'instrucciones', e.instrucciones,
    'minutos', e.minutos,
    'estado', e.estado,
    'vence_at', e.vence_at,
    'disponible_desde', e.disponible_desde,
    'iniciado_at', e.iniciado_at,
    'termina_at', e.termina_at,
    'ahora', now(),
    'salidas', e.salidas,
    'salidas_permitidas', e.salidas_permitidas,
    'items', v_items,
    'respondidas', v_resp
  );
end;
$function$;

-- Los permisos quedan como estaban (create or replace no los toca): solo
-- authenticated, que es quien rinde.
revoke execute on function public.examen_para_alumno(uuid) from public, anon;
grant execute on function public.examen_para_alumno(uuid) to authenticated;
