-- Vistas en prueba: «panel_jornada» para la cuenta que administra.
--
-- Pedido del dueño el 21/11/2026: «agrega también las salas y los gráficos
-- al panel de administrador». js/panel-jornada.js tiene desde este cambio un
-- tercer mapa, el de quien administra (Inicio, Gestión, Cobros, Torneos y
-- Más), con seis salas y cuatro gráficos de toda la plataforma en Inicio. La
-- misma vista, «panel_jornada», lo enciende; cuál panel le toca a cada quien
-- lo decide su rol.
--
-- * Es la única cuenta con is_admin. La otra vista, «rival_profe», no se le
--   anota: nadie la pidió para esta cuenta.
-- * Con el código anterior esta fila no hace nada (pedía ser alumno), así que
--   aplicarla antes de publicar el cambio no le mueve nada a nadie.
-- * No reparte permisos ni datos: los números de las salas salen de funciones
--   que quien administra ya puede llamar (tablero_academias(), mi_gente(),
--   informes_inactivos()) y de tablas que su RLS ya le deja leer.
-- * `on conflict do nothing`: correrla dos veces no falla.
insert into public.vistas_en_prueba (profile_id, vista)
values ('5fc884eb-5374-4353-9a5d-60454c0be6c9', 'panel_jornada')
on conflict do nothing;