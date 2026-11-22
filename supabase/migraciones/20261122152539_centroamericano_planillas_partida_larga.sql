-- La partida larga: hasta tres planillas por mesa (Mesa del árbitro).
--
-- Una partida de más de 60 jugadas sigue en una segunda planilla, y a veces en una tercera. Hasta hoy la tablet
-- guardaba UNA foto por mesa (lado = 'blancas', con las dos planillas juntas) y una foto nueva reemplazaba a la
-- anterior: la continuación no tenía dónde ir. Ahora la foto de la planilla 2 y la de la 3 se guardan aparte, con
-- lado = 'hoja2' y lado = 'hoja3'.
--
-- Se amplía la columna que ya había en vez de agregar una (`hoja`) a propósito: la tablet se está usando en torneos
-- en curso, y la función desplegada hace upsert con onConflict (tnr, ronda, mesa, lado). Con una columna nueva en la
-- clave única, ese upsert fallaría desde la migración hasta el despliegue de la función; así la clave única
-- (tnr, ronda, mesa, lado) no cambia, la función vieja sigue sirviendo sin interrupción, y las copias de seguridad
-- y `centroamericano_restaurar` (que ya copian `lado`) no se tocan.
alter table public.centroamericano_planillas drop constraint centroamericano_planillas_lado_check;
alter table public.centroamericano_planillas add constraint centroamericano_planillas_lado_check
  check (lado in ('blancas', 'negras', 'hoja2', 'hoja3'));

comment on column public.centroamericano_planillas.lado is
  'Qué foto de la mesa es. «blancas»: la foto de siempre, UNA por mesa con las dos planillas juntas (desde el 1 de noviembre). «hoja2» y «hoja3»: las planillas que siguen de una partida larga (de la jugada 61 y de la 121 en adelante), también con las dos juntas; no reemplazan a la primera. «negras» solo queda en fotos de prueba de antes. En todas menos «negras», jugador es quien lleva las blancas.';
comment on table public.centroamericano_planillas is
  'La foto de las planillas de una mesa y ronda: ruta en el bucket privado centroamericano-planillas y si ya está en el Drive. Una por mesa (lado = blancas) y, si la partida fue larga, hasta dos más (hoja2, hoja3). Volver a tomar una foto reemplaza solo esa.';
