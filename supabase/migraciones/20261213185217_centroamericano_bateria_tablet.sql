-- La batería de la tablet de cada árbitro, para que el principal la vea en la Mesa
-- (centroamericano-mesas.html) antes de que la tablet se apague a media ronda.
--
-- La tablet (js/centroamericano-arbitro.js) manda { nivel, cargando } de navigator.getBattery()
-- en sus pedidos a la Edge Function centroamericano-mesa, y la función la escribe con la clave de
-- servicio junto con ultimo_uso (cada 20 s como mucho, o enseguida si se desenchufa o baja de 20 %).
-- Nadie más la escribe: authenticated solo tiene SELECT en la tabla, y el principal la lee con la
-- política que ya tiene (centroamericano_asignaciones_ver, sus torneos).
--
-- No va en el trigger de auditoría: interno.auditar() de esta tabla solo anota las columnas que
-- reparten acceso (arbitro, tnr, mesas, vence, revocada); la batería no reparte nada.
-- bateria_en dice de cuándo es el dato: una batería vieja no se muestra como si fuera de ahora.
alter table public.centroamericano_asignaciones
  add column bateria smallint check (bateria between 0 and 100),
  add column cargando boolean,
  add column bateria_en timestamptz;

comment on column public.centroamericano_asignaciones.bateria is
  'Porcentaje de batería de la tablet del árbitro (0 a 100), según navigator.getBattery(). Lo escribe la Edge Function centroamericano-mesa.';
comment on column public.centroamericano_asignaciones.cargando is
  'Si la tablet del árbitro estaba enchufada al leer la batería.';
comment on column public.centroamericano_asignaciones.bateria_en is
  'Cuándo se leyó la batería de la tablet: la Mesa no muestra una lectura vieja como si fuera de ahora.';
