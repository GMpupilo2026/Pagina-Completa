-- «Proyección JDN por comité» (jdn-proyeccion.html): lo que jugó cada
-- jugador en TODOS los torneos de 2026 de chess-results, para ver qué tan
-- activo y qué tan fuerte anda.
--
-- Una fila por jugador (su cédula, la de jdn_trayectoria) y torneo: el
-- torneo de chess-results (tnr), su nombre, fecha y ritmo, y lo que hizo ahí:
-- partidas jugadas, puntos, cuántas fueron contra rivales con Elo, los puntos
-- en esas y el Elo medio de esos rivales.
--
-- DE DÓNDE SALE: la tabla cruzada de cada torneo (art=4), una página por
-- torneo. Los torneos son los de Costa Rica de 2026 que ya tiene
-- arbitros_cr_cr (y los de afuera donde jugaron ticos), más los estudiantiles
-- de 2026 de «Ajedrez estudiantil». Un suizo trae cada ronda como «rival,
-- color, resultado»; un todos contra todos, la matriz de resultados; uno por
-- equipos, solo partidas y puntos de cada jugador (sin rivales). Una partida
-- ganada sin jugar («+»/«-») o un bye no cuenta como partida.
--
-- EL CRUCE con la cédula es por el nombre (chess-results no publica cédula
-- ni, en la tabla cruzada, el código FIDE): todas las palabras del nombre de
-- chess-results, al menos tres, tienen que estar en el del ICODER. Se carga
-- desde afuera con herramientas/jdn-actividad/leer.py; los datos no se
-- commitean.
--
-- EL CANDADO ES LA BASE: la misma licencia que jdn_trayectoria. Sin política
-- de escritura, y sin TRUNCATE para authenticated (no pasa por la RLS).
-- Ver «Lo que jugó cada uno en 2026 en chess-results» en
-- docs/decisiones/juegos-y-torneos.md.

create table public.jdn_actividad (
  identificacion text not null check (char_length(identificacion) between 1 and 20),
  tnr integer not null check (tnr > 0),
  torneo text not null check (char_length(torneo) between 1 and 200),
  tipo text not null check (tipo in ('suizo', 'rr', 'equipos')),
  inicio date,
  ritmo text check (ritmo is null or ritmo in ('clásico', 'rápido', 'blitz')),
  elo smallint check (elo is null or elo between 100 and 3500),
  partidas smallint not null check (partidas between 0 and 99),
  puntos numeric(4,1) not null check (puntos >= 0),
  con_elo smallint not null default 0 check (con_elo between 0 and 99),
  puntos_elo numeric(4,1) not null default 0 check (puntos_elo >= 0),
  elo_rivales smallint check (elo_rivales is null or elo_rivales between 100 and 3500),
  primary key (identificacion, tnr)
);
comment on table public.jdn_actividad is
  'Lo que jugó cada jugador de la proyección JDN en cada torneo de 2026 de chess-results: partidas, puntos y Elo de los rivales (de la tabla cruzada). Cruzado por nombre con jdn_trayectoria. Se carga a mano; licencia jdn-proyeccion.';

alter table public.jdn_actividad enable row level security;
revoke all on public.jdn_actividad from anon;
revoke insert, update, delete, truncate, references, trigger on public.jdn_actividad from authenticated;
grant select on public.jdn_actividad to authenticated;

create policy jdn_actividad_con_herramienta on public.jdn_actividad
  for select to authenticated
  using ((select public.tengo_herramienta('jdn-proyeccion')));
