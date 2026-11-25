-- Las preguntas de final de los exámenes de rango (tipo 'mate') no cabían en
-- examen_items: el CHECK del tipo era el de 20260920121123 y la migración de
-- los mates (20261118185810) no lo amplió. No dio ningún error porque el banco
-- de los exámenes de rango nunca se había cargado; al probar el examen de
-- Caballo en una transacción, el insert de los mates chocó con el CHECK (y el
-- trigger rango_al_ganar, que se traga las excepciones, lo habría escondido:
-- a nadie le habría salido el examen). Ver «Los finales del examen de Alfil»
-- en docs/decisiones/puntos-y-premios.md.
alter table public.examen_items drop constraint examen_items_tipo_check;
alter table public.examen_items add constraint examen_items_tipo_check
  check (tipo in ('opcion', 'opcion_tablero', 'jugada', 'casilla', 'linea', 'mate'));
