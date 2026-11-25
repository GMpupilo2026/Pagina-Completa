-- «Proyección JDN por comité» (jdn-proyeccion.html): los posibles equipos de
-- 2027 por comité, categoría y rama, con los ajustes a mano de quien estudia
-- a los rivales.
--
-- 1. jdn_trayectoria gana lo que los informes del ICODER de 2025 y 2026 dicen
--    además del comité:
--    - estado_2025 / estado_2026: el estado del trámite de esa inscripción
--      (REGISTRADO, APROBADO ICODER, PASE CANTONAL, NO CONVOCATORIA, DEBEN
--      CORREGIR LO SOLICITADO). Si una persona tuvo más de uno en el mismo
--      año (una fila por prueba), se guarda el que más dice: pase cantonal,
--      después no convocatoria, debe corregir, aprobado y registrado.
--    - rama: abierta o femenina, de las pruebas «Rama abierta» y «Rama
--      femenina» del informe de 2026 (el de 2025 no la trae).
--    - equipo_2026: el número de equipo («Equipo 2») con que el comité lo
--      inscribió en 2026, por categoría y rama. Solo cuando el grupo tiene
--      cuatro o menos: algunos comités metieron a todos en «Equipo 1» y ese
--      número no dice nada.
--
-- 2. jdn_equipos_plan: los ajustes a mano de cada persona con la licencia.
--    La página arma sola los equipos de 2027 (los cuatro de más Elo en el
--    Equipo 1, los cuatro siguientes en el 2…); cuando alguien mueve a un
--    jugador, se guarda cómo quedó TODO su grupo (comité, categoría y rama),
--    para que el resto no se reacomode solo. Cada fila es de quien la
--    escribió y solo esa persona la ve: es su estudio de los rivales, no un
--    dato compartido. No reparte permisos, accesos ni dinero, así que no
--    lleva auditoría. Sin llave foránea a jdn_trayectoria a propósito:
--    volver a cargar la trayectoria (borrar e insertar) no debe borrar los
--    ajustes de nadie.
--
-- Ver «Los posibles equipos de 2027 y los ajustes a mano» en
-- docs/decisiones/juegos-y-torneos.md.

alter table public.jdn_trayectoria
  add column estado_2025 text check (estado_2025 is null or char_length(estado_2025) between 1 and 60),
  add column estado_2026 text check (estado_2026 is null or char_length(estado_2026) between 1 and 60),
  add column rama text check (rama is null or rama in ('abierta', 'femenina')),
  add column equipo_2026 smallint check (equipo_2026 is null or equipo_2026 between 1 and 20);

create table public.jdn_equipos_plan (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  identificacion text not null check (char_length(identificacion) between 1 and 20),
  comite text not null check (char_length(comite) between 1 and 80),
  categoria text not null check (categoria in ('U-12', 'U-16', 'U-20')),
  rama text not null check (rama in ('abierta', 'femenina')),
  destino text not null check (destino in ('equipo', 'individual', 'fuera')),
  equipo smallint check (equipo between 1 and 30),
  tablero smallint check (tablero between 1 and 99),
  actualizado timestamptz not null default now(),
  primary key (owner_id, identificacion),
  check ((destino = 'equipo') = (equipo is not null))
);
comment on table public.jdn_equipos_plan is
  'Ajustes a mano de los posibles equipos JDN 2027 (jdn-proyeccion.html): por cada jugador, en qué comité, categoría, rama, equipo y tablero lo pone quien estudia a los rivales. Cada fila la ve y la cambia solo quien la escribió, con la licencia jdn-proyeccion.';

alter table public.jdn_equipos_plan enable row level security;
revoke all on public.jdn_equipos_plan from anon;
grant select, insert, update, delete on public.jdn_equipos_plan to authenticated;

create policy jdn_equipos_plan_propio on public.jdn_equipos_plan
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.tengo_herramienta('jdn-proyeccion')))
  with check (owner_id = (select auth.uid()) and (select public.tengo_herramienta('jdn-proyeccion')));
