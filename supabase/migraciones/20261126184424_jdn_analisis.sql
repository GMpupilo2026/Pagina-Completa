-- «Proyección JDN por comité» (jdn-proyeccion.html): los análisis que va
-- anotando quien estudia a los rivales como entrenador. Cada uno con un
-- título y su texto, y opcionalmente de qué comité, categoría, rama o
-- jugador (su cédula) trata. Cada fila la ve, la cambia y la borra solo quien
-- la escribió, y solo con la licencia jdn-proyeccion, igual que
-- jdn_equipos_plan. Ver «Los análisis del entrenador» en
-- docs/decisiones/juegos-y-torneos.md.
create table public.jdn_analisis (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 150),
  texto text not null default '' check (char_length(texto) <= 20000),
  comite text check (char_length(comite) between 1 and 80),
  categoria text check (categoria in ('U-12', 'U-16', 'U-20')),
  rama text check (rama in ('abierta', 'femenina')),
  identificacion text check (char_length(identificacion) between 1 and 20),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
comment on table public.jdn_analisis is
  'Análisis del entrenador en la proyección JDN (jdn-proyeccion.html): título, texto y de qué comité, categoría, rama o jugador trata. Cada fila la ve y la cambia solo quien la escribió, con la licencia jdn-proyeccion.';
create index jdn_analisis_owner on public.jdn_analisis (owner_id, actualizado desc);

alter table public.jdn_analisis enable row level security;
revoke all on public.jdn_analisis from anon;
grant select, insert, update, delete on public.jdn_analisis to authenticated;
-- Los privilegios por defecto dan también TRUNCATE (que se salta la RLS),
-- REFERENCES y TRIGGER: fuera.
revoke truncate, references, trigger on public.jdn_analisis from authenticated;

create policy jdn_analisis_propio on public.jdn_analisis
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.tengo_herramienta('jdn-proyeccion')))
  with check (owner_id = (select auth.uid()) and (select public.tengo_herramienta('jdn-proyeccion')));

-- La fecha de cambio la pone la base, no el navegador.
create or replace function interno.jdn_analisis_tocar()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  new.actualizado := now();
  new.creado := old.creado;
  new.owner_id := old.owner_id;
  return new;
end;
$function$;
revoke execute on function interno.jdn_analisis_tocar() from public, anon, authenticated;
create trigger tocar before update on public.jdn_analisis
  for each row execute function interno.jdn_analisis_tocar();
