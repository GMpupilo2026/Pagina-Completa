-- Los confirmados 2027 de la «Proyección JDN por comité» se ponen al día
-- solos todos los días a las 5 p. m. de Costa Rica: pg_cron dispara la Edge
-- Function jdn-2027-diario, que lee el informe de inscripciones del ICODER y
-- deja en jdn_trayectoria el comité, la categoría y el estado de 2027. Cada
-- corrida deja su fila en jdn_actualizaciones. Ver «Los confirmados 2027 se
-- ponen al día solos» en docs/decisiones/juegos-y-torneos.md.

-- 1. La bitácora de cada corrida: la escribe solo la función (service role);
--    la leen quienes tienen la licencia, para mostrar en la página cuándo se
--    puso al día y qué cambió.
create table public.jdn_actualizaciones (
  id bigint generated always as identity primary key,
  cuando timestamptz not null default now(),
  atletas integer,
  nuevos jsonb not null default '[]'::jsonb,
  cambios jsonb not null default '[]'::jsonb,
  quitados jsonb not null default '[]'::jsonb,
  sin_quitar integer not null default 0,
  error text check (char_length(error) <= 1000)
);
comment on table public.jdn_actualizaciones is
  'Cada puesta al día de los confirmados 2027 de la proyección JDN (Edge Function jdn-2027-diario, pg_cron jdn-2027-diario): cuántos atletas trajo el informe del ICODER, quién entró, a quién le cambió algo, a quién se le quitó, o el error. La escribe solo la función; la leen quienes tienen la licencia jdn-proyeccion.';
create index jdn_actualizaciones_cuando on public.jdn_actualizaciones (cuando desc);

alter table public.jdn_actualizaciones enable row level security;
revoke all on public.jdn_actualizaciones from anon, authenticated;
grant select on public.jdn_actualizaciones to authenticated;

create policy jdn_actualizaciones_leer on public.jdn_actualizaciones
  for select to authenticated
  using ((select public.tengo_herramienta('jdn-proyeccion')));

-- 2. El secreto con que la base le habla a la función.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'jdn_2027_secreto') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'jdn_2027_secreto');
  end if;
end $$;

create or replace function public.secreto_jdn_2027()
returns text language sql stable security definer set search_path to '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'jdn_2027_secreto';
$$;
revoke all on function public.secreto_jdn_2027() from public, anon, authenticated;
grant execute on function public.secreto_jdn_2027() to service_role;

-- 3. El disparo.
create or replace function public.disparar_jdn_2027()
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  secreto text;
begin
  select decrypted_secret into secreto from vault.decrypted_secrets where name = 'jdn_2027_secreto';
  if secreto is null or secreto = '' then
    raise warning 'No hay secreto jdn_2027_secreto: no se pusieron al día los confirmados 2027';
    return 'sin secreto';
  end if;
  perform net.http_post(
    url := 'https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/jdn-2027-diario',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secreto),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  return 'disparado';
end;
$$;
revoke execute on function public.disparar_jdn_2027() from public, anon, authenticated;
comment on function public.disparar_jdn_2027() is
  'Todos los días a las 5 p. m. de Costa Rica (pg_cron jdn-2027-diario): le pide a la Edge Function jdn-2027-diario que ponga al día los confirmados 2027 de la proyección JDN.';

-- 23:00 UTC = 5 p. m. en Costa Rica (UTC-6 todo el año).
select cron.unschedule('jdn-2027-diario') where exists (select 1 from cron.job where jobname = 'jdn-2027-diario');
select cron.schedule('jdn-2027-diario', '0 23 * * *', 'select public.disparar_jdn_2027();');
