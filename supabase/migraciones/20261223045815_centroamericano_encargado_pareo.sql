-- Mesa del árbitro: el encargado de pareo (pedido del dueño, 22/12/2026).
--
-- Una herramienta que la organización le asigna a quien hace el pareo: revisa
-- los resultados de todas las rondas, quién pidió descanso en el formulario y a
-- quién hay que sacar de la ronda que sigue porque perdió por incomparecencia.
--
-- 1. centroamericano_ep_enlaces: el QR de esa persona, sin cuenta. Como el del
--    personal de apoyo: token al azar, vence, se apaga, acotado al evento
--    (interno.ca_mis_eventos()), con auditoría porque reparte acceso.
-- 2. centroamericano_ep_decisiones: qué se decidió con cada jugador para una
--    ronda (sacarlo de esa ronda, retirarlo del torneo desde ella, o dejarlo
--    jugar) y si ya se hizo en Swiss-Manager. Una sola por jugador y ronda. La
--    lee y la escribe solo la Edge Function centroamericano-encargado-pareo,
--    que comprueba el token o la sesión: por eso no tiene permisos ni política.
--
-- La base no cambia nada en Swiss-Manager ni en chess-results.
-- Ver «El encargado de pareo» en docs/decisiones/juegos-y-torneos.md.

-- ---------------------------------------------------------------- 1. el QR
create table public.centroamericano_ep_enlaces (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  evento text not null references public.centroamericano_eventos(evento) on update cascade on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  vence timestamptz not null,
  revocada boolean not null default false,
  creada_por uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  creada timestamptz not null default now(),
  ultimo_uso timestamptz
);
comment on table public.centroamericano_ep_enlaces is
  'El QR del encargado de pareo de un evento de la Mesa del árbitro, sin cuenta: lo valida la Edge Function centroamericano-encargado-pareo. Lo crea y lo apaga quien organiza el evento.';
alter table public.centroamericano_ep_enlaces enable row level security;
revoke all on public.centroamericano_ep_enlaces from public, anon, authenticated;
grant select on public.centroamericano_ep_enlaces to authenticated;
grant insert (evento, nombre, vence) on public.centroamericano_ep_enlaces to authenticated;
grant update (nombre, vence, revocada) on public.centroamericano_ep_enlaces to authenticated;
create policy centroamericano_ep_enlaces_ver on public.centroamericano_ep_enlaces
  for select to authenticated using (evento in (select interno.ca_mis_eventos()));
create policy centroamericano_ep_enlaces_crear on public.centroamericano_ep_enlaces
  for insert to authenticated with check (creada_por = (select auth.uid()) and evento in (select interno.ca_mis_eventos()));
create policy centroamericano_ep_enlaces_cambiar on public.centroamericano_ep_enlaces
  for update to authenticated using (evento in (select interno.ca_mis_eventos())) with check (evento in (select interno.ca_mis_eventos()));
create index centroamericano_ep_enlaces_evento_idx on public.centroamericano_ep_enlaces (evento);
create index centroamericano_ep_enlaces_creada_por_idx on public.centroamericano_ep_enlaces (creada_por);
create trigger auditar after insert or update or delete on public.centroamericano_ep_enlaces
  for each row execute function interno.auditar('evento', 'nombre', 'vence', 'revocada');

-- ---------------------------------------------------------------- 2. las decisiones
create table public.centroamericano_ep_decisiones (
  id uuid primary key default gen_random_uuid(),
  tnr text not null references public.centroamericano_torneos(tnr) on update cascade on delete cascade,
  ronda integer not null check (ronda between 1 and 99),
  clave text not null check (length(clave) between 1 and 120),
  jugador text not null check (length(jugador) between 1 and 120),
  decision text not null check (decision in ('sacar', 'retirar', 'sigue')),
  nota text not null default '' check (length(nota) <= 300),
  por text not null default '' check (length(por) <= 80),
  decidido_en timestamptz not null default now(),
  hecho_en timestamptz,
  hecho_por text check (length(hecho_por) <= 80),
  constraint centroamericano_ep_decisiones_una unique (tnr, ronda, clave)
);
comment on table public.centroamericano_ep_decisiones is
  'Qué decidió el encargado de pareo con un jugador para una ronda: sacar (no se le empareja en esa), retirar (tampoco en las que siguen) o sigue (se le empareja), y si ya se hizo en Swiss-Manager. Solo la toca la Edge Function centroamericano-encargado-pareo.';
alter table public.centroamericano_ep_decisiones enable row level security;
revoke all on public.centroamericano_ep_decisiones from public, anon, authenticated;

