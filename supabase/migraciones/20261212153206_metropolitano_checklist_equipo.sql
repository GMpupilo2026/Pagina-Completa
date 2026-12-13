create table public.metropolitano_equipo_checklist (
  id          bigint generated always as identity primary key,
  nombre      text not null check (char_length(btrim(nombre)) between 1 and 80),
  cantidad    text check (cantidad is null or char_length(btrim(cantidad)) between 1 and 40),
  listo       boolean not null default false,
  orden       integer not null default 0,
  editado     timestamptz not null default now(),
  editado_por uuid references public.profiles(id) on delete set null
);
comment on table public.metropolitano_equipo_checklist is
  'Lo que lleva el equipo organizador al Metropolitano 2026, con su cantidad y si ya está listo. Lo escribe el equipo (metropolitano_en_equipo), con políticas.';
alter table public.metropolitano_equipo_checklist enable row level security;
revoke all on public.metropolitano_equipo_checklist from public, anon, authenticated;
grant select, insert, update, delete on public.metropolitano_equipo_checklist to authenticated;
grant usage on sequence public.metropolitano_equipo_checklist_id_seq to authenticated;

-- El permiso no depende de la fila: se pregunta una vez por consulta.
create policy metropolitano_equipo_checklist_ver on public.metropolitano_equipo_checklist
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
create policy metropolitano_equipo_checklist_agregar on public.metropolitano_equipo_checklist
  for insert to authenticated with check ((select interno.metropolitano_en_equipo()));
create policy metropolitano_equipo_checklist_cambiar on public.metropolitano_equipo_checklist
  for update to authenticated using ((select interno.metropolitano_en_equipo()))
  with check ((select interno.metropolitano_en_equipo()));
create policy metropolitano_equipo_checklist_quitar on public.metropolitano_equipo_checklist
  for delete to authenticated using ((select interno.metropolitano_en_equipo()));

-- El mismo sello que usan los materiales: solo pide las columnas editado y editado_por.
create trigger sellar before insert or update on public.metropolitano_equipo_checklist
  for each row execute function interno.metropolitano_material_sellar();

insert into public.metropolitano_equipo_checklist (nombre, cantidad, orden) values
  ('Impresora', null, 10),
  ('Tinta', null, 20),
  ('Hojas', null, 30),
  ('Tabletas', '4', 40),
  ('Celulares', '17', 50),
  ('Parales de piezas grandes', null, 60),
  ('Caja de lapiceros', null, 70),
  ('Planillas', null, 80),
  ('Internet', null, 90),
  ('Grapadoras', null, 100),
  ('Grapas', null, 110);
