-- Dos cosas para la organización del Metropolitano 2026 (26/11/2026):
--
-- 1. Adjuntos en cada tarea de la checklist: una foto, un PDF, un Word o un
--    Excel (la cotización, el contrato firmado, la foto de la sala). Viven en
--    el bucket PRIVADO «metropolitano-organizacion», en
--    <tarea>/<id al azar>/<nombre>, y cada uno tiene su fila en
--    metropolitano_tareas_adjuntos (quién lo subió y cuándo). Los ve y los sube
--    el equipo; los borra quien lo subió o quien coordina. La fila la escriben
--    funciones que validan la ruta; el historial de la tarea lo anota.
--
-- 2. metropolitano_org_inscritos(): cuántos jugadores van en cada torneo, para
--    que el equipo vea en la checklist si ya se cubren los premios. Solo
--    números, sin un solo nombre: la lista de inscritos sigue siendo de
--    administración (trae documentos, correos y teléfonos).
--
-- Ver «Adjuntos de las tareas y los inscritos que cubren los premios» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. adjuntos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('metropolitano-organizacion', 'metropolitano-organizacion', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create policy metropolitano_org_archivos_ver on storage.objects
  for select to authenticated
  using (bucket_id = 'metropolitano-organizacion' and (select interno.metropolitano_en_equipo()));
create policy metropolitano_org_archivos_subir on storage.objects
  for insert to authenticated
  with check (bucket_id = 'metropolitano-organizacion' and (select interno.metropolitano_en_equipo())
              and exists (select 1 from public.metropolitano_tareas t where t.id = (storage.foldername(name))[1]));
-- Borrar el archivo: quien lo subió o quien coordina (la fila ya se borró
-- con metropolitano_adjunto_quitar, que mira lo mismo).
create policy metropolitano_org_archivos_borrar on storage.objects
  for delete to authenticated
  using (bucket_id = 'metropolitano-organizacion' and (select interno.metropolitano_en_equipo())
         and (owner_id = (select auth.uid())::text or (select interno.metropolitano_coordina())));

alter table public.metropolitano_tareas_historial drop constraint metropolitano_tareas_historial_accion_check;
alter table public.metropolitano_tareas_historial add constraint metropolitano_tareas_historial_accion_check
  check (accion in ('creo', 'marco', 'desmarco', 'asigno', 'solto', 'tomo', 'nota', 'edito', 'archivo', 'reactivo', 'externo', 'adjunto', 'quito_adjunto'));

create table public.metropolitano_tareas_adjuntos (
  id         bigint generated always as identity primary key,
  tarea_id   text not null references public.metropolitano_tareas(id) on delete cascade,
  ruta       text not null unique check (ruta ~ '^[a-z0-9][a-z0-9-]{1,59}/[A-Za-z0-9-]{8,40}/[A-Za-z0-9._-]{1,80}$'),
  nombre     text not null check (char_length(nombre) between 1 and 120),
  bytes      integer check (bytes is null or bytes between 0 and 10485760),
  subido_por uuid references public.profiles(id) on delete set null,
  subido_en  timestamptz not null default now()
);
create index metropolitano_adjuntos_tarea on public.metropolitano_tareas_adjuntos (tarea_id);
comment on table public.metropolitano_tareas_adjuntos is
  'Los archivos de cada tarea de la organización del Metropolitano 2026 (bucket metropolitano-organizacion). Lo lee el equipo; lo escriben metropolitano_adjunto_agregar / _quitar.';
alter table public.metropolitano_tareas_adjuntos enable row level security;
revoke all on public.metropolitano_tareas_adjuntos from anon, authenticated;
grant select on public.metropolitano_tareas_adjuntos to authenticated;
-- Una tabla chica (unos cientos de archivos como mucho) y la condición no
-- depende de la fila: se evalúa una vez.
create policy metropolitano_adjuntos_ver on public.metropolitano_tareas_adjuntos
  for select to authenticated using ((select interno.metropolitano_en_equipo()));

-- Anotar un archivo ya subido. La ruta tiene que ser de esa tarea y existir
-- en el bucket (subido por quien llama): no se anota lo que no está.
create function public.metropolitano_adjunto_agregar(p_tarea text, p_ruta text, p_bytes integer default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_nombre text := split_part(p_ruta, '/', 3);
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo el equipo del Metropolitano adjunta archivos.';
  end if;
  if split_part(p_ruta, '/', 1) is distinct from p_tarea
     or not exists (select 1 from public.metropolitano_tareas where id = p_tarea) then
    raise exception 'Ese archivo no es de esta tarea.';
  end if;
  if not exists (select 1 from storage.objects o
                  where o.bucket_id = 'metropolitano-organizacion' and o.name = p_ruta
                    and o.owner_id = auth.uid()::text) then
    raise exception 'El archivo no terminó de subirse. Prueba otra vez.';
  end if;
  insert into public.metropolitano_tareas_adjuntos (tarea_id, ruta, nombre, bytes, subido_por)
  values (p_tarea, p_ruta, v_nombre, p_bytes, auth.uid())
  returning id into v_id;
  insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
  values (p_tarea, auth.uid(), 'adjunto', v_nombre);
  return v_id;
end;
$$;
revoke execute on function public.metropolitano_adjunto_agregar(text, text, integer) from public, anon;
grant execute on function public.metropolitano_adjunto_agregar(text, text, integer) to authenticated;

-- Quitar la fila de un archivo (quien lo subió o quien coordina). Devuelve la
-- ruta, para que la página borre el archivo del bucket.
create function public.metropolitano_adjunto_quitar(p_id bigint)
returns text language plpgsql security definer set search_path = public as $$
declare
  v record;
begin
  select * into v from public.metropolitano_tareas_adjuntos where id = p_id;
  if not found then raise exception 'Ese archivo ya no está.'; end if;
  if not coalesce((select interno.metropolitano_en_equipo())
                  and (v.subido_por = auth.uid() or (select interno.metropolitano_coordina())), false) then
    raise exception 'Solo quien subió el archivo o quien coordina lo puede quitar.';
  end if;
  delete from public.metropolitano_tareas_adjuntos where id = p_id;
  insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
  values (v.tarea_id, auth.uid(), 'quito_adjunto', v.nombre);
  return v.ruta;
end;
$$;
revoke execute on function public.metropolitano_adjunto_quitar(bigint) from public, anon;
grant execute on function public.metropolitano_adjunto_quitar(bigint) to authenticated;

-- ---------------------------------------------------------------- 2. inscritos
-- Por torneo: los jugadores activos, los que pagan (no los GM, IM ni WGM, que
-- juegan gratis) y, de esos, con el pago ya verificado.
create function public.metropolitano_org_inscritos()
returns table (torneo text, jugadores integer, pagan integer, verificados integer)
language sql stable security definer set search_path = public as $$
  select t.torneo,
         count(i.*)::int,
         count(i.*) filter (where coalesce(upper(i.titulo), '') not in ('GM', 'IM', 'WGM'))::int,
         count(i.*) filter (where coalesce(upper(i.titulo), '') not in ('GM', 'IM', 'WGM') and i.pago_estado = 'verificado')::int
    from unnest(array['A', 'B', 'U14', 'BLITZ']) as t(torneo)
    left join public.metropolitano_inscripciones i
      on i.estado = 'activa' and i.rol = 'jugador' and t.torneo = any(i.torneos)
   where coalesce((select interno.metropolitano_en_equipo()), false)
   group by t.torneo;
$$;
revoke execute on function public.metropolitano_org_inscritos() from public, anon;
grant execute on function public.metropolitano_org_inscritos() to authenticated;
