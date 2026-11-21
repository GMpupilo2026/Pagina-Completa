-- El Elo interno de Ajedrez Integral: uno por modalidad, sin importar el ritmo.
--
-- Cada quien tiene un Elo en cada modalidad de a dos (estándar, crazyhouse,
-- cartas, duelo, niebla, abrazos, camaleón, a ciegas, vampiro, volcanes,
-- misiones). Bala, blitz o rápidas mueven el mismo número: lo pidió así el
-- dueño. Las partidas contra el bot, las de 4 jugadores y el relevo no están
-- en game_rooms y no cuentan.
--
-- Por qué SÍ se guarda (la regla es que lo derivado se calcula): el cambio de
-- cada partida depende del Elo que tenía el RIVAL en ese momento, y eso sale
-- de todas las partidas de todos, que la RLS no le deja ver a nadie. Es un
-- acta, como la nota de un examen: elo_juego lleva el número de hoy y
-- elo_juego_partidas cuánto se movió en cada partida.
--
-- La cuenta, igual que la del rating táctico: arranca en 1200; K = 40 las
-- primeras 20 partidas de esa modalidad, 24 hasta las 60 y 16 después; entre
-- 400 y 3000. Cada jugador usa su propia K.
--
-- Cuenta una partida terminada con resultado y con al menos una jugada de
-- cada lado (en Duelo, una ronda): la que se abandona antes de empezar no
-- mueve nada. La anota un trigger cuando la partida pasa a «finished», una
-- sola vez por sala (índice único).
--
-- Lo que la base NO comprueba, como en el resto de Juegos: que el resultado
-- que escribió el navegador sea el de verdad (si un mate es mate). Quien
-- falsee un resultado también falsea su Elo.
--
-- Nadie escribe estas tablas desde afuera. Las lee cada quien (lo suyo), su
-- profesor, quien supervisa y quien administra; el Elo del rival de una
-- partida sale de elo_de_partida(), que lo da a quien puede ver su nombre.

create table public.elo_juego (
  player_id uuid not null references public.profiles(id) on delete cascade,
  variant text not null,
  elo numeric(7,2) not null default 1200,
  partidas integer not null default 0,
  mejor numeric(7,2) not null default 1200,
  actualizado timestamptz not null default now(),
  primary key (player_id, variant)
);
alter table public.elo_juego enable row level security;
revoke all on public.elo_juego from anon, authenticated;
grant select on public.elo_juego to authenticated;
create policy elo_juego_select on public.elo_juego for select to authenticated using (
  player_id = (select auth.uid())
  or ((select public.soy_supervisor()) and player_id in (select interno.supervisados_por_mi()))
  or (select m.is_admin from public.my_profile() m)
  or player_id in (select interno.alumnos_de((select auth.uid()))));

create table public.elo_juego_partidas (
  id bigint generated always as identity primary key,
  room_id uuid references public.game_rooms(id) on delete set null,
  player_id uuid not null references public.profiles(id) on delete cascade,
  rival_id uuid references public.profiles(id) on delete set null,
  variant text not null,
  puntos numeric(2,1) not null check (puntos in (0, 0.5, 1)),
  antes numeric(7,2) not null,
  despues numeric(7,2) not null,
  rival_antes numeric(7,2) not null,
  en timestamptz not null default now(),
  unique (room_id, player_id)
);
create index elo_juego_partidas_player_idx on public.elo_juego_partidas (player_id, variant, en);
create index elo_juego_partidas_rival_id_fk on public.elo_juego_partidas (rival_id);
alter table public.elo_juego_partidas enable row level security;
revoke all on public.elo_juego_partidas from anon, authenticated;
grant select on public.elo_juego_partidas to authenticated;
create policy elo_juego_partidas_select on public.elo_juego_partidas for select to authenticated using (
  player_id = (select auth.uid())
  or ((select public.soy_supervisor()) and player_id in (select interno.supervisados_por_mi()))
  or (select m.is_admin from public.my_profile() m)
  or player_id in (select interno.alumnos_de((select auth.uid()))));

-- La cuenta de una partida. La usan el trigger y la carga de las partidas que
-- ya se habían jugado (abajo): una sola copia.
create function interno.elo_juego_aplicar(p_sala public.game_rooms, p_en timestamptz)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_medias integer;
  v_eb numeric; v_nb integer;
  v_en numeric; v_nn integer;
  v_pb numeric;
  v_esp numeric;
  v_db numeric; v_dn numeric;
begin
  if p_sala.status <> 'finished' or p_sala.result is null
     or p_sala.white_id is null or p_sala.black_id is null then
    return;
  end if;
  v_medias := case
    when p_sala.variant = 'duelo' then
      case when jsonb_typeof(p_sala.duelo_state -> 'round') = 'number'
           then 2 * greatest((p_sala.duelo_state ->> 'round')::numeric::integer - 1, 0) else 0 end
    when jsonb_typeof(p_sala.moves) = 'array' then jsonb_array_length(p_sala.moves)
    else 0 end;
  if v_medias < 2 then
    return;
  end if;
  if exists (select 1 from public.elo_juego_partidas h where h.room_id = p_sala.id) then
    return;
  end if;

  insert into public.elo_juego (player_id, variant)
  values (p_sala.white_id, p_sala.variant), (p_sala.black_id, p_sala.variant)
  on conflict do nothing;
  -- Las dos filas se toman siempre en el mismo orden: dos partidas que
  -- terminan a la vez con un jugador en común no se traban entre sí.
  perform 1 from public.elo_juego e
    where e.variant = p_sala.variant and e.player_id in (p_sala.white_id, p_sala.black_id)
    order by e.player_id for update;
  select e.elo, e.partidas into v_eb, v_nb from public.elo_juego e
   where e.player_id = p_sala.white_id and e.variant = p_sala.variant;
  select e.elo, e.partidas into v_en, v_nn from public.elo_juego e
   where e.player_id = p_sala.black_id and e.variant = p_sala.variant;

  v_pb := case p_sala.result when 'white' then 1 when 'draw' then 0.5 else 0 end;
  v_esp := 1 / (1 + power(10::numeric, (v_en - v_eb) / 400));
  v_db := least(3000, greatest(400, v_eb
            + (case when v_nb < 20 then 40 when v_nb < 60 then 24 else 16 end) * (v_pb - v_esp)));
  v_dn := least(3000, greatest(400, v_en
            + (case when v_nn < 20 then 40 when v_nn < 60 then 24 else 16 end) * ((1 - v_pb) - (1 - v_esp))));

  update public.elo_juego e
     set elo = v_db, partidas = e.partidas + 1, mejor = greatest(e.mejor, v_db), actualizado = p_en
   where e.player_id = p_sala.white_id and e.variant = p_sala.variant;
  update public.elo_juego e
     set elo = v_dn, partidas = e.partidas + 1, mejor = greatest(e.mejor, v_dn), actualizado = p_en
   where e.player_id = p_sala.black_id and e.variant = p_sala.variant;
  insert into public.elo_juego_partidas (room_id, player_id, rival_id, variant, puntos, antes, despues, rival_antes, en)
  values (p_sala.id, p_sala.white_id, p_sala.black_id, p_sala.variant, v_pb, v_eb, v_db, v_en, p_en),
         (p_sala.id, p_sala.black_id, p_sala.white_id, p_sala.variant, 1 - v_pb, v_en, v_dn, v_eb, p_en);
end;
$function$;
revoke execute on function interno.elo_juego_aplicar(public.game_rooms, timestamptz) from public, anon, authenticated;

-- Al terminar una partida. Si la cuenta fallara, la partida termina igual: un
-- Elo sin anotar se nota y se arregla; una partida que no se puede terminar,
-- no.
create function interno.elo_juego_al_terminar()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  begin
    perform interno.elo_juego_aplicar(new, now());
  exception when others then
    raise warning 'elo_juego: no se pudo anotar la partida %: %', new.id, sqlerrm;
  end;
  return null;
end;
$function$;
revoke execute on function interno.elo_juego_al_terminar() from public, anon, authenticated;
create trigger elo_juego_al_terminar
  after update on public.game_rooms
  for each row
  when (new.status = 'finished' and old.status is distinct from 'finished')
  execute function interno.elo_juego_al_terminar();

-- El Elo de los dos jugadores de una partida, en la modalidad de esa partida,
-- y cuánto se movió con ella (nulo si todavía no terminó o no contó). Lo
-- recibe quien puede ver el nombre de ese jugador (nombres_de_jugadores): los
-- dos que juegan, su profesor, sus compañeros y quien administra.
create function public.elo_de_partida(p_sala uuid)
 returns table (player_id uuid, elo integer, partidas integer, cambio integer)
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select j.id,
         coalesce(round(e.elo), 1200)::integer,
         coalesce(e.partidas, 0),
         (round(h.despues) - round(h.antes))::integer
    from public.game_rooms r
   cross join lateral (values (r.white_id), (r.black_id)) as j(id)
    join public.nombres_de_jugadores(array[r.white_id, r.black_id]) n on n.id = j.id
    left join public.elo_juego e on e.player_id = j.id and e.variant = r.variant
    left join public.elo_juego_partidas h on h.room_id = r.id and h.player_id = j.id
   where r.id = p_sala;
$function$;
revoke execute on function public.elo_de_partida(uuid) from public, anon;
grant execute on function public.elo_de_partida(uuid) to authenticated;

-- Las partidas que ya se habían jugado, en el orden en que se crearon: el
-- Elo arranca con la historia de cada quien y no en 1200 para todos.
do $carga$
declare
  r public.game_rooms;
begin
  for r in select * from public.game_rooms g
            where g.status = 'finished' and g.result is not null
            order by g.created_at, g.id loop
    perform interno.elo_juego_aplicar(r, r.updated_at);
  end loop;
end $carga$;
