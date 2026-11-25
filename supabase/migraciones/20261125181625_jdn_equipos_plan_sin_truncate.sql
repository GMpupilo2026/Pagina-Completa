-- jdn_equipos_plan (los ajustes a mano de los posibles equipos JDN 2027):
-- quitarle a authenticated lo que los permisos por defecto le dieron y la
-- tabla no necesita.
--
-- La migración que la creó hizo `grant select, insert, update, delete`, pero
-- los permisos por defecto del esquema ya le habían dado TODO a authenticated,
-- y el grant no quita nada. Entre lo que sobraba estaba TRUNCATE, que no pasa
-- por la RLS: cualquier cuenta podía vaciar los ajustes de todas las demás.
-- REFERENCES y TRIGGER tampoco hacen falta. Lo mismo para jdn_trayectoria,
-- que ya no tenía TRUNCATE pero sí REFERENCES y TRIGGER.
-- Ver «Los posibles equipos de 2027 y los ajustes a mano» en
-- docs/decisiones/juegos-y-torneos.md.

revoke truncate, references, trigger on public.jdn_equipos_plan from authenticated;
revoke references, trigger on public.jdn_trayectoria from authenticated;
