-- Vistas en prueba: «clase_riel», la clase en vivo con el riel de categorías
-- (js/clase-riel.js), para la cuenta «Profe Oscar».
--
-- Pedido del dueño el 24/11/2026: de las tres maquetas para ordenar las
-- herramientas del profe en sesion.html eligió la A («Riel lateral»: un botón
-- por categoría, un solo panel abierto a la vez y la llamada achicada a lo de
-- siempre) y pidió «aplícalo al profe Oscar para probar primero».
--
-- Decisiones:
--
-- * La misma tabla de las otras pruebas: no reparte permisos ni datos. Cambia
--   cómo se acomodan en la pantalla del profe las mismas herramientas de
--   siempre, todas con su RLS de siempre. Sin auditoría ni política de
--   escritura: se anota desde SQL. Para sacarlo de la prueba basta borrar la
--   fila (y el profe puede volver a la vista de siempre con un botón, sin
--   tocar la base).
-- * Solo la cuenta «Profe Oscar» (30761e7a-…, la de rival_profe y
--   panel_jornada). «Ver como» no la hereda: quien administra mira con su
--   sesión.
-- * `on conflict do nothing`: correrla dos veces no falla.
alter table public.vistas_en_prueba
  drop constraint vistas_en_prueba_vista_check,
  add constraint vistas_en_prueba_vista_check
    check (vista in ('panel_jornada', 'rival_profe', 'clase_riel'));

comment on table public.vistas_en_prueba is
  'Cuentas que prueban una forma nueva de una pantalla (panel_jornada: el panel del alumno con pestañas, js/panel-jornada.js; rival_profe: el profe Oscar como rival con personalidad en bot.html, js/rival-profe.js; clase_riel: la clase en vivo con el riel de categorías, js/clase-riel.js). Sin política de escritura: se anotan desde SQL. Cada quien lee solo las suyas.';

insert into public.vistas_en_prueba (profile_id, vista)
values ('30761e7a-cb28-49f2-ba55-4b89de9e41d3', 'clase_riel')
on conflict do nothing;