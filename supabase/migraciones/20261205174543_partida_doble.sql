-- Partida doble: dos partidas a la vez contra la misma persona, una con
-- blancas y otra con negras (pedido del dueño, 5/12/2026).
--
-- No hay tabla nueva ni otro reloj: son DOS salas de game_rooms de ajedrez
-- estándar, cada una con su reloj (el trigger de siempre), su Realtime, su
-- Elo y su resultado. Lo único nuevo es que se conocen:
--
--   * desafios.doble — el reto pide las dos partidas. Solo en estándar
--     (desafios_doble_solo_estandar): doble.html junta dos estandar.html.
--   * game_rooms.doble_de — cada sala apunta a su pareja. Lo pone SOLO
--     aceptar_desafio() (avisa con set_config local) y después no cambia:
--     interno.fijar_doble_de() lo borra en cualquier otro insert y lo
--     devuelve a lo que era en cualquier update. Un jugador escribe su sala
--     en cada jugada (game_rooms_update) y no tiene por qué poder
--     emparejarla con otra.
--   * aceptar_desafio() — con un reto doble crea las dos salas en un solo
--     insert (las dos llaves foráneas se revisan al final de la sentencia),
--     quien reta con blancas en la primera y con negras en la segunda, y
--     devuelve la primera. Sin reto doble hace exactamente lo de antes, letra
--     por letra (la definición viva, comprobada contra la base antes de
--     aplicar).
--
-- Ver «Partida doble: dos partidas a la vez contra la misma persona» en
-- docs/decisiones/juegos-y-torneos.md.

alter table public.desafios
  add column if not exists doble boolean not null default false;

alter table public.desafios
  add constraint desafios_doble_solo_estandar check (not doble or modalidad = 'estandar');

alter table public.game_rooms
  add column if not exists doble_de uuid references public.game_rooms(id) on delete set null;

create index if not exists game_rooms_doble_de_idx on public.game_rooms (doble_de) where doble_de is not null;

create or replace function interno.fijar_doble_de()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if TG_OP = 'INSERT' then
    if coalesce(current_setting('ajedrez.creando_doble', true), '') <> 'si' then
      new.doble_de := null;
    end if;
  else
    new.doble_de := old.doble_de;
  end if;
  return new;
end;
$function$;

revoke execute on function interno.fijar_doble_de() from public, anon, authenticated;

drop trigger if exists doble_de_de_partida on public.game_rooms;
create trigger doble_de_de_partida
  before insert or update on public.game_rooms
  for each row execute function interno.fijar_doble_de();

create or replace function public.aceptar_desafio(p_desafio uuid, p_fen text default null::text, p_cartas jsonb default null::jsonb, p_duelo jsonb default null::jsonb, p_variant jsonb default null::jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  d           public.desafios;
  v_blancas   uuid;
  v_negras    uuid;
  v_room      uuid;
  v_pareja    uuid;
  v_fen       text;
begin
  select * into d from public.desafios where id = p_desafio for update;
  if not found then
    raise exception 'Ese desafío ya no existe.' using errcode = '22023';
  end if;
  if d.para_id <> auth.uid() then
    raise exception 'Solo puede aceptar quien recibió el desafío.' using errcode = '42501';
  end if;
  if d.estado <> 'pendiente' then
    raise exception 'Ese desafío ya fue respondido.' using errcode = '22023';
  end if;
  if not public.pueden_jugar_entre_si(d.de_id, d.para_id) then
    raise exception 'Ya no pueden jugar entre sí.' using errcode = '42501';
  end if;

  v_fen := coalesce(nullif(btrim(coalesce(p_fen, '')), ''),
                    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1');

  if d.doble then
    -- Las dos partidas: cada uno juega una con blancas y otra con negras, así
    -- que no hay colores que sortear. Las dos salas nacen en un solo insert,
    -- apuntándose una a la otra.
    v_room := gen_random_uuid();
    v_pareja := gen_random_uuid();
    perform set_config('ajedrez.creando_doble', 'si', true);
    insert into public.game_rooms (
      id, doble_de, variant, white_id, black_id, created_by,
      initial_seconds, increment_seconds, white_time_left, black_time_left,
      fen, cartas_state, duelo_state, variant_state
    ) values
      (v_room, v_pareja, d.modalidad, d.de_id, d.para_id, auth.uid(),
       d.initial_seconds, coalesce(d.increment_seconds, 0), d.initial_seconds, d.initial_seconds,
       v_fen, p_cartas, p_duelo, p_variant),
      (v_pareja, v_room, d.modalidad, d.para_id, d.de_id, auth.uid(),
       d.initial_seconds, coalesce(d.increment_seconds, 0), d.initial_seconds, d.initial_seconds,
       v_fen, p_cartas, p_duelo, p_variant);
    perform set_config('ajedrez.creando_doble', '', true);
  else
    -- Colores al azar: no gana siempre las blancas quien reta.
    if random() < 0.5 then
      v_blancas := d.de_id; v_negras := d.para_id;
    else
      v_blancas := d.para_id; v_negras := d.de_id;
    end if;

    insert into public.game_rooms (
      variant, white_id, black_id, created_by,
      initial_seconds, increment_seconds, white_time_left, black_time_left,
      fen, cartas_state, duelo_state, variant_state
    ) values (
      d.modalidad, v_blancas, v_negras, auth.uid(),
      d.initial_seconds, coalesce(d.increment_seconds, 0), d.initial_seconds, d.initial_seconds,
      v_fen, p_cartas, p_duelo, p_variant
    ) returning id into v_room;
  end if;

  update public.desafios
     set estado = 'aceptado', room_id = v_room, respondido_at = now()
   where id = d.id;

  -- Cualquier otro reto pendiente entre los dos deja de tener sentido.
  update public.desafios
     set estado = 'cancelado', respondido_at = now()
   where estado = 'pendiente'
     and id <> d.id
     and ((de_id = d.de_id and para_id = d.para_id) or (de_id = d.para_id and para_id = d.de_id));

  return v_room;
end;
$function$;

revoke execute on function public.aceptar_desafio(uuid, text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.aceptar_desafio(uuid, text, jsonb, jsonb, jsonb) to authenticated;
