-- Limpieza que encontraron las alertas de Supabase (21/11/2026).
--
-- 1. `jdn_resultados` tenía una política `zzz_prueba_temporal` (SELECT para
--    public, `using (false)`) que no sale de ninguna migración guardada: quedó
--    de una prueba hecha a mano. No abría nada (un `false` sumado con OR a la
--    lectura pública no cambia el resultado), pero cada lectura la evaluaba y
--    el retrato del esquema la cargaba como si fuera de verdad. Se borra.
--
-- 2. Las cuatro funciones de los rangos (20261118182535_rangos_con_examen y
--    sus hijas) quedaron sin `search_path` fijo. Son SQL puras e inmutables
--    que solo usan funciones del sistema (`case`, `jsonb_build_object`), así
--    que `search_path = ''` no les cambia nada y cierra la alerta
--    `function_search_path_mutable`, como en el resto de `interno`.
drop policy if exists zzz_prueba_temporal on public.jdn_resultados;

alter function interno.umbral_rango(text) set search_path = '';
alter function interno.rango_siguiente(text) set search_path = '';
alter function interno.nombre_rango(text, text) set search_path = '';
alter function interno.pregunta_de_rango(jsonb) set search_path = '';
