-- Fair Play del Metropolitano 2026, etapa 1: el control de un jugador y el aviso a su responsable.
-- Lo pidió el dueño el 13/12: cuando se elige a un jugador para control, el encargado de Fair Play puede
-- mandarle un WhatsApp a la persona responsable (la de la emergencia, o la de un menor de edad).
-- El Fair Play del Centroamericano (centroamericano_fp_*) es el modelo; aquí va solo lo de la etapa 1:
-- los enlaces de los encargados (sin cuenta), los controles marcados y el número de emergencia que
-- solo el encargado con su enlace recibe, y solo del jugador marcado.
-- Ver «Fair Play del Metropolitano, etapa 1» en docs/decisiones/juegos-y-torneos.md.

-- ---------------------------------------------------------------- 1. los enlaces de los encargados
-- Como centroamericano_fp_enlaces: el token al azar, el nombre, cuándo vence y si se apagó. Sin cuenta: el token
-- lo valida la Edge Function metropolitano-fair-play. Lo crea y lo apaga quien administra (soy_admin()).
create table public.metropolitano_fp_enlaces (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  vence timestamptz not null,
  revocada boolean not null default false,
  creada_por uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  creada timestamptz not null default now(),
  ultimo_uso timestamptz
);
comment on table public.metropolitano_fp_enlaces is
  'El enlace (QR) de un encargado de Fair Play del Metropolitano 2026: su token al azar, su nombre, cuándo vence y si se apagó. Sin cuenta: el token lo valida la Edge Function metropolitano-fair-play. Lo crea y lo apaga quien administra.';
alter table public.metropolitano_fp_enlaces enable row level security;
revoke all on public.metropolitano_fp_enlaces from public, anon, authenticated;
grant select on public.metropolitano_fp_enlaces to authenticated;
grant insert (nombre, vence) on public.metropolitano_fp_enlaces to authenticated;
grant update (nombre, vence, revocada) on public.metropolitano_fp_enlaces to authenticated;
create policy metropolitano_fp_enlaces_ver on public.metropolitano_fp_enlaces
  for select to authenticated using ((select public.soy_admin()));
create policy metropolitano_fp_enlaces_crear on public.metropolitano_fp_enlaces
  for insert to authenticated with check (creada_por = (select auth.uid()) and (select public.soy_admin()));
create policy metropolitano_fp_enlaces_cambiar on public.metropolitano_fp_enlaces
  for update to authenticated using ((select public.soy_admin())) with check ((select public.soy_admin()));
create index metropolitano_fp_enlaces_creada_por_idx on public.metropolitano_fp_enlaces (creada_por);
create trigger auditar after insert or update or delete on public.metropolitano_fp_enlaces
  for each row execute function interno.auditar('nombre', 'vence', 'revocada');

-- ---------------------------------------------------------------- 2. los controles marcados
-- Un jugador marcado para control. Solo un control pendiente por inscripción (índice único parcial).
-- Nadie escribe la tabla directo: la marcan y la cierran funciones que validan.
create table public.metropolitano_fp_controles (
  id uuid primary key default gen_random_uuid(),
  inscripcion_id uuid not null references public.metropolitano_inscripciones(id),
  torneo text not null check (length(torneo) between 1 and 40),
  motivo text not null check (length(btrim(motivo)) between 1 and 300),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'contactado', 'anulado')),
  marcado_por uuid default auth.uid() references public.profiles(id) on delete set null,
  marcado timestamptz not null default now(),
  enlace_id uuid references public.metropolitano_fp_enlaces(id) on delete set null,
  contactado timestamptz,
  contactado_por text check (length(contactado_por) <= 120),
  nota text not null default '' check (length(nota) <= 500),
  anulado_motivo text check (length(anulado_motivo) <= 300)
);
comment on table public.metropolitano_fp_controles is
  'Un jugador del Metropolitano 2026 marcado para control de Fair Play, y si su responsable ya fue avisada. Lo escriben solo metropolitano_fp_marcar, metropolitano_fp_anular y metropolitano_fp_contactado.';
create unique index metropolitano_fp_controles_uno_pendiente on public.metropolitano_fp_controles (inscripcion_id) where estado = 'pendiente';
create index metropolitano_fp_controles_inscripcion_idx on public.metropolitano_fp_controles (inscripcion_id);
create index metropolitano_fp_controles_marcado_por_idx on public.metropolitano_fp_controles (marcado_por);
create index metropolitano_fp_controles_enlace_idx on public.metropolitano_fp_controles (enlace_id);
alter table public.metropolitano_fp_controles enable row level security;
revoke all on public.metropolitano_fp_controles from public, anon, authenticated;
grant select on public.metropolitano_fp_controles to authenticated;
create policy metropolitano_fp_controles_ver on public.metropolitano_fp_controles
  for select to authenticated using ((select public.soy_admin()));
create trigger auditar after insert or update or delete on public.metropolitano_fp_controles
  for each row execute function interno.auditar('estado', 'motivo', 'contactado', 'anulado_motivo');

-- ---------------------------------------------------------------- 3. marcar, anular y cerrar
-- Marcar a un jugador para control: quien administra, con un motivo escrito. Devuelve el control.
create function public.metropolitano_fp_marcar(p_inscripcion uuid, p_torneo text, p_motivo text)
returns public.metropolitano_fp_controles
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.metropolitano_fp_controles;
  v_torneos text[];
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo quien administra marca jugadores para control de Fair Play' using errcode = '42501';
  end if;
  select torneos into v_torneos from public.metropolitano_inscripciones
   where id = p_inscripcion and estado <> 'anulada';
  if not found then
    raise exception 'No existe esa inscripción, o está anulada' using errcode = 'P0002';
  end if;
  if not (p_torneo = any (v_torneos)) then
    raise exception 'Ese jugador no juega % en el Metropolitano', p_torneo using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Hace falta el motivo del control' using errcode = '22023';
  end if;
  insert into public.metropolitano_fp_controles (inscripcion_id, torneo, motivo)
  values (p_inscripcion, p_torneo, btrim(p_motivo))
  returning * into v;
  return v;
end;
$$;
revoke execute on function public.metropolitano_fp_marcar(uuid, text, text) from public, anon;
grant execute on function public.metropolitano_fp_marcar(uuid, text, text) to authenticated;

-- Anular un control marcado por error (queda en la bitácora con el motivo).
create function public.metropolitano_fp_anular(p_id uuid, p_motivo text)
returns public.metropolitano_fp_controles
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.metropolitano_fp_controles;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo quien administra anula controles' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Hace falta el motivo para anular el control' using errcode = '22023';
  end if;
  update public.metropolitano_fp_controles
     set estado = 'anulado', anulado_motivo = btrim(p_motivo)
   where id = p_id and estado = 'pendiente'
  returning * into v;
  if not found then
    raise exception 'Ese control ya no está pendiente' using errcode = 'P0002';
  end if;
  return v;
end;
$$;
revoke execute on function public.metropolitano_fp_anular(uuid, text) from public, anon;
grant execute on function public.metropolitano_fp_anular(uuid, text) to authenticated;

-- Lo llama SOLO la Edge Function (clave de servicio), cuando el encargado confirma que avisó a la persona.
create function public.metropolitano_fp_contactado(p_id uuid, p_quien text, p_nota text)
returns public.metropolitano_fp_controles
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.metropolitano_fp_controles;
begin
  update public.metropolitano_fp_controles
     set estado = 'contactado', contactado = now(),
         contactado_por = left(btrim(coalesce(p_quien, '')), 120),
         nota = left(btrim(coalesce(p_nota, '')), 500)
   where id = p_id and estado = 'pendiente'
  returning * into v;
  if not found then
    raise exception 'Ese control ya no está pendiente' using errcode = 'P0002';
  end if;
  return v;
end;
$$;
revoke execute on function public.metropolitano_fp_contactado(uuid, text, text) from public, anon, authenticated;
grant execute on function public.metropolitano_fp_contactado(uuid, text, text) to service_role;

-- ---------------------------------------------------------------- 4. el enlace del encargado
-- Lo llama la Edge Function con la clave de servicio, después de validar el token: los controles pendientes
-- con los datos de contacto. Solo pendientes: un jugador ya avisado o anulado no vuelve a aparecer.
create function public.metropolitano_fp_pendientes()
returns table (
  control_id uuid,
  torneo text,
  motivo text,
  marcado timestamptz,
  jugador text,
  fide_id text,
  menor boolean,
  emergencia jsonb,
  responsable jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.torneo, c.motivo, c.marcado,
         i.apellidos || ', ' || i.nombre,
         i.fide_id,
         (i.responsable is not null),
         i.emergencia,
         i.responsable
    from public.metropolitano_fp_controles c
    join public.metropolitano_inscripciones i on i.id = c.inscripcion_id
   where c.estado = 'pendiente'
     and i.estado <> 'anulada'
   order by c.marcado;
$$;
revoke execute on function public.metropolitano_fp_pendientes() from public, anon, authenticated;
grant execute on function public.metropolitano_fp_pendientes() to service_role;
