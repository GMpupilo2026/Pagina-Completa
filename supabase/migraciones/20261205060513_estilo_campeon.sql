-- «¿Qué campeón mundial juega como tú?» dentro de la Academia
-- (entreno/campeon.html): el test de 30 preguntas de js/estilo-campeones.js,
-- guardado para que el profe vea qué le tocó a cada alumno (Informes, tema
-- «🏆 Campeón mundial de cada uno»).
--
-- Una fila por vez que lo hace. Se guarda lo que contestó (un índice de
-- respuesta, 0 a 3, por pregunta) y la versión del banco, no el campeón: el
-- campeón se calcula de las respuestas con la regla de su versión, como la
-- prueba de estilo (ver «Lo que se deriva de otras filas no se guarda»).
--
-- - La escribe el alumno, y solo para sí. La ven él, quien le da clase, quien
--   lo supervisa y administración, igual que estilo_pruebas. No se cambia;
--   el alumno puede borrar las suyas.
-- - La hora la pone la base.
-- - El test público (estilo-campeon.html) no guarda nada: no tiene cuenta.
-- Ver «¿Qué campeón mundial juega como tú?» en docs/decisiones/entrenamiento.md.

create table public.estilo_campeon (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.profiles(id) on delete cascade,
  version smallint not null check (version between 1 and 100),
  respuestas jsonb not null check (jsonb_typeof(respuestas) = 'array' and jsonb_array_length(respuestas) between 1 and 60
                                   and pg_column_size(respuestas) <= 4096),
  created_at timestamptz not null default now()
);

create index estilo_campeon_alumno on public.estilo_campeon (alumno_id, created_at desc);

alter table public.estilo_campeon enable row level security;

create policy estilo_campeon_select on public.estilo_campeon for select to authenticated
  using (alumno_id = (select auth.uid())
         or (select mp.is_admin from public.my_profile() mp)
         or alumno_id in (select interno.alumnos_de((select auth.uid())))
         or ((select public.soy_supervisor()) and alumno_id in (select interno.supervisados_por_mi())));
create policy estilo_campeon_insert on public.estilo_campeon for insert to authenticated
  with check (alumno_id = (select auth.uid()));
create policy estilo_campeon_delete on public.estilo_campeon for delete to authenticated
  using (alumno_id = (select auth.uid()));

-- La hora es la de la base, siempre.
create or replace function interno.estilo_campeon_al_guardar()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  new.created_at := now();
  return new;
end $$;
revoke execute on function interno.estilo_campeon_al_guardar() from public, anon, authenticated;
create trigger estilo_campeon_al_guardar before insert on public.estilo_campeon
  for each row execute function interno.estilo_campeon_al_guardar();

revoke all on public.estilo_campeon from anon;
revoke truncate, references, trigger, update on public.estilo_campeon from authenticated;
grant select, insert, delete on public.estilo_campeon to authenticated;
