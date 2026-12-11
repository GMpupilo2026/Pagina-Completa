-- Pareo para DGT («Transmitir sin LiveChess», pareo-dgt.html): los pareos y
-- los resultados de un torneo, publicados para las familias y para la
-- pantalla de la entrada en otra computadora.
--
-- Pedido del dueño (10/12/2026), octava tanda de la transmisión del
-- Metropolitano:
--   - «Sigue a tu jugador»: una página pública (transmision-dgt.html?e=…)
--     donde una familia busca a su jugador y ve su mesa de esta ronda, contra
--     quién juega, cuándo empieza, sus resultados y el enlace a Lichess.
--   - La pantalla de la entrada desde otra computadora
--     (transmision-dgt.html?e=…&pantalla=entrada): el televisor de la entrada
--     ya no depende de un cable desde la computadora de los tableros.
--
-- 1. pareo_dgt_publico: una fila por torneo publicado, con un nombre al azar
--    (slug) que va en el enlace y en el QR. Lo que lleva (datos) es lo mismo
--    que ya es público en chess-results y en Lichess: las categorías, cada
--    ronda con su hora, sus mesas (nombre, Elo y puntos de cada jugador y el
--    resultado oficial) y el enlace a la ronda de Lichess. Ni jugadas ni
--    nada de la Academia. Hasta 2 MB.
-- 2. Lo LEE cualquiera, también sin cuenta (anon): es para el público.
--    Solo su dueño lo escribe y lo borra (dueno_id = (select auth.uid())).
-- 3. actualizado lo pone la base (el mismo trigger que el respaldo,
--    interno.pareo_dgt_respaldo_hora(): solo pone now()).
-- 4. No reparte permisos, accesos ni dinero: no lleva auditoría. No va en
--    Realtime (la página pregunta cada 30 s). No crece por persona ni por
--    jugada: una fila por torneo.

create table if not exists public.pareo_dgt_publico (
    slug        text primary key check (slug ~ '^[a-z0-9]{10,40}$'),
    dueno_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
    datos       jsonb not null check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 2000000),
    actualizado timestamptz not null default now()
);

create index if not exists pareo_dgt_publico_dueno_idx on public.pareo_dgt_publico (dueno_id);

comment on table public.pareo_dgt_publico is
  'Los pareos y resultados oficiales de un torneo de «Transmitir sin LiveChess» (pareo-dgt.html), para la página pública transmision-dgt.html (familias y pantalla de la entrada). Lo lee cualquiera; solo su dueño lo escribe.';
comment on column public.pareo_dgt_publico.slug is
  'El nombre al azar que va en el enlace y en el código QR (transmision-dgt.html?e=<slug>).';
comment on column public.pareo_dgt_publico.datos is
  '{ titulo, categorias: [{ tnr, nombre, rondas: [{ ronda, inicio, lichess, mesas: [{ mesa, blancas, negras, sinRival, resultado }] }] }] }: lo mismo que ya es público en chess-results y en Lichess.';

alter table public.pareo_dgt_publico enable row level security;

create policy pareo_dgt_publico_ver on public.pareo_dgt_publico for select to anon, authenticated
  using (true);
create policy pareo_dgt_publico_agregar on public.pareo_dgt_publico for insert to authenticated
  with check (dueno_id = (select auth.uid()));
create policy pareo_dgt_publico_cambiar on public.pareo_dgt_publico for update to authenticated
  using (dueno_id = (select auth.uid())) with check (dueno_id = (select auth.uid()));
create policy pareo_dgt_publico_borrar on public.pareo_dgt_publico for delete to authenticated
  using (dueno_id = (select auth.uid()));

revoke all on public.pareo_dgt_publico from anon, public;
revoke truncate, references, trigger on public.pareo_dgt_publico from authenticated;
grant select on public.pareo_dgt_publico to anon;
grant select, insert, update, delete on public.pareo_dgt_publico to authenticated;

create trigger pareo_dgt_publico_hora before insert or update on public.pareo_dgt_publico
  for each row execute function interno.pareo_dgt_respaldo_hora();
