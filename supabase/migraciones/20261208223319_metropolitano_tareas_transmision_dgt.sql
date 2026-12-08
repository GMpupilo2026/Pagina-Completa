-- La transmisión del Metropolitano 2026 con los tableros electrónicos, en la
-- checklist de metropolitano-organizacion.html. Lo pidió el dueño el
-- 8/12/2026: 3 torneos de unos 20 tableros DGT cada uno, transmitidos por
-- «Transmitir sin LiveChess» (pareo-dgt.html, sección 5), con cada ronda
-- subida también a chess-results, que es de donde la toma Pareo para DGT.
-- Ver «La mesa del árbitro» en docs/decisiones/juegos-y-torneos.md.
--
-- Solo datos: las tareas (en «Transmisión, prensa y difusión», detrás de
-- pre-lichess, y la de cada ronda en «Durante el torneo») y el orden en que
-- se desbloquean. Las fechas son sugeridas; el equipo las cambia en la página.

insert into public.metropolitano_tareas (id, seccion, orden, titulo, detalle, para, plataforma) values
  ('tx-dgt-prueba', 'Transmisión, prensa y difusión', 12941,
   'Probar Pareo para DGT con los 2 tableros electrónicos de la oficina',
   'Pareo para DGT, sección 5 «Transmitir sin LiveChess»: «Conectar un puerto» y elegir «USB Serial Port (COM7)». Tienen que aparecer los tableros 8204 y 7362, y al mover una pieza se ve en la mesa del árbitro.',
   '2026-12-12', true),
  ('tx-dgt-cadenas', 'Transmisión, prensa y difusión', 12942,
   'Armar las 3 cadenas de tableros electrónicos, una por torneo (unos 20 tableros cada una), con sus cables y su corriente',
   'Cada cadena va a su propio puerto USB de la computadora de transmisión: así se leen las tres a la vez y cada jugada llega en unos segundos. Los relojes DGT 3000 (o la fuente de DGT) encendidos.',
   '2026-12-18', false),
  ('tx-dgt-computadora', 'Transmisión, prensa y difusión', 12943,
   'Computadora de transmisión lista: Chrome o Edge, UPS, internet por cable y la suspensión de Windows apagada',
   'Un puerto COM lo abre un solo programa: LiveChess cerrado y ninguna otra pestaña conectada a los tableros.',
   '2026-12-18', false),
  ('tx-dgt-ensayo', 'Transmisión, prensa y difusión', 12944,
   'Ensayo con una cadena completa de 20 tableros electrónicos',
   'En Pareo para DGT, sección 5. Si algún tablero no contesta o una jugada no llega, «Bajar el registro» del puerto y mandárselo a Oscar.',
   '2026-12-20', true),
  ('tx-dgt-arbitros', 'Transmisión, prensa y difusión', 12945,
   'Acordar con los árbitros que cada pareo se sube a chess-results apenas sale',
   'Sin la ronda en chess-results, los tableros no reciben a los jugadores de su mesa. Los resultados que se anotan ahí pasan solos a Lichess.',
   '2026-12-21', false),
  ('tx-dgt-configurar', 'Transmisión, prensa y difusión', 12946,
   'Configurar Pareo para DGT: los 3 torneos de chess-results, Lichess, vigilar y conectar las 3 cadenas',
   'Sección 1: agregar los 3 torneos de chess-results. Sección 3: conectar Lichess y «Crear los torneos en Lichess». Sección 4: «Empezar a vigilar». Sección 5: «Conectar un puerto» una vez por cadena.',
   '2026-12-25', true),
  ('tx-dgt-asignar', 'Transmisión, prensa y difusión', 12947,
   'Asignar categoría y mesa a cada tablero electrónico',
   'En la sección 5, de a muchos con «Asignar», o recorriendo la sala con un rey en e4: la pantalla dice qué tablero es y sugiere la mesa siguiente.',
   '2026-12-25', true),
  ('tx-dgt-vigilar', 'Durante el torneo (26 al 30 de diciembre)', 15510,
   'Alguien a cargo de la mesa del árbitro de la transmisión en cada ronda',
   'Pareo para DGT, sección 5: el filtro «Revisar» muestra qué tablero no contesta o tiene una pieza mal puesta, y la mesa elegida explica qué casillas no cuadran.',
   '2026-12-26', true);

-- Qué tiene que estar antes (la página las muestra «bloqueadas por»).
insert into public.metropolitano_tareas_dependencias (tarea_id, depende_de) values
  ('tx-dgt-ensayo', 'tx-dgt-prueba'),
  ('tx-dgt-ensayo', 'tx-dgt-cadenas'),
  ('tx-dgt-ensayo', 'tx-dgt-computadora'),
  ('tx-dgt-configurar', 'tx-dgt-ensayo'),
  ('tx-dgt-asignar', 'tx-dgt-configurar'),
  ('tx-dgt-vigilar', 'tx-dgt-asignar'),
  ('tx-dgt-vigilar', 'tx-dgt-arbitros');
