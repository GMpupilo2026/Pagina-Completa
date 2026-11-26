-- A quién le puede mandar algo quien está en la página: sus alumnos, no
-- todos los que la RLS de `profiles` le deja ver.
--
-- Un profesor que estudia con otro (Sebastián con Oscar) ve también a sus
-- compañeros de la misma academia (la rama de compañeros de
-- `profiles_select`). Tareas, Exámenes, Proyecto, el plan de un rival,
-- Juegos y Temporada armaban la lista con `profiles` + `role = 'alumno'`, así
-- que esos compañeros salían como si fueran sus alumnos; al marcar uno,
-- `crear_tarea` chocaba con `tareas_insert` («new row violates row-level
-- security policy») y la tarea entera no salía, ni para los demás. El 25/11
-- Sebastián lo intentó diez veces.
--
-- Devuelve UNA fila jsonb, no un conjunto: una lista de ids pasaría por el
-- corte de ~1000 filas de PostgREST. Quien administra le puede mandar a
-- cualquiera (`tareas_insert` lo deja), así que recibe {"todos": true} y la
-- pantalla no filtra. SECURITY INVOKER: solo pregunta por la persona que
-- llama, con `interno.alumnos_de()`, la misma que decide `soy_profesor_de()`.
-- Ver «Un profesor también puede ser alumno de otro» en
-- docs/decisiones/permisos-y-roles.md.
create or replace function public.mis_alumnos_para_mandar()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case
    when coalesce((select mp.is_admin from public.my_profile() mp), false)
      then jsonb_build_object('todos', true)
    else jsonb_build_object(
      'todos', false,
      'ids', coalesce((select jsonb_agg(a) from interno.alumnos_de((select auth.uid())) a), '[]'::jsonb))
  end;
$$;

revoke execute on function public.mis_alumnos_para_mandar() from public, anon;
grant execute on function public.mis_alumnos_para_mandar() to authenticated;
