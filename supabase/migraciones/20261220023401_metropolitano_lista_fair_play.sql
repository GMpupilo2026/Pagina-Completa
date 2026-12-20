-- La lista de Fair Play del Metropolitano 2026, aparte, al final de
-- metropolitano-materiales.html.
--
-- Pedido del dueño (19/12/2026): «agregar esto en la lista de materiales para
-- el metropolitano, con su espacio para Fair Play». «Esto» es la solicitud de
-- los dos árbitros de Juego Limpio: equipo, espacios, personas y gestiones.
--
-- Igual que la limpieza, es un valor más de la columna «lista» y no una tabla
-- aparte: políticas, sello, ayudantes, marcar, observaciones y Realtime valen
-- igual. El detalle de cada pedido va en su observación (nota).
--
-- Ver «La lista de Fair Play» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_equipo_checklist
  drop constraint metropolitano_equipo_checklist_lista_check;
alter table public.metropolitano_equipo_checklist
  add constraint metropolitano_equipo_checklist_lista_check check (lista in ('equipo', 'limpieza', 'fair_play'));
comment on column public.metropolitano_equipo_checklist.lista is
  'En qué lista de metropolitano-materiales.html va: «equipo» (lo que lleva el equipo al torneo), «limpieza» o «fair_play» (lo que pidieron los árbitros de Juego Limpio).';

insert into public.metropolitano_equipo_checklist (nombre, cantidad, orden, lista, nota) values
  ('Detectores de metales Garrett', '4', 10, 'fair_play', 'Dos para cada árbitro de Juego Limpio.'),
  ('Radios de mano', '4', 20, 'fair_play', 'Con sus cargadores y audífonos, igual que en el CAC de noviembre de 2026.'),
  ('Sala exclusiva para las revisiones individuales', '1', 30, 'fair_play', 'Fundamental. Lo más cerca posible de la sala de juego, por discreción. No entra nadie más que los árbitros de Juego Limpio y el árbitro principal, porque el lugar se puede contaminar.'),
  ('Mesa para la inspección', '1', 40, 'fair_play', 'Dentro de la sala de revisiones.'),
  ('Mesa o espacio para los utensilios y las computadoras', '1', 50, 'fair_play', 'Solo para Fair Play, dentro de la sala o junto a la mesa de árbitros, y cerca de un enchufe. Puede ir junto al árbitro de transmisión o de pareos, para revisar partidas.'),
  ('Tablets', '2', 60, 'fair_play', 'Una para cada árbitro de Juego Limpio, para usar la aplicación de Ajedrez Integral.'),
  ('Lapiceros para todos los jugadores', 'Todas las rondas', 70, 'fair_play', 'Los da la Federación, para prohibir la entrada de lapiceros personales.'),
  ('Guantes desechables', null, 80, 'fair_play', 'Para la revisión de los baños, o algo similar para la higiene.'),
  ('Persona voluntaria para Fair Play', '1', 90, 'fair_play', 'Si es posible. Ayuda en tareas sencillas y cubre las zonas que quedan sin vigilancia durante un chequeo, como el ingreso de externos a los baños.'),
  ('Contacto del edificio para seguridad o policía', '1', 100, 'fair_play', 'Activo todo el tiempo que haya alguien en la sala de juego, por si se necesita a un guarda o a la autoridad policial.'),
  ('Medio para llamar al testigo del atleta', null, 110, 'fair_play', 'Para que los árbitros de Juego Limpio llamen al testigo de quien va a chequeo.'),
  ('Registro de entrenadores y delegados', null, 120, 'fair_play', 'Todos los que pueden entrar a la sala de juego, con el país o el equipo que representan, para identificar a cada persona que entra.'),
  ('Reunión con los árbitros y la organización', '1', 130, 'fair_play', 'Con todo el equipo arbitral, para explicar los temas y los procedimientos de Fair Play.');
