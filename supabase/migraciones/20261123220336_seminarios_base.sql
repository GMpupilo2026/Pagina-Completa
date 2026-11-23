-- Los seminarios de arbitraje: la base (etapa 1 de 4).
--
-- El dueño los pidió el 23/11/2026, después de cursar un seminario FIDE en el
-- aula virtual de otra escuela: una plataforma propia para dar SUS seminarios
-- de arbitraje a gente de afuera, con su programa, sus clases (las
-- presentaciones del docente en PDF o, si no trae, las del curso Árbitro
-- Nacional), la grabación de cada clase y, más adelante, la inscripción con
-- comprobante SINPE (etapa 2), las prácticas (etapa 3) y el examen final
-- (etapa 4).
--
-- No es la «sala de seminario» de arbitro.html (migración seminario_arbitraje,
-- tablas seminario_salas / seminario_participantes / …): aquella es una sala
-- en vivo que abre un instructor. Esto es un seminario con fechas, programa y
-- participantes con acceso. Por eso los nombres: `seminarios`,
-- `seminario_clases` y `seminario_inscritos` (seminario_participantes ya
-- existía), y las funciones empiezan con `seminarios_` (en plural).
--
-- Cómo se arma:
--
-- 1. Tres tablas. `seminarios` y `seminario_clases` las escribe administración
--    directamente (no reparten ningún permiso). `seminario_inscritos` es la
--    que da el acceso: sin política de escritura, la escriben
--    seminarios_acceso_dar() / seminarios_acceso_quitar(), que validan, y
--    lleva el trigger de la bitácora (va en VIGILADAS).
-- 2. El acceso a un seminario es una fila de seminario_inscritos, NO una
--    licencia de licencias_herramientas: una licencia es de una herramienta
--    del catálogo, sin fechas de un evento, y su `otorgada_por` vale solo
--    mientras quien la dio tenga la suya. Ver «Los seminarios de arbitraje»
--    en docs/decisiones/permisos-y-roles.md.
-- 3. El participante ve solo los seminarios donde tiene el acceso vigente
--    (`hasta` nulo o desde hoy en adelante, en hora de Costa Rica) y que no
--    están en borrador: interno.seminarios_mios(), el conjunto una vez.
-- 4. Las diapositivas propias van en el bucket privado «seminarios»
--    (<seminario>/<clase>/<versión>/<n>.webp): las ve TODAS quien está en ese
--    seminario (no solo la que se proyecta, como en la clase en vivo); sube y
--    borra solo administración.
-- 5. puede_bajar() dice que sí al material de un curso que usa una clase de un
--    seminario donde la persona está: así el candado del worker deja ver las
--    presentaciones del curso Árbitro Nacional a una cuenta de árbitro
--    inscrita, sin abrirle la Academia.

-- ---------------------------------------------------------------- 1. tablas
create table public.seminarios (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 3 and 160),
  subtitulo text check (subtitulo is null or char_length(subtitulo) <= 300),
  fecha_inicio date not null,
  fecha_fin date not null,
  zona_horaria text not null default 'America/Costa_Rica'
    check (zona_horaria ~ '^[A-Za-z]+(/[A-Za-z0-9_+-]+){0,2}$' and char_length(zona_horaria) <= 64),
  zoom_url text check (zoom_url is null or (zoom_url ~ '^https://' and char_length(zoom_url) <= 500)),
  zoom_detalle text check (zoom_detalle is null or char_length(zoom_detalle) <= 300),
  asistencia text check (asistencia is null or char_length(asistencia) <= 1500),
  estado text not null default 'borrador' check (estado in ('borrador', 'publicado', 'terminado')),
  creado_por uuid references public.profiles(id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (fecha_fin >= fecha_inicio)
);
comment on table public.seminarios is
  'Un seminario de arbitraje (seminario.html#<id>): fechas, zona horaria del programa, Zoom y aviso de asistencia. Lo escribe administración; lo ve quien está en seminario_inscritos con el acceso vigente, si no está en borrador.';
comment on column public.seminarios.zona_horaria is
  'La zona en que están escritas las horas del programa (seminario_clases). La página las enseña también en hora de Costa Rica.';

create table public.seminario_clases (
  id uuid primary key default gen_random_uuid(),
  seminario_id uuid not null references public.seminarios(id) on delete cascade,
  orden smallint not null check (orden between 1 and 99),
  titulo text not null check (char_length(titulo) between 2 and 200),
  dia date not null,
  hora_inicio time not null,
  hora_fin time not null,
  docente text check (docente is null or char_length(docente) <= 120),
  curso text not null default 'arbitro-nacional' check (curso ~ '^[a-z0-9-]{2,60}$'),
  leccion text check (leccion is null or leccion ~ '^[0-9]{2}-[a-z0-9-]{1,200}$'),
  enlaces jsonb not null default '[]'::jsonb
    check (jsonb_typeof(enlaces) = 'array' and jsonb_array_length(enlaces) <= 12),
  grabacion_url text check (grabacion_url is null or (grabacion_url ~ '^https://' and char_length(grabacion_url) <= 500)),
  pdf_carpeta uuid,
  pdf_paginas smallint check (pdf_paginas is null or pdf_paginas between 1 and 200),
  pdf_formato text check (pdf_formato is null or pdf_formato in ('webp', 'jpg')),
  pdf_textos jsonb check (pdf_textos is null or jsonb_typeof(pdf_textos) = 'array'),
  actualizado_en timestamptz not null default now(),
  unique (seminario_id, orden),
  check (hora_fin > hora_inicio),
  check ((pdf_carpeta is null) = (pdf_paginas is null) and (pdf_carpeta is null) = (pdf_formato is null))
);
comment on table public.seminario_clases is
  'Las clases de un seminario: día y horario (en la zona del seminario), docente, el tema del curso del que parte (leccion = el nombre del archivo en cursos/recursos/<curso>/, sin extensión), enlaces, grabación y, si las trae, las diapositivas propias en el bucket «seminarios».';
comment on column public.seminario_clases.leccion is
  'El tema del curso del que parte la clase: el nombre del archivo de cursos/recursos/<curso>/ sin «.pptx» (js/seminario-temas.js). Sin PDF propio, la página enseña esa presentación.';
comment on column public.seminario_clases.pdf_carpeta is
  'La versión de las diapositivas propias: <seminario>/<clase>/<pdf_carpeta>/<n>.<pdf_formato> en el bucket «seminarios». Volver a subir el PDF cambia la carpeta.';
create index seminario_clases_seminario_idx on public.seminario_clases (seminario_id, orden);

create table public.seminario_inscritos (
  seminario_id uuid not null references public.seminarios(id) on delete cascade,
  persona_id uuid not null references public.profiles(id) on delete cascade,
  hasta date,
  nota text check (nota is null or char_length(nota) <= 300),
  otorgado_por uuid references public.profiles(id) on delete set null,
  otorgado_en timestamptz not null default now(),
  primary key (seminario_id, persona_id)
);
comment on table public.seminario_inscritos is
  'Quién tiene acceso a qué seminario y hasta cuándo (hasta nulo = sin fecha de corte; el día cuenta en hora de Costa Rica). Es lo que da el permiso: la escriben solo seminarios_acceso_dar / seminarios_acceso_quitar, y queda en la bitácora.';
create index seminario_inscritos_persona_idx on public.seminario_inscritos (persona_id);

-- ---------------------------------------------------------------- 2. quién ve qué
-- Los seminarios que quien llama puede ver como participante: acceso vigente
-- y el seminario publicado o terminado. El conjunto, una vez.
create or replace function interno.seminarios_mios()
 returns setof uuid
 language sql
 stable security definer
 set search_path to ''
as $function$
  select i.seminario_id
    from public.seminario_inscritos i
    join public.seminarios s on s.id = i.seminario_id and s.estado <> 'borrador'
   where i.persona_id = (select auth.uid())
     and (i.hasta is null or i.hasta >= (now() at time zone 'America/Costa_Rica')::date);
$function$;
-- La usan las políticas (de las tablas y del bucket): authenticated la necesita.
revoke execute on function interno.seminarios_mios() from public, anon;
grant execute on function interno.seminarios_mios() to authenticated;

-- ¿Usa alguna clase de un seminario donde estoy el material de este curso?
-- Para puede_bajar(): el candado del worker de cursos/recursos/<curso>/.
create or replace function interno.seminario_material_mio(p_producto text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(exists (
    select 1 from public.seminario_clases c
     where c.curso = p_producto and c.leccion is not null
       and c.seminario_id in (select interno.seminarios_mios())
  ), false);
$function$;
revoke execute on function interno.seminario_material_mio(text) from public, anon;
grant execute on function interno.seminario_material_mio(text) to authenticated;

create or replace function public.puede_bajar(p_producto text, p_basta_acceso boolean default false)
 returns boolean
 language sql
 stable
 set search_path to 'public'
as $function$
  select coalesce(public.soy_admin(), false)
      or (coalesce(p_basta_acceso, false) and coalesce(public.acceso_vigente(), false))
      or exists (select 1 from public.compras_tienda c
                  where c.profile_id = (select auth.uid()) and c.producto = p_producto)
      or coalesce(interno.material_compartido_conmigo(p_producto), false)
      or coalesce(interno.seminario_material_mio(p_producto), false);
$function$;
revoke execute on function public.puede_bajar(text, boolean) from public, anon;
grant execute on function public.puede_bajar(text, boolean) to authenticated;

-- ---------------------------------------------------------------- 3. RLS
alter table public.seminarios enable row level security;
alter table public.seminario_clases enable row level security;
alter table public.seminario_inscritos enable row level security;
revoke all on public.seminarios, public.seminario_clases, public.seminario_inscritos from public, anon, authenticated;
grant select, insert, update, delete on public.seminarios, public.seminario_clases to authenticated;
grant select on public.seminario_inscritos to authenticated;

create policy seminarios_ver on public.seminarios
  for select to authenticated
  using ((select public.soy_admin()) or id in (select interno.seminarios_mios()));
create policy seminarios_admin_alta on public.seminarios
  for insert to authenticated with check ((select public.soy_admin()));
create policy seminarios_admin_cambio on public.seminarios
  for update to authenticated using ((select public.soy_admin())) with check ((select public.soy_admin()));
create policy seminarios_admin_baja on public.seminarios
  for delete to authenticated using ((select public.soy_admin()));

create policy seminario_clases_ver on public.seminario_clases
  for select to authenticated
  using ((select public.soy_admin()) or seminario_id in (select interno.seminarios_mios()));
create policy seminario_clases_admin_alta on public.seminario_clases
  for insert to authenticated with check ((select public.soy_admin()));
create policy seminario_clases_admin_cambio on public.seminario_clases
  for update to authenticated using ((select public.soy_admin())) with check ((select public.soy_admin()));
create policy seminario_clases_admin_baja on public.seminario_clases
  for delete to authenticated using ((select public.soy_admin()));

-- La propia fila (para saber hasta cuándo) y, administración, todas.
create policy seminario_inscritos_ver on public.seminario_inscritos
  for select to authenticated
  using (persona_id = (select auth.uid()) or (select public.soy_admin()));

create trigger auditar after insert or update or delete on public.seminario_inscritos
  for each row execute function interno.auditar();

-- La fecha del último cambio, para la pantalla de administración.
create or replace function interno.seminarios_tocar()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  new.actualizado_en := now();
  return new;
end;
$function$;
revoke execute on function interno.seminarios_tocar() from public, anon, authenticated;
create trigger tocar before update on public.seminarios
  for each row execute function interno.seminarios_tocar();
create trigger tocar before update on public.seminario_clases
  for each row execute function interno.seminarios_tocar();

-- ---------------------------------------------------------------- 4. dar y quitar el acceso
-- Solo administración. Si ya estaba, le cambia la fecha de corte y la nota.
-- Vuelve a LEER la fila: lo que devuelve es lo que quedó.
create or replace function public.seminarios_acceso_dar(
  p_seminario uuid, p_persona uuid, p_hasta date default null, p_nota text default null)
 returns public.seminario_inscritos
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.seminario_inscritos;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración da acceso a un seminario.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.seminarios s where s.id = p_seminario) then
    raise exception 'Ese seminario no existe.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_persona) then
    raise exception 'No se encontró esa cuenta.' using errcode = 'P0002';
  end if;
  if p_nota is not null and char_length(p_nota) > 300 then
    raise exception 'La nota es de 300 letras como mucho.' using errcode = '22023';
  end if;
  insert into public.seminario_inscritos (seminario_id, persona_id, hasta, nota, otorgado_por)
  values (p_seminario, p_persona, p_hasta, nullif(trim(p_nota), ''), (select auth.uid()))
  on conflict (seminario_id, persona_id) do update
    set hasta = excluded.hasta, nota = excluded.nota,
        otorgado_por = excluded.otorgado_por, otorgado_en = now();
  select * into v from public.seminario_inscritos i
   where i.seminario_id = p_seminario and i.persona_id = p_persona;
  return v;
end;
$function$;
revoke execute on function public.seminarios_acceso_dar(uuid, uuid, date, text) from public, anon;
grant execute on function public.seminarios_acceso_dar(uuid, uuid, date, text) to authenticated;

create or replace function public.seminarios_acceso_quitar(p_seminario uuid, p_persona uuid)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración quita el acceso a un seminario.' using errcode = '42501';
  end if;
  delete from public.seminario_inscritos i where i.seminario_id = p_seminario and i.persona_id = p_persona;
  return found;
end;
$function$;
revoke execute on function public.seminarios_acceso_quitar(uuid, uuid) from public, anon;
grant execute on function public.seminarios_acceso_quitar(uuid, uuid) to authenticated;

-- Los participantes de un seminario con su nombre, su usuario y su rol: solo
-- administración. El usuario sale del correo (sin el dominio de los alumnos
-- sin correo, que es lo que se escribe al entrar).
create or replace function public.seminarios_inscritos_de(p_seminario uuid)
 returns table (persona_id uuid, nombre text, usuario text, rol text, hasta date, nota text,
                otorgado_en timestamptz, vigente boolean)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración ve los participantes de un seminario.' using errcode = '42501';
  end if;
  return query
    select i.persona_id, p.full_name, replace(coalesce(p.email, ''), '@alumno.ajedrez-integral.com', ''),
           p.role, i.hasta, i.nota, i.otorgado_en,
           (i.hasta is null or i.hasta >= (now() at time zone 'America/Costa_Rica')::date)
      from public.seminario_inscritos i
      join public.profiles p on p.id = i.persona_id
     where i.seminario_id = p_seminario
     order by p.full_name;
end;
$function$;
revoke execute on function public.seminarios_inscritos_de(uuid) from public, anon;
grant execute on function public.seminarios_inscritos_de(uuid) to authenticated;

-- ---------------------------------------------------------------- 5. el bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seminarios', 'seminarios', false, 3145728, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- Todas las diapositivas de un seminario, para quien está en él.
create policy seminarios_diapositivas_ver on storage.objects
  for select to authenticated
  using (bucket_id = 'seminarios'
         and ((select public.soy_admin())
              or (storage.foldername(name))[1] in (select s::text from interno.seminarios_mios() s)));
create policy seminarios_diapositivas_subir on storage.objects
  for insert to authenticated
  with check (bucket_id = 'seminarios' and (select public.soy_admin()));
create policy seminarios_diapositivas_borrar on storage.objects
  for delete to authenticated
  using (bucket_id = 'seminarios' and (select public.soy_admin()));
