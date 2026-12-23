-- La bitácora de los árbitros que lleva el encargado de pareo (pedido del dueño, 23/12/2026).
--
-- Una fila por lo que le faltó a un árbitro en una mesa de una ronda (planillas, firmas, la foto…) o una nota suya.
--   - Con algo en `faltas` es un pendiente: se le puede avisar al árbitro (en su tablet, por centroamericano_avisos) y
--     se marca cuando lo entrega.
--   - Sin `faltas` es una nota privada: nunca se le manda.
-- Un solo pendiente abierto por árbitro, ronda y mesa: lo garantiza el índice único, no un if.
-- La toca solo la Edge Function centroamericano-encargado-pareo: sin permisos ni políticas.
-- Ver «La bitácora de los árbitros» en docs/decisiones/juegos-y-torneos.md.

create table public.centroamericano_ep_bitacora (
  id uuid primary key default gen_random_uuid(),
  tnr text not null references public.centroamericano_torneos(tnr) on update cascade on delete cascade,
  ronda integer check (ronda between 1 and 99),
  mesa integer check (mesa between 1 and 9999),
  arbitro text not null check (length(btrim(arbitro)) between 1 and 80),
  asignacion_id uuid references public.centroamericano_asignaciones(id) on delete set null,
  faltas text[] not null default '{}' check (faltas <@ array['planilla', 'firma-blancas', 'firma-negras', 'firma-arbitro', 'resultado', 'ilegible', 'foto', 'orden', 'otro']),
  nota text not null default '' check (length(nota) <= 300),
  por text not null default '' check (length(por) <= 80),
  creada timestamptz not null default now(),
  avisada_en timestamptz,
  aviso_id uuid references public.centroamericano_avisos(id) on delete set null,
  resuelta_en timestamptz,
  resuelta_por text check (length(resuelta_por) <= 80),
  check (cardinality(faltas) > 0 or length(btrim(nota)) > 0),
  check (mesa is null or ronda is not null)
);
comment on table public.centroamericano_ep_bitacora is
  'Lo que le faltó entregar a cada árbitro (con faltas) y las notas privadas del encargado de pareo (sin faltas). Solo la toca la Edge Function centroamericano-encargado-pareo.';
create unique index centroamericano_ep_bitacora_abierta on public.centroamericano_ep_bitacora (tnr, ronda, mesa, lower(arbitro))
  where resuelta_en is null and mesa is not null and cardinality(faltas) > 0;
create index centroamericano_ep_bitacora_tnr_idx on public.centroamericano_ep_bitacora (tnr, creada);
create index centroamericano_ep_bitacora_asignacion_idx on public.centroamericano_ep_bitacora (asignacion_id);
create index centroamericano_ep_bitacora_aviso_idx on public.centroamericano_ep_bitacora (aviso_id);

alter table public.centroamericano_ep_bitacora enable row level security;
revoke all on public.centroamericano_ep_bitacora from public, anon, authenticated;
