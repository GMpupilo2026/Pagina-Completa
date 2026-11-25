-- «Proyección JDN por comité» (jdn-proyeccion.html): la trayectoria de cada
-- jugador por los JDN, de 2025 a 2027.
--
-- Una fila por atleta (su cédula): con qué comité jugó en 2025 y en 2026 (y
-- en qué categorías), con qué comité y en qué categoría está inscrito
-- oficialmente para 2027 (si ya lo está) y su Elo de hoy, nacional y FIDE,
-- más su usuario de Lichess y de Chess.com cuando se conoce.
--
-- DE DÓNDE SALE CADA COSA:
-- - 2025 y 2026: los informes «Inscripciones Individuales por Pruebas» del
--   ICODER (quien quedó inscrito en alguna prueba, o sea, quien jugó). Una
--   persona juega con un solo comité por año (comprobado en los dos
--   informes), así que va una columna de comité por año, no una tabla aparte.
-- - 2027: el informe «Inscripciones Individuales» de la edición ICODER 2027,
--   ya oficial. Su estado incluye «ADVERTENCIA - ATLETA DE OTRO CCDR», el
--   aviso del ICODER cuando alguien se inscribe con un comité distinto al de
--   antes: por eso importa ver el comité de cada año.
-- - El Elo: la lista nacional completa de ajedrezcostarica.com (que trae el
--   nacional y los tres de FIDE de cada jugador federado), cruzada por
--   nombre y comprobada con la edad. Es una foto: dice de qué lista es
--   (`elo_lista`), igual que elo_nacional_activos.
-- - Lichess y Chess.com: ninguno de los dos deja buscar a alguien por su
--   nombre real, así que solo se llenan con lo que ya se sabe de cada quien
--   (las cuentas que la Academia tiene anotadas), nunca adivinando.
--
-- Los informes del ICODER y el SQL con los datos NO se commitean (son datos
-- de personas, muchas menores de edad): se cargan desde afuera y se
-- descartan, igual que jdn_inscripciones.
--
-- EL CANDADO ES LA BASE: la misma licencia que jdn_inscripciones
-- (tengo_herramienta('jdn-proyeccion')). No hay política de escritura: se
-- llena a mano.
-- Ver «La trayectoria de cada jugador, de 2025 a 2027» en
-- docs/decisiones/juegos-y-torneos.md.

create table public.jdn_trayectoria (
  identificacion text primary key check (char_length(identificacion) between 1 and 20),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  nacimiento date,
  comite_2025 text check (comite_2025 is null or char_length(comite_2025) between 1 and 80),
  categorias_2025 text[] not null default '{}',
  comite_2026 text check (comite_2026 is null or char_length(comite_2026) between 1 and 80),
  categorias_2026 text[] not null default '{}',
  comite_2027 text check (comite_2027 is null or char_length(comite_2027) between 1 and 80),
  categoria_2027 text check (categoria_2027 is null or char_length(categoria_2027) between 1 and 40),
  estado_2027 text check (estado_2027 is null or char_length(estado_2027) between 1 and 60),
  fide_id text check (fide_id is null or fide_id ~ '^[0-9]+$'),
  titulo text check (titulo is null or char_length(titulo) <= 5),
  club_fca text check (club_fca is null or char_length(club_fca) <= 80),
  elo_nacional integer check (elo_nacional is null or elo_nacional between 100 and 3500),
  fide_estandar integer check (fide_estandar is null or fide_estandar between 100 and 3500),
  fide_rapido integer check (fide_rapido is null or fide_rapido between 100 and 3500),
  fide_blitz integer check (fide_blitz is null or fide_blitz between 100 and 3500),
  elo_lista text check (elo_lista is null or char_length(elo_lista) <= 30),
  lichess text check (lichess is null or lichess ~ '^[A-Za-z0-9_-]{2,30}$'),
  chesscom text check (chesscom is null or chesscom ~ '^[A-Za-z0-9_-]{2,30}$'),
  check (comite_2027 is null or categoria_2027 is not null)
);
comment on table public.jdn_trayectoria is
  'Cada atleta de los JDN (por su cédula): su comité en 2025 y 2026, su inscripción oficial de 2027 y su Elo nacional y FIDE de la lista de ajedrezcostarica.com, más Lichess y Chess.com si se conocen. Sale de los informes del ICODER; se llena a mano. Licencia jdn-proyeccion.';

alter table public.jdn_trayectoria enable row level security;
revoke all on public.jdn_trayectoria from anon;
revoke insert, update, delete, truncate on public.jdn_trayectoria from authenticated;
grant select on public.jdn_trayectoria to authenticated;

create policy jdn_trayectoria_con_herramienta on public.jdn_trayectoria
  for select to authenticated
  using ((select public.tengo_herramienta('jdn-proyeccion')));
