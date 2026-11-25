-- «Mis partidas»: las partidas de torneo de cada alumno que carga la academia
-- (transcritas de las planillas), para que las analice y las comparta con su
-- profesor.
--
-- - Las carga la academia (no hay política de escritura: ni el alumno ni su
--   profesor insertan, cambian o borran una fila; se cargan con la clave de
--   servicio, ver .claude/skills/planillas-a-pgn/SKILL.md). `origen` dice de
--   qué mesa de qué torneo salió, y con (alumno_id, origen) único una partida
--   no se carga dos veces.
-- - El análisis NO vive acá: es un estudio de «Mis estudios» (public.estudios),
--   con sus variantes, comentarios y el motor. `partida_alumno_analizar` lo
--   crea la primera vez con la partida como capítulo y deja el enlace en
--   `estudio_id`; llamarla otra vez devuelve el mismo. Compartirlo es el
--   `compartido` del estudio, que ya tiene su RLS.
-- - La lista la ven el alumno, sus profesores, quien lo supervisa y
--   administración (son partidas de un torneo, ya publicadas en su página).
--   El análisis, solo si el alumno lo compartió: lo decide la RLS de estudios.
-- Ver «Mis partidas» en docs/decisiones/entrenamiento.md.
create table public.partidas_alumno (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.profiles(id) on delete cascade,
  torneo text not null check (char_length(btrim(torneo)) between 1 and 150),
  fecha date not null,
  ronda smallint check (ronda is null or ronda between 1 and 99),
  mesa smallint check (mesa is null or mesa between 1 and 9999),
  color text not null check (color in ('w', 'b')),
  blancas text not null check (char_length(blancas) between 1 and 120),
  negras text not null check (char_length(negras) between 1 and 120),
  resultado text not null check (resultado in ('1-0', '0-1', '1/2-1/2', '*')),
  pgn text not null check (char_length(pgn) between 1 and 20000),
  -- lo que conviene saber de la transcripción («la planilla no se leyó con seguridad»…)
  nota text check (nota is null or char_length(nota) <= 300),
  origen text not null check (char_length(origen) between 1 and 120),
  estudio_id uuid references public.estudios(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (alumno_id, origen)
);
create index partidas_alumno_alumno_fecha on public.partidas_alumno (alumno_id, fecha desc, ronda);
create index partidas_alumno_estudio on public.partidas_alumno (estudio_id) where estudio_id is not null;

alter table public.partidas_alumno enable row level security;

create policy partidas_alumno_lee on public.partidas_alumno for select to authenticated
  using (alumno_id = (select auth.uid())
         or alumno_id in (select interno.alumnos_de((select auth.uid())))
         or (select public.soy_admin())
         or ((select public.soy_supervisor()) and alumno_id in (select interno.supervisados_por_mi())));

revoke all on public.partidas_alumno from anon, authenticated;
grant select on public.partidas_alumno to authenticated;

-- «Analizar»: el estudio de esta partida, creado la primera vez.
create or replace function public.partida_alumno_analizar(p_partida uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  yo uuid := auth.uid();
  p public.partidas_alumno;
  rival text;
  e uuid;
begin
  if yo is null then
    raise exception 'Hay que iniciar sesión.' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.partidas_alumno where id = p_partida and alumno_id = yo for update;
  if not found then
    raise exception 'Esa partida no está en tus partidas.' using errcode = 'insufficient_privilege';
  end if;
  if p.estudio_id is not null then
    return p.estudio_id;
  end if;
  -- Como todo lo que escribe un alumno: con el acceso vencido, no escribe.
  if not coalesce(public.acceso_vigente(), false) then
    raise exception 'Tu acceso a la Academia no está al día.' using errcode = 'insufficient_privilege';
  end if;
  rival := case when p.color = 'w' then p.negras else p.blancas end;
  insert into public.estudios (alumno_id, titulo, descripcion, capitulos)
  values (yo,
          left(coalesce('Ronda ' || p.ronda || ' · ', '') || 'contra ' || rival, 100),
          left(p.torneo, 1000),
          jsonb_build_array(jsonb_build_object('titulo', 'Mi partida', 'orientacion', p.color, 'pgn', p.pgn)))
  returning id into e;
  update public.partidas_alumno set estudio_id = e where id = p.id;
  return e;
end $$;
revoke execute on function public.partida_alumno_analizar(uuid) from public, anon;
grant execute on function public.partida_alumno_analizar(uuid) to authenticated;
