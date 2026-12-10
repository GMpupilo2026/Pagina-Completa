-- Las cámaras del Metropolitano: qué partidas, rondas y clasificación ve el
-- público junto con la transmisión.
--
-- Pedido del dueño (10/12/2026): «dentro de la sala de control de cámaras,
-- también poder elegir qué partidas se pueden ver en ese lugar, poder publicar
-- alguna ronda o todas, clasificación». Lo elige administración en la sala de
-- control (metropolitano-camaras.html) y lo muestra la página pública de la
-- transmisión (metropolitano-en-vivo.html), debajo del video.
--
-- Por torneo (A, B, U14, BLITZ):
--   - lichess: el número (8 letras) de la transmisión pública de Lichess que
--     arma Pareo para DGT. Esa transmisión ya lleva el retraso que se eligió
--     allá: la página pública la incrusta tal cual y no puede adelantarse.
--   - mesas: "todas", o las mesas que se ven (de 1 a 99, hasta 12), o []: las
--     partidas que se ven. Por número de mesa y no por partida, así la
--     elección sigue valiendo en la ronda siguiente.
--   - rondas: los números de ronda (1 a 11) cuyo pareo y resultados se
--     publican, de chess-results.
--   - clasificacion: si se publica la clasificación de chess-results.
--   - chess: el número del torneo en chess-results (la sala de control lo
--     pone de MetropolitanoReglas.TORNEOS, su única copia). La Edge Function
--     metropolitano-chess-results lo lee DE ACÁ para leer solo lo publicado:
--     la página pública no le dice qué leer. chess-results no deja incrustar
--     sus páginas (X-Frame-Options: DENY), por eso se leen en el servidor.
--
-- 1. metropolitano_transmision.publico (jsonb): lo elegido, en la fila de
--    siempre. La ve el equipo (la política de la tabla); no tiene política de
--    escritura.
-- 2. metropolitano_transmision_publico_poner(p): solo administración, valida
--    la forma entera y la deja EXACTAMENTE como llega (como las set_*).
-- 3. metropolitano_transmision_publico(): lo elegido, para cualquiera (anon):
--    es lo que ya está publicado.
-- 4. La bitácora anota también lo publicado.

-- ---------------------------------------------------------------- 1. la columna
alter table public.metropolitano_transmision
  add column publico jsonb not null default '{}'::jsonb;
comment on column public.metropolitano_transmision.publico is
  'Lo que el público ve junto con las cámaras, por torneo (A, B, U14, BLITZ): {lichess, mesas, rondas, clasificacion, chess}. Lo escribe metropolitano_transmision_publico_poner().';
grant select (publico) on public.metropolitano_transmision to authenticated;

-- ---------------------------------------------------------------- 2. publicar
create function public.metropolitano_transmision_publico_poner(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_t text;
  v_o jsonb;
  v_k text;
  v_x jsonb;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide qué ve el público.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Falta lo que se publica.');
  end if;
  for v_t, v_o in select key, value from jsonb_each(p) loop
    if v_t not in ('A', 'B', 'U14', 'BLITZ') then
      return jsonb_build_object('ok', false, 'error', 'Ese torneo no es del Metropolitano: ' || v_t);
    end if;
    if jsonb_typeof(v_o) <> 'object' then
      return jsonb_build_object('ok', false, 'error', 'Lo de ' || v_t || ' no tiene la forma esperada.');
    end if;
    for v_k in select jsonb_object_keys(v_o) loop
      if v_k not in ('lichess', 'mesas', 'rondas', 'clasificacion', 'chess') then
        return jsonb_build_object('ok', false, 'error', 'No se sabe qué es «' || v_k || '».');
      end if;
    end loop;
    v_x := v_o -> 'lichess';
    if v_x is not null and jsonb_typeof(v_x) <> 'null'
       and (jsonb_typeof(v_x) <> 'string' or v_x #>> '{}' !~ '^[A-Za-z0-9]{8}$') then
      return jsonb_build_object('ok', false, 'error', 'El enlace de Lichess de ' || v_t || ' no es el de una transmisión.');
    end if;
    v_x := v_o -> 'mesas';
    if v_x is not null and not (v_x = '"todas"'::jsonb or (
         jsonb_typeof(v_x) = 'array' and jsonb_array_length(v_x) <= 12
         and not exists (select 1 from jsonb_array_elements(v_x) e
                          where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^[0-9]{1,2}$' or (e #>> '{}')::int < 1)
         and (select count(distinct e) from jsonb_array_elements(v_x) e) = jsonb_array_length(v_x))) then
      return jsonb_build_object('ok', false, 'error', 'Las mesas de ' || v_t || ': «todas» o hasta 12 números de mesa, sin repetir.');
    end if;
    v_x := v_o -> 'rondas';
    if v_x is not null and not (
         jsonb_typeof(v_x) = 'array' and jsonb_array_length(v_x) <= 11
         and not exists (select 1 from jsonb_array_elements(v_x) e
                          where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^[0-9]{1,2}$' or (e #>> '{}')::int not between 1 and 11)
         and (select count(distinct e) from jsonb_array_elements(v_x) e) = jsonb_array_length(v_x)) then
      return jsonb_build_object('ok', false, 'error', 'Las rondas de ' || v_t || ': números del 1 al 11, sin repetir.');
    end if;
    v_x := v_o -> 'chess';
    if v_x is not null and (jsonb_typeof(v_x) <> 'number' or (v_x #>> '{}') !~ '^[1-9][0-9]{0,8}$') then
      return jsonb_build_object('ok', false, 'error', 'El número de chess-results de ' || v_t || ' no es válido.');
    end if;
    v_x := v_o -> 'clasificacion';
    if v_x is not null and jsonb_typeof(v_x) <> 'boolean' then
      return jsonb_build_object('ok', false, 'error', 'La clasificación de ' || v_t || ': sí o no.');
    end if;
  end loop;
  update public.metropolitano_transmision
     set publico = p, cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_transmision_publico_poner(jsonb) from public, anon;
grant execute on function public.metropolitano_transmision_publico_poner(jsonb) to authenticated;

-- ---------------------------------------------------------------- 3. lo publicado
create function public.metropolitano_transmision_publico()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce((select publico from public.metropolitano_transmision where id limit 1), '{}'::jsonb);
$function$;
revoke execute on function public.metropolitano_transmision_publico() from public;
grant execute on function public.metropolitano_transmision_publico() to anon, authenticated;

-- ---------------------------------------------------------------- 4. la bitácora
drop trigger auditar on public.metropolitano_transmision;
create trigger auditar after update on public.metropolitano_transmision
  for each row execute function interno.auditar('camara', 'camaras', 'retraso_s', 'publico');
