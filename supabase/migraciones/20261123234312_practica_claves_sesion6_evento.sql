-- Formación Ajedrez, Sesión 6 rehecha: «Un evento de principio a fin:
-- decisiones y simulacro en Pareo Integral». Su práctica pasó de 2 ejercicios
-- (láminas 18 y 19) a 6 (láminas 30 a 35), con las respuestas modelo del curso
-- (herramientas/cursos/formacion-ajedrez.json), que salen de emparejar el
-- torneo de práctica con el mismo motor de Pareo Integral
-- (herramientas/formacion-practica-pareo.js).
--
-- Las claves viejas de la Sesión 6 se borran: sus láminas ya no son de la
-- práctica. Se comprobó antes de aplicar que practica_respuestas no tenía
-- ninguna respuesta de 'formacion-ajedrez/clase-06' (ver «Las respuestas de la
-- práctica» en docs/decisiones/clase-en-vivo.md: cambiar láminas con
-- respuestas guardadas pide moverlas también).
--
-- Las filas nuevas las imprime `node herramientas/formacion-practicas.js --sql`.
delete from public.practica_claves
 where deck = 'formacion-ajedrez/clase-06' and lamina in (18, 19);

insert into public.practica_claves (deck, lamina, pregunta, tipo, clave, modelo) values
  ('formacion-ajedrez/clase-06', 30, 'respuesta', 'texto', null, 'Deja 5, el mínimo de un suizo en la Regional (art. 66.2.a). Las 7 del congresillo se ponen en «Número de rondas», que no queda fijo; lo que queda fijo es el ritmo (10 min + 2 s), el sistema, los puntos y los desempates, y cambiarlos pide un motivo que va al acta.'),
  ('formacion-ajedrez/clase-06', 31, 'respuesta', 'texto', null, '14 mesas, con 28 presentes. Mesa 1: Sebastián Rojas Alfaro, con blancas, contra Ignacio Hidalgo Sánchez. Kevin y Mauricio quedan como «no viene» y no se emparejan.'),
  ('formacion-ajedrez/clase-06', 32, 'respuesta', 'texto', null, 'Mesa 6: una nota «Sanción · art. 7.5, jugada ilegal» a las negras (la primera: un minuto más para las blancas, porque es ajedrez rápido) y el resultado 1-0. Mesa 11: dos notas de jugada ilegal a las blancas —Pareo marca «ii» junto a su nombre— y el resultado 0-1, porque la segunda ilegal pierde (art. 7.5.5).'),
  ('formacion-ajedrez/clase-06', 33, 'respuesta', 'texto', null, 'Pide confirmarlo («¿Cambiar el resultado de la mesa 4 de 1-0 a ½-½?») y deja la constancia en las incidencias de la ronda, con el resultado de antes y el de ahora. Se hace antes de emparejar la ronda 2.'),
  ('formacion-ajedrez/clase-06', 34, 'respuesta', 'texto', null, 'Mesa 1: Pablo Pérez Corrales, con blancas, contra Sebastián Rojas Alfaro. Kevin juega la mesa 9, con blancas, contra Rodrigo Ramírez Gamboa: entra con 0 puntos, porque en la ronda 1 quedó ausente. Con 29 presentes, Josué Mena Bolaños queda libre (bye) y recibe un punto. Mauricio sigue sin emparejarse.'),
  ('formacion-ajedrez/clase-06', 35, 'respuesta', 'texto', null, '7 mesas dobles: 14 partidas, porque la mesa 15 es el bye y no lleva tablero. Se imprime el pareo para la pared (con el QR del enlace en vivo) y las planillas de cada mesa.')
on conflict (deck, lamina, pregunta) do update
  set tipo = excluded.tipo, clave = excluded.clave, modelo = excluded.modelo;
