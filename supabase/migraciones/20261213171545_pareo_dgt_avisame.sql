-- Pareo para DGT («Transmitir sin LiveChess»): «Avísame cuando termine».
--
-- Pedido del dueño (13/12/2026), sexta pieza de la novena tanda de la
-- transmisión del Metropolitano: en «Sigue a tu jugador»
-- (transmision-dgt.html?e=<slug>), la familia toca «Avísame cuando termine» y
-- le llega un aviso al celular (Web Push) cuando termina cada partida de su
-- jugador, con el resultado.
--
-- 1. pareo_dgt_avisame: una fila por (celular, torneo publicado, categoría,
--    jugador). Lo del celular es la dirección de avisos que da el navegador
--    (endpoint, p256dh, auth): ni nombre ni correo de quien sigue. Se va
--    sola cuando el torneo deja de publicarse (on delete cascade desde
--    pareo_dgt_publico), y la función borra la de un celular que ya no
--    acepta avisos.
-- 2. pareo_dgt_avisos_enviados: lo que ya se avisó (avisame_id, que =
--    «ronda|mesa»). La clave primaria garantiza que un aviso no sale dos
--    veces aunque dos llamadas lleguen juntas: se anota ANTES de mandar.
-- 3. Nadie las lee ni las escribe desde el navegador: RLS encendida, sin
--    políticas y sin permisos para anon ni authenticated. Las usa solo la
--    Edge Function pareo-publicar con la clave de servicio (acciones
--    dgt_avisame, dgt_avisame_baja y dgt_avisar).
-- 4. pareo_dgt_avisame_suscribir(): guarda la suscripción con sus topes (10
--    jugadores por celular y torneo, 5000 suscripciones por torneo), bajo un
--    candado por celular, y devuelve el id o por qué no. La usa solo la
--    función (service_role). No hay freno por IP a propósito: en el torneo,
--    todas las familias comparten la misma red del lugar.
-- 5. No reparten permisos, accesos ni dinero: no llevan auditoría. No van en
--    Realtime.

create table if not exists public.pareo_dgt_avisame (
    id        uuid primary key default gen_random_uuid(),
    slug      text not null references public.pareo_dgt_publico (slug) on delete cascade,
    tnr       text not null check (length(tnr) between 1 and 40),
    jugador   text not null check (length(jugador) between 2 and 120),
    endpoint  text not null check (length(endpoint) between 10 and 1000),
    p256dh    text not null check (length(p256dh) between 20 and 200),
    auth      text not null check (length(auth) between 8 and 100),
    creada    timestamptz not null default now(),
    unique (endpoint, slug, tnr, jugador)
);
create index if not exists pareo_dgt_avisame_slug_idx on public.pareo_dgt_avisame (slug);

create table if not exists public.pareo_dgt_avisos_enviados (
    avisame_id uuid not null references public.pareo_dgt_avisame (id) on delete cascade,
    que        text not null check (length(que) between 1 and 80),
    enviado    timestamptz not null default now(),
    primary key (avisame_id, que)
);

comment on table public.pareo_dgt_avisame is
  '«Avísame cuando termine» de transmision-dgt.html: qué celular (su dirección de avisos Web Push) sigue a qué jugador de un torneo publicado. Solo la usa la Edge Function pareo-publicar.';
comment on table public.pareo_dgt_avisos_enviados is
  'Los avisos de «Avísame cuando termine» que ya salieron (que = ronda|mesa): se anota antes de mandar, y la clave primaria impide mandar dos veces.';

alter table public.pareo_dgt_avisame enable row level security;
alter table public.pareo_dgt_avisos_enviados enable row level security;
revoke all on public.pareo_dgt_avisame from public, anon, authenticated;
revoke all on public.pareo_dgt_avisos_enviados from public, anon, authenticated;

create or replace function public.pareo_dgt_avisame_suscribir(p_slug text, p_tnr text, p_jugador text, p_endpoint text, p_p256dh text, p_auth text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.pareo_dgt_publico where slug = p_slug) then
    return 'sin-torneo';
  end if;
  perform pg_advisory_xact_lock(hashtext('pareo_dgt_avisame:' || coalesce(p_endpoint, '')));
  select id into v_id from public.pareo_dgt_avisame
   where endpoint = p_endpoint and slug = p_slug and tnr = p_tnr and jugador = p_jugador;
  if v_id is not null then
    update public.pareo_dgt_avisame set p256dh = p_p256dh, auth = p_auth where id = v_id;
    return v_id::text;
  end if;
  if (select count(*) from public.pareo_dgt_avisame where endpoint = p_endpoint and slug = p_slug) >= 10 then
    return 'tope';
  end if;
  if (select count(*) from public.pareo_dgt_avisame where slug = p_slug) >= 5000 then
    return 'lleno';
  end if;
  insert into public.pareo_dgt_avisame (slug, tnr, jugador, endpoint, p256dh, auth)
  values (p_slug, p_tnr, p_jugador, p_endpoint, p_p256dh, p_auth)
  returning id into v_id;
  return v_id::text;
exception when check_violation then
  return 'invalido';
end;
$$;
revoke all on function public.pareo_dgt_avisame_suscribir(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.pareo_dgt_avisame_suscribir(text, text, text, text, text, text) to service_role;
