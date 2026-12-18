-- Las redes de internet (wifi) del Estadio Nacional para el Metropolitano 2026,
-- a mano del equipo en metropolitano-organizacion.html#internet.
--
-- Pedido del dueño (18/12/2026): «agrega estas 3 redes de internet, para
-- tenerlas a mano y acceso rápido si las ocupamos en el Metro».
--
-- Las claves son del ICODER y NO van en esta migración ni en el código: el
-- repositorio y el sitio no son lugar para una clave. Las filas se cargan
-- aparte, directo en la base. Las lee solo el equipo organizador (y
-- administración) y nadie las escribe desde la página.
--
-- Ver «Las redes de internet del Estadio» en
-- docs/decisiones/cuentas-y-formularios.md.
create table public.metropolitano_redes (
  nombre text primary key check (char_length(nombre) between 1 and 32),
  clave  text not null check (char_length(clave) between 8 and 63),
  orden  integer not null default 0
);
comment on table public.metropolitano_redes is
  'Las redes wifi del Estadio para el Metropolitano 2026, con su clave. Las lee solo el equipo organizador; se cargan directo en la base.';
alter table public.metropolitano_redes enable row level security;
revoke all on public.metropolitano_redes from public, anon, authenticated;
grant select on public.metropolitano_redes to authenticated;
create policy metropolitano_redes_ver on public.metropolitano_redes
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
