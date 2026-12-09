-- Mesa del árbitro: los tableros DGT conectados por USB («Transmitir sin
-- LiveChess»), a la vista del principal y del encargado de transmisión.
--
-- Pedido del dueño (8/12/2026), para el Metropolitano: que «Transmitir sin
-- LiveChess» esté dentro de la Mesa de los árbitros, para configurarlo todo ahí
-- y que el encargado de transmisión vea lo que pasa en todas las mesas. Eligió
-- que los tableros los conecte SOLO el principal (con su cuenta): el encargado
-- mira, no conecta.
--
-- Lo que lee la computadora del USB se quedaba en su navegador. Ahora, con la
-- página abierta dentro de la Mesa (o con ?evento=), cada pocos segundos deja
-- aquí una fila por tablero: la categoría, la ronda, la mesa, los jugadores, las
-- jugadas con el reloj y el reloj, en la misma forma que LiveChess. La Edge
-- Function centroamericano-transmision la lee como una fuente más, y la
-- pantalla del encargado le pone los mismos avisos.
--
-- 1. centroamericano_dgt_usb: una fila por (evento, tablero), el número de bus
--    del tablero. RLS sin ninguna política: nadie la lee ni la escribe por
--    PostgREST. La lee la Edge Function con la clave de servicio (que ya
--    pregunta si quien llama es el principal o un encargado con QR) y la
--    escribe la función de abajo.
-- 2. centroamericano_dgt_publicar(evento, tableros): solo para un evento
--    propio o del equipo (interno.ca_mis_eventos(), la misma regla de toda la
--    Mesa). Deja la lista EXACTAMENTE como llega: un tablero que ya no está
--    (se desconectó el puerto) se borra. Hasta 200 tableros por llamada.
--    No reparte permisos, accesos ni dinero: no lleva auditoría.
-- 3. No va en Realtime: la pantalla vuelve a leer cada 10 s, como con LiveChess.

create table if not exists public.centroamericano_dgt_usb (
    evento      text not null references public.centroamericano_eventos (evento) on delete cascade on update cascade,
    tablero     integer not null check (tablero between 0 and 65535),
    tnr         text not null check (char_length(tnr) between 1 and 40),
    categoria   text not null check (char_length(categoria) between 1 and 120),
    ronda       integer not null check (ronda between 0 and 999),
    mesa        integer check (mesa between 1 and 9999),
    blancas     text check (char_length(blancas) <= 120),
    negras      text check (char_length(negras) <= 120),
    partida     jsonb not null default '{}'::jsonb check (jsonb_typeof(partida) = 'object' and pg_column_size(partida) < 60000),
    actualizado timestamptz not null default now(),
    primary key (evento, tablero)
);

comment on table public.centroamericano_dgt_usb is
  'Lo que lee cada tablero DGT conectado por USB a la Mesa del árbitro (Transmitir sin LiveChess). Lo escribe centroamericano_dgt_publicar; lo lee la Edge Function centroamericano-transmision.';
comment on column public.centroamericano_dgt_usb.tablero is 'El número de bus del tablero DGT (el de la etiqueta).';
comment on column public.centroamericano_dgt_usb.partida is
  'Como una partida de LiveChess: {resultado, reloj: {blancas, negras, corre, hora}, jugadas: ["e4 5398", …]}.';

alter table public.centroamericano_dgt_usb enable row level security;

create index if not exists centroamericano_dgt_usb_actualizado_idx on public.centroamericano_dgt_usb (actualizado);

create or replace function public.centroamericano_dgt_publicar(p_evento text, p_tableros jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_cuantos integer;
begin
  if not coalesce(p_evento in (select interno.ca_mis_eventos()), false) then
    raise exception 'Ese evento no es tuyo ni de tu equipo.' using errcode = '42501';
  end if;
  if p_tableros is null or jsonb_typeof(p_tableros) <> 'array' then
    raise exception 'Falta la lista de tableros.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_tableros) > 200 then
    raise exception 'Son más de 200 tableros.' using errcode = '22023';
  end if;

  -- Exactamente como llega: el tablero que ya no está, se va.
  delete from public.centroamericano_dgt_usb d
   where d.evento = p_evento
     and d.tablero not in (select (x ->> 'tablero')::integer from jsonb_array_elements(p_tableros) x);

  insert into public.centroamericano_dgt_usb as d (evento, tablero, tnr, categoria, ronda, mesa, blancas, negras, partida, actualizado)
  select p_evento, (x ->> 'tablero')::integer, x ->> 'tnr', x ->> 'categoria', coalesce((x ->> 'ronda')::integer, 0),
         nullif((x ->> 'mesa')::integer, 0), nullif(x ->> 'blancas', ''), nullif(x ->> 'negras', ''),
         coalesce(x -> 'partida', '{}'::jsonb), now()
    from jsonb_array_elements(p_tableros) x
  on conflict (evento, tablero) do update
     set tnr = excluded.tnr, categoria = excluded.categoria, ronda = excluded.ronda, mesa = excluded.mesa,
         blancas = excluded.blancas, negras = excluded.negras, partida = excluded.partida, actualizado = now();

  get diagnostics v_cuantos = row_count;
  return v_cuantos;
end;
$function$;

comment on function public.centroamericano_dgt_publicar(text, jsonb) is
  'La computadora de los tableros USB deja la lista de sus tableros (exactamente como llega) en un evento propio o del equipo.';

revoke execute on function public.centroamericano_dgt_publicar(text, jsonb) from public, anon;
grant execute on function public.centroamericano_dgt_publicar(text, jsonb) to authenticated, service_role;
