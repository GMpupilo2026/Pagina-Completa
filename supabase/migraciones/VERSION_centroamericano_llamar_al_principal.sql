-- Mesa del árbitro: «Llamar al principal», que llegue al celular (y al reloj) del principal.
--
-- Pedido del dueño (8/12/2026): que los pedidos de los árbitros («Principal en
-- esta mesa», «Necesito ayuda») le lleguen a su reloj Galaxy Watch, y que el
-- personal de apoyo del evento (guardas de dispositivos, acreditación,
-- parqueos) también tenga un botón para llamarlo. Eligió: que le llegue SOLO a
-- él, que el personal entre con un QR sin cuenta (uno por persona, con su
-- puesto) y empezar por el Metropolitano 2026.
--
-- El reloj no habla con páginas: repite las notificaciones del celular. Así que
-- la llamada sale como notificación push (la misma maquinaria de la Academia:
-- push_suscripciones, las llaves VAPID de la bóveda y sw.js), y la manda el
-- SERVIDOR al guardar el pedido: llega con el celular bloqueado y la página
-- cerrada.
--
-- 1. centroamericano_llamadas_destino: quién quiere recibir las llamadas en
--    sus aparatos («Recibir las llamadas en este celular», en la organización).
--    Una fila por persona, solo la suya. No basta con estar: a cada uno le
--    llegan solo las de los eventos que organiza (dueño o equipo), lo decide
--    ca_llamadas_destinos(). Así «solo a mí» es «solo quien lo encendió», y
--    nada de un evento le llega a la gente de otro.
-- 2. centroamericano_apoyo_enlaces: el QR de una persona del personal de
--    apoyo de un evento, con su nombre y su puesto. Como los de transmisión y
--    Fair Play: token al azar, vence, se apaga; lleva auditoría (reparte
--    acceso) y va en VIGILADAS de verificar-auditoria.js. Pero se acota al
--    evento (interno.ca_mis_eventos()), no a toda la licencia: las academias
--    son privadas.
-- 3. centroamericano_apoyo_llamadas: cada vez que alguien del personal llama.
--    La escribe solo la Edge Function centroamericano-apoyo (con el token); la
--    organización la ve y la marca atendida (quién y cuándo los pone el
--    trigger, no el navegador). Un índice único impide dos llamadas abiertas
--    del mismo QR.
-- 4. ca_llamadas_destinos(evento): a quién mandarle la llamada. Solo la clave
--    de servicio (las Edge Functions): dice quién organiza qué.

-- ---------------------------------------------------------------- 1. quién recibe
create table public.centroamericano_llamadas_destino (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  desde timestamptz not null default now()
);
comment on table public.centroamericano_llamadas_destino is
  'Quién recibe en sus aparatos (push_suscripciones) las llamadas al principal de la Mesa del árbitro: los pedidos de ayuda de los árbitros y las llamadas del personal de apoyo. A cada uno le llegan solo las de los eventos que organiza (ca_llamadas_destinos).';
alter table public.centroamericano_llamadas_destino enable row level security;
revoke all on public.centroamericano_llamadas_destino from public, anon, authenticated;
grant select, delete on public.centroamericano_llamadas_destino to authenticated;
grant insert (user_id) on public.centroamericano_llamadas_destino to authenticated;
create policy centroamericano_llamadas_destino_ver on public.centroamericano_llamadas_destino
  for select to authenticated using (user_id = (select auth.uid()));
create policy centroamericano_llamadas_destino_poner on public.centroamericano_llamadas_destino
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.tengo_herramienta('mesa-arbitro')));
create policy centroamericano_llamadas_destino_quitar on public.centroamericano_llamadas_destino
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- 2. los QR del personal de apoyo
create table public.centroamericano_apoyo_enlaces (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  evento text not null references public.centroamericano_eventos(evento) on update cascade on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  puesto text not null check (length(btrim(puesto)) between 1 and 60),
  vence timestamptz not null,
  revocada boolean not null default false,
  creada_por uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  creada timestamptz not null default now(),
  ultimo_uso timestamptz
);
comment on table public.centroamericano_apoyo_enlaces is
  'El QR de una persona del personal de apoyo de un evento (guarda de dispositivos, acreditación, parqueos…): su token al azar, su nombre, su puesto, cuándo vence y si se apagó. Sin cuenta: el token lo valida la Edge Function centroamericano-apoyo, y con él solo puede llamar al principal. Lo crea y lo apaga quien organiza el evento.';
alter table public.centroamericano_apoyo_enlaces enable row level security;
revoke all on public.centroamericano_apoyo_enlaces from public, anon, authenticated;
grant select on public.centroamericano_apoyo_enlaces to authenticated;
grant insert (evento, nombre, puesto, vence) on public.centroamericano_apoyo_enlaces to authenticated;
grant update (nombre, puesto, vence, revocada) on public.centroamericano_apoyo_enlaces to authenticated;
create policy centroamericano_apoyo_enlaces_ver on public.centroamericano_apoyo_enlaces
  for select to authenticated using (evento in (select interno.ca_mis_eventos()));
create policy centroamericano_apoyo_enlaces_crear on public.centroamericano_apoyo_enlaces
  for insert to authenticated with check (creada_por = (select auth.uid()) and evento in (select interno.ca_mis_eventos()));
create policy centroamericano_apoyo_enlaces_cambiar on public.centroamericano_apoyo_enlaces
  for update to authenticated using (evento in (select interno.ca_mis_eventos())) with check (evento in (select interno.ca_mis_eventos()));
create index centroamericano_apoyo_enlaces_evento_idx on public.centroamericano_apoyo_enlaces (evento);
create index centroamericano_apoyo_enlaces_creada_por_idx on public.centroamericano_apoyo_enlaces (creada_por);
create trigger auditar after insert or update or delete on public.centroamericano_apoyo_enlaces
  for each row execute function interno.auditar('evento', 'nombre', 'puesto', 'vence', 'revocada');

-- ---------------------------------------------------------------- 3. las llamadas del personal
create table public.centroamericano_apoyo_llamadas (
  id uuid primary key default gen_random_uuid(),
  enlace_id uuid not null references public.centroamericano_apoyo_enlaces(id) on delete cascade,
  texto text not null default '' check (length(texto) <= 300),
  creado timestamptz not null default now(),
  estado text not null default 'abierto' check (estado in ('abierto', 'atendido')),
  atendido_en timestamptz,
  atendido_por uuid references public.profiles(id) on delete set null
);
comment on table public.centroamericano_apoyo_llamadas is
  'Cada vez que alguien del personal de apoyo toca «Llamar al principal». La escribe solo la Edge Function centroamericano-apoyo; quien organiza el evento la ve y la marca atendida (atendido_en y atendido_por los pone el trigger). Una sola abierta por QR.';
alter table public.centroamericano_apoyo_llamadas enable row level security;
revoke all on public.centroamericano_apoyo_llamadas from public, anon, authenticated;
grant select on public.centroamericano_apoyo_llamadas to authenticated;
grant update (estado) on public.centroamericano_apoyo_llamadas to authenticated;
create policy centroamericano_apoyo_llamadas_ver on public.centroamericano_apoyo_llamadas
  for select to authenticated using (enlace_id in (select e.id from public.centroamericano_apoyo_enlaces e where e.evento in (select interno.ca_mis_eventos())));
create policy centroamericano_apoyo_llamadas_atender on public.centroamericano_apoyo_llamadas
  for update to authenticated
  using (enlace_id in (select e.id from public.centroamericano_apoyo_enlaces e where e.evento in (select interno.ca_mis_eventos())))
  with check (enlace_id in (select e.id from public.centroamericano_apoyo_enlaces e where e.evento in (select interno.ca_mis_eventos())));
create unique index centroamericano_apoyo_llamadas_una_abierta on public.centroamericano_apoyo_llamadas (enlace_id) where estado = 'abierto';
create index centroamericano_apoyo_llamadas_creado_idx on public.centroamericano_apoyo_llamadas (enlace_id, creado desc);
create index centroamericano_apoyo_llamadas_atendido_por_idx on public.centroamericano_apoyo_llamadas (atendido_por);
-- El mismo trigger que los pedidos de los árbitros (centroamericano_avisos): quién y cuándo, de la base.
create trigger atendido before update on public.centroamericano_apoyo_llamadas
  for each row execute function public.centroamericano_avisos_atendido();

-- ---------------------------------------------------------------- 4. a quién mandarle la llamada
create or replace function public.ca_llamadas_destinos(p_evento text)
returns setof uuid
language sql
stable
security definer
set search_path to ''
as $$
  select d.user_id
    from public.centroamericano_llamadas_destino d
    join public.centroamericano_eventos e on e.evento = p_evento
   where d.user_id = e.dueno_id
      or exists (select 1 from public.centroamericano_evento_equipo q where q.evento = e.evento and q.persona_id = d.user_id);
$$;
comment on function public.ca_llamadas_destinos(text) is
  'A quién mandarle una llamada al principal de ese evento: quienes encendieron «Recibir las llamadas» y lo organizan (dueño o equipo). Solo la clave de servicio.';
revoke execute on function public.ca_llamadas_destinos(text) from public, anon, authenticated;
grant execute on function public.ca_llamadas_destinos(text) to service_role;
