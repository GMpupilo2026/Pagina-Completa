-- Metropolitano 2026: los permisos de la tabla de tesorería, como los del equipo.
--
-- metropolitano_tesoreria nació con los permisos por omisión de Supabase
-- (anon y authenticated con todo, TRUNCATE incluido, que la RLS no frena).
-- Como metropolitano_equipo: nadie la escribe desde afuera (la escriben
-- metropolitano_tesoreria_agregar y _quitar) y solo authenticated la puede
-- leer, y la política deja leerla solo a administración.
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

revoke all on public.metropolitano_tesoreria from public, anon, authenticated;
grant select on public.metropolitano_tesoreria to authenticated;
