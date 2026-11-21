-- Vistas en prueba: «panel_jornada» también para la cuenta «Profe Oscar».
--
-- Pedido del dueño el 21/11/2026: «haz la versión con pestañas del panel
-- docente». Hasta hoy el panel jornada era solo del alumno, y por eso la
-- migración 20261121064524 le anotó al profe Oscar solo «rival_profe». Desde
-- este cambio js/panel-jornada.js tiene un segundo mapa para quien da clase
-- (Inicio, Alumnos, Clases, Recursos y Cuenta), y la misma vista,
-- «panel_jornada», lo enciende: no hace falta otro nombre en el check.
--
-- * Quién ve cuál lo decide su rol: un alumno anotado ve el del alumno; quien
--   da clase (role «profesor», sin administrar), el docente. A quien
--   administra no se le aplica ninguno.
-- * Con el código anterior esta fila no hace nada (pedía ser alumno), así que
--   aplicarla antes de publicar el cambio no le mueve nada a nadie.
-- * `on conflict do nothing`: correrla dos veces no falla.
insert into public.vistas_en_prueba (profile_id, vista)
values ('30761e7a-cb28-49f2-ba55-4b89de9e41d3', 'panel_jornada')
on conflict do nothing;