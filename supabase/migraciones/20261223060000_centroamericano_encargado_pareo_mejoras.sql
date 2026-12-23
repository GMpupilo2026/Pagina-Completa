-- El encargado de pareo, segunda tanda (pedido del dueño, 22/12/2026: «todas»).
--
-- 1. centroamericano_ep_aparatos: el celular de la persona de pareo, para avisarle
--    «ya puedes emparejar» con la página cerrada. No usa push_suscripciones porque
--    esa cuelga de una cuenta y quien entra con el QR no tiene. Si se apaga o vence
--    su QR, no se le manda nada.
-- 2. centroamericano_ep_avisos: qué aviso ya se mandó (uno solo por torneo y motivo:
--    lo garantiza la llave primaria, no un if).
-- 3. centroamericano_ep_mesas_fijas: el jugador que no se mueve de su mesa. Sin motivo.
-- 4. centroamericano_ep_rondas: cuándo salió cada ronda y cuándo quedó con todos sus
--    resultados, vistos por la función. «Exacta» es falso si nadie la estaba mirando:
--    entonces la hora es «a más tardar».
-- 5. centroamericano_ep_vigilancia: una fila con la última revisión, para que nadie
--    haga trabajar a la función más de una vez por minuto.
-- 6. El cron que la llama cada minuto, desde las 6 a. m., solo si hay un QR en uso.
--
-- Todas las tablas las toca solo la Edge Function centroamericano-encargado-pareo:
-- sin permisos ni políticas. Ver «El encargado de pareo» en
-- docs/decisiones/juegos-y-torneos.md.

create table public.centroamericano_ep_aparatos (
  id uuid primary key default gen_random_uuid(),
  enlace_id uuid not null references public.centroamericano_ep_enlaces(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  creado timestamptz not null default now()
);
comment on table public.centroamericano_ep_aparatos is
  'El celular donde la persona de pareo recibe los avisos (entra con su QR, sin cuenta). Solo la toca la Edge Function centroamericano-encargado-pareo.';
create index centroamericano_ep_aparatos_enlace_idx on public.centroamericano_ep_aparatos (enlace_id);

create table public.centroamericano_ep_avisos (
  tnr text not null references public.centroamericano_torneos(tnr) on update cascade on delete cascade,
  clave text not null check (length(clave) between 1 and 80),
  mandado timestamptz not null default now(),
  primary key (tnr, clave)
);
comment on table public.centroamericano_ep_avisos is
  'Los avisos al celular que ya se mandaron, para no repetirlos. Solo la toca la Edge Function centroamericano-encargado-pareo.';

create table public.centroamericano_ep_mesas_fijas (
  tnr text not null references public.centroamericano_torneos(tnr) on update cascade on delete cascade,
  clave text not null check (length(clave) between 1 and 120),
  jugador text not null check (length(jugador) between 1 and 120),
  mesa integer not null check (mesa between 1 and 9999),
  por text not null default '' check (length(por) <= 80),
  creada timestamptz not null default now(),
  primary key (tnr, clave)
);
comment on table public.centroamericano_ep_mesas_fijas is
  'Quién juega siempre en la misma mesa. Sin el motivo, a propósito. Solo la toca la Edge Function centroamericano-encargado-pareo.';

create table public.centroamericano_ep_rondas (
  tnr text not null references public.centroamericano_torneos(tnr) on update cascade on delete cascade,
  ronda integer not null check (ronda between 1 and 99),
  publicada_en timestamptz not null,
  publicada_exacta boolean not null default false,
  completa_en timestamptz,
  completa_exacta boolean not null default false,
  vista timestamptz not null,
  primary key (tnr, ronda)
);
comment on table public.centroamericano_ep_rondas is
  'Cuándo se vio salir cada ronda y cuándo se le vio el último resultado. Con *_exacta en falso, la hora es «a más tardar». Solo la toca la Edge Function centroamericano-encargado-pareo.';

create table public.centroamericano_ep_vigilancia (
  unica boolean primary key default true check (unica),
  ultima timestamptz not null default '-infinity'
);
comment on table public.centroamericano_ep_vigilancia is
  'La última vez que la función revisó los torneos para avisar. Una sola fila.';
insert into public.centroamericano_ep_vigilancia default values;

alter table public.centroamericano_ep_aparatos enable row level security;
alter table public.centroamericano_ep_avisos enable row level security;
alter table public.centroamericano_ep_mesas_fijas enable row level security;
alter table public.centroamericano_ep_rondas enable row level security;
alter table public.centroamericano_ep_vigilancia enable row level security;
revoke all on public.centroamericano_ep_aparatos, public.centroamericano_ep_avisos, public.centroamericano_ep_mesas_fijas,
  public.centroamericano_ep_rondas, public.centroamericano_ep_vigilancia from public, anon, authenticated;

create function interno.centroamericano_ep_vigilar()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if extract(hour from (now() at time zone 'America/Costa_Rica')) < 6 then return; end if;
  if not exists (select 1 from public.centroamericano_ep_enlaces e
                  where not e.revocada and e.vence > now() and e.ultimo_uso > now() - interval '24 hours') then return; end if;
  perform net.http_post(
    url := 'https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/centroamericano-encargado-pareo',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('action', 'vigilar'),
    timeout_milliseconds := 30000);
end;
$$;
revoke all on function interno.centroamericano_ep_vigilar() from public, anon, authenticated;
select cron.schedule('centroamericano-ep-vigilar', '* * * * *', $$select interno.centroamericano_ep_vigilar()$$);
