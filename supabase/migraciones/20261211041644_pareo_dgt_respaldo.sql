-- Pareo para DGT («Transmitir sin LiveChess», pareo-dgt.html): el respaldo
-- automático en la nube.
--
-- Pedido del dueño (10/12/2026), para el Metropolitano: que la copia para
-- pasar la transmisión a otra computadora se guarde sola cada pocos minutos,
-- sin tener que bajar el .json. Si la computadora de los tableros se daña,
-- otra entra con la misma cuenta y la trae con un botón.
--
-- 1. pareo_dgt_respaldo: UNA fila por cuenta (la última copia; la de antes
--    no sirve de nada). La copia es lo mismo que el .json de «Bajar la copia
--    para otra computadora»: las categorías, sus rondas en Lichess, los
--    tableros con su mesa, las partidas y los avisos al reloj. La clave de
--    Lichess NO va (vive aparte en el navegador). Hasta 8 MB.
-- 2. Cada cuenta ve, guarda y borra SOLO la suya: la RLS con
--    dueno_id = (select auth.uid()). Nadie más la lee, ni administración: es
--    el estado de trabajo de una computadora, no un dato de nadie.
-- 3. actualizado lo pone la base (trigger), no el navegador: la hora de la
--    computadora puede estar mal y la hora es lo que se muestra al traerla.
-- 4. No reparte permisos, accesos ni dinero: no lleva auditoría. No va en
--    Realtime. La verificación en dos pasos la pone antes_de_cada_pedido().

create table if not exists public.pareo_dgt_respaldo (
    dueno_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
    copia       jsonb not null check (jsonb_typeof(copia) = 'object' and pg_column_size(copia) < 8000000),
    computadora text not null default '' check (char_length(computadora) <= 120),
    actualizado timestamptz not null default now()
);

comment on table public.pareo_dgt_respaldo is
  'El respaldo automático de «Transmitir sin LiveChess» (pareo-dgt.html): una fila por cuenta, la última copia. Solo la ve y la cambia su dueño.';
comment on column public.pareo_dgt_respaldo.copia is
  'Lo mismo que el .json de «Bajar la copia para otra computadora»: {tipo, version, claves: {pareo-dgt, pareo-dgt-directo, …}}. Sin la clave de Lichess.';
comment on column public.pareo_dgt_respaldo.computadora is
  'Un nombre para reconocer de qué computadora vino (lo da el navegador), solo para mostrarlo.';

alter table public.pareo_dgt_respaldo enable row level security;

create policy pareo_dgt_respaldo_ver on public.pareo_dgt_respaldo for select to authenticated
  using (dueno_id = (select auth.uid()));
create policy pareo_dgt_respaldo_agregar on public.pareo_dgt_respaldo for insert to authenticated
  with check (dueno_id = (select auth.uid()));
create policy pareo_dgt_respaldo_cambiar on public.pareo_dgt_respaldo for update to authenticated
  using (dueno_id = (select auth.uid())) with check (dueno_id = (select auth.uid()));
create policy pareo_dgt_respaldo_borrar on public.pareo_dgt_respaldo for delete to authenticated
  using (dueno_id = (select auth.uid()));

revoke all on public.pareo_dgt_respaldo from anon, public;
revoke truncate, references, trigger on public.pareo_dgt_respaldo from authenticated;
grant select, insert, update, delete on public.pareo_dgt_respaldo to authenticated;

create or replace function interno.pareo_dgt_respaldo_hora()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  new.actualizado := now();
  return new;
end;
$function$;

revoke execute on function interno.pareo_dgt_respaldo_hora() from public, anon, authenticated;

create trigger pareo_dgt_respaldo_hora before insert or update on public.pareo_dgt_respaldo
  for each row execute function interno.pareo_dgt_respaldo_hora();
