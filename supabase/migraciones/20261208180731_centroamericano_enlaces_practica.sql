alter table public.centroamericano_tx_enlaces add column if not exists practica boolean not null default false;
alter table public.centroamericano_fp_enlaces add column if not exists practica boolean not null default false;

comment on column public.centroamericano_tx_enlaces.practica is
  'QR de práctica: la pantalla juega tableros simulados y la función no le da nada del torneo real.';
comment on column public.centroamericano_fp_enlaces.practica is
  'QR de práctica: solo los torneos de prueba (centroamericano_torneos.prueba); la función rechaza lo demás.';
