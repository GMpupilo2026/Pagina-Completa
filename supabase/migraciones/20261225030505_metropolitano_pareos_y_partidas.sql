-- La página «Pareos y partidas» del Metropolitano 2026 (metropolitano-pareos.html)
-- y lo que administración elige que se vea en ella (metropolitano-publicar.html).
--
-- Pedido del dueño (25/12/2026): «una página web donde se publiquen los pareos
-- del metro con un formato bonito, y que se puedan publicar partidas igual, que
-- yo pueda elegir qué se ve».
--
-- 1. metropolitano_pareos: una sola fila. `publico`, por torneo (A, B, U14, BLITZ):
--      rondas: "todas" (cada una sale sola al aparecer en chess-results) o la
--              lista de las que se ven; [] = ninguna.
--      resultados, elo, federacion, clasificacion: si se ve cada cosa.
--      chess: el número del torneo en chess-results (lo pone la página de
--              MetropolitanoReglas.TORNEOS). La Edge Function
--              metropolitano-chess-results lo lee DE ACÁ: la página pública no
--              le dice qué leer, y lo apagado no sale del servidor.
--    Va aparte de metropolitano_transmision.publico (lo que se ve debajo de las
--    cámaras): son dos páginas y se eligen por separado.
-- 2. metropolitano_partidas: las partidas, con sus jugadas ya comprobadas con
--    chess.js en la página. Nacen ocultas. Una por torneo, ronda y mesa.
-- Nadie escribe directo en ninguna de las dos; lee la tabla solo administración.
-- El público lee con metropolitano_pareos_publico(), que da solo lo visible.

create table public.metropolitano_pareos (
  id boolean primary key default true check (id),
  publico jsonb not null default '{}'::jsonb,
  cambiado_por uuid references auth.users (id) on delete set null,
  cambiado_en timestamptz not null default now()
);
insert into public.metropolitano_pareos (id) values (true);
alter table public.metropolitano_pareos enable row level security;
revoke all on public.metropolitano_pareos from anon, authenticated;
grant select on public.metropolitano_pareos to authenticated;
create policy "administración lee" on public.metropolitano_pareos
  for select to authenticated using ((select public.soy_admin()));
create trigger auditar after update on public.metropolitano_pareos
  for each row execute function interno.auditar('publico');

create table public.metropolitano_partidas (
  id uuid primary key default gen_random_uuid(),
  torneo text not null check (torneo in ('A', 'B', 'U14', 'BLITZ')),
  ronda smallint not null check (ronda between 1 and 11),
  mesa smallint check (mesa between 1 and 300),
  blancas text not null check (char_length(blancas) between 1 and 100),
  negras text not null check (char_length(negras) between 1 and 100),
  elo_blancas smallint check (elo_blancas between 1 and 3500),
  elo_negras smallint check (elo_negras between 1 and 3500),
  resultado text not null default '*' check (resultado in ('1-0', '0-1', '1/2-1/2', '*')),
  jugadas text not null check (char_length(jugadas) between 2 and 6000 and jugadas ~ '^[a-hNBRQKO1-8x=+# -]+$'),
  nota text check (char_length(nota) <= 300),
  visible boolean not null default false,
  destacada boolean not null default false,
  creada_en timestamptz not null default now(),
  cambiada_en timestamptz not null default now(),
  cambiada_por uuid references auth.users (id) on delete set null
);
create unique index metropolitano_partidas_una_por_mesa
  on public.metropolitano_partidas (torneo, ronda, mesa) where mesa is not null;
create index metropolitano_partidas_cambiada_por on public.metropolitano_partidas (cambiada_por);
create index metropolitano_pareos_cambiado_por on public.metropolitano_pareos (cambiado_por);
alter table public.metropolitano_partidas enable row level security;
revoke all on public.metropolitano_partidas from anon, authenticated;
grant select on public.metropolitano_partidas to authenticated;
create policy "administración lee" on public.metropolitano_partidas
  for select to authenticated using ((select public.soy_admin()));

-- Lo que ve cualquiera: lo elegido de los pareos y solo las partidas visibles.
create function public.metropolitano_pareos_publico()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'pareos', coalesce((select publico from public.metropolitano_pareos where id), '{}'::jsonb),
    'partidas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'torneo', x.torneo, 'ronda', x.ronda, 'mesa', x.mesa,
               'blancas', x.blancas, 'negras', x.negras,
               'elo_blancas', x.elo_blancas, 'elo_negras', x.elo_negras,
               'resultado', x.resultado, 'jugadas', x.jugadas, 'nota', x.nota, 'destacada', x.destacada)
             order by x.torneo, x.ronda, x.mesa nulls last, x.creada_en)
        from public.metropolitano_partidas x where x.visible), '[]'::jsonb));
$function$;
revoke execute on function public.metropolitano_pareos_publico() from public;
grant execute on function public.metropolitano_pareos_publico() to anon, authenticated;

-- Qué se ve de los pareos: queda EXACTAMENTE como llega.
create function public.metropolitano_pareos_poner(p jsonb)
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
    raise exception 'Solo administración decide qué se publica.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Falta lo que se publica.' using errcode = '22023';
  end if;
  for v_t, v_o in select key, value from jsonb_each(p) loop
    if v_t not in ('A', 'B', 'U14', 'BLITZ') or jsonb_typeof(v_o) <> 'object' then
      raise exception 'Lo de «%» no tiene la forma esperada.', v_t using errcode = '22023';
    end if;
    for v_k, v_x in select key, value from jsonb_each(v_o) loop
      if v_k in ('resultados', 'elo', 'federacion', 'clasificacion') then
        if jsonb_typeof(v_x) <> 'boolean' then
          raise exception '«%» de %: sí o no.', v_k, v_t using errcode = '22023';
        end if;
      elsif v_k = 'chess' then
        if jsonb_typeof(v_x) <> 'number' or (v_x #>> '{}') !~ '^[1-9][0-9]{0,8}$' then
          raise exception 'El número de chess-results de % no es válido.', v_t using errcode = '22023';
        end if;
      elsif v_k = 'rondas' then
        if v_x <> '"todas"'::jsonb and (jsonb_typeof(v_x) <> 'array' or exists (
             select 1 from jsonb_array_elements(case when jsonb_typeof(v_x) = 'array' then v_x else '[]'::jsonb end) e
              where (e #>> '{}') is null or (e #>> '{}') !~ '^([1-9]|1[01])$')) then
          raise exception 'Las rondas de %: «todas» o números del 1 al 11.', v_t using errcode = '22023';
        end if;
      else
        raise exception 'No se sabe qué es «%».', v_k using errcode = '22023';
      end if;
    end loop;
  end loop;
  update public.metropolitano_pareos
     set publico = p, cambiado_por = (select auth.uid()), cambiado_en = now() where id;
  return (select publico from public.metropolitano_pareos where id);
end;
$function$;
revoke execute on function public.metropolitano_pareos_poner(jsonb) from public, anon;
grant execute on function public.metropolitano_pareos_poner(jsonb) to authenticated;

-- Guarda una o varias partidas: todas o ninguna. Con `id`, corrige esa. Sin
-- `id`, si ya hay una en ese torneo, ronda y mesa, la reemplaza y conserva si se
-- ve, si está destacada y su comentario; si no, la crea (oculta, salvo que
-- `visible` diga otra cosa).
create function public.metropolitano_partidas_guardar(p jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v jsonb;
  v_id uuid;
  n integer := 0;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración guarda partidas.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 200 then
    raise exception 'Van de 1 a 200 partidas por vez.' using errcode = '22023';
  end if;
  for v in select value from jsonb_array_elements(p) loop
    v_id := (v ->> 'id')::uuid;
    if v_id is not null then
      update public.metropolitano_partidas
         set torneo = v ->> 'torneo', ronda = (v ->> 'ronda')::smallint, mesa = (v ->> 'mesa')::smallint,
             blancas = btrim(v ->> 'blancas'), negras = btrim(v ->> 'negras'),
             elo_blancas = (v ->> 'elo_blancas')::smallint, elo_negras = (v ->> 'elo_negras')::smallint,
             resultado = coalesce(v ->> 'resultado', '*'), jugadas = v ->> 'jugadas',
             nota = nullif(btrim(coalesce(v ->> 'nota', '')), ''),
             cambiada_en = now(), cambiada_por = (select auth.uid())
       where id = v_id;
      if not found then
        raise exception 'Esa partida ya no existe.' using errcode = 'P0002';
      end if;
    else
      insert into public.metropolitano_partidas as x
        (torneo, ronda, mesa, blancas, negras, elo_blancas, elo_negras, resultado, jugadas, nota, visible, cambiada_por)
      values (v ->> 'torneo', (v ->> 'ronda')::smallint, (v ->> 'mesa')::smallint,
              btrim(v ->> 'blancas'), btrim(v ->> 'negras'),
              (v ->> 'elo_blancas')::smallint, (v ->> 'elo_negras')::smallint,
              coalesce(v ->> 'resultado', '*'), v ->> 'jugadas',
              nullif(btrim(coalesce(v ->> 'nota', '')), ''),
              coalesce((v ->> 'visible')::boolean, false), (select auth.uid()))
      on conflict (torneo, ronda, mesa) where mesa is not null do update
         set blancas = excluded.blancas, negras = excluded.negras,
             elo_blancas = excluded.elo_blancas, elo_negras = excluded.elo_negras,
             resultado = excluded.resultado, jugadas = excluded.jugadas,
             nota = coalesce(excluded.nota, x.nota),
             cambiada_en = now(), cambiada_por = excluded.cambiada_por;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$function$;
revoke execute on function public.metropolitano_partidas_guardar(jsonb) from public, anon;
grant execute on function public.metropolitano_partidas_guardar(jsonb) to authenticated;

-- Mostrar, ocultar o destacar varias. Lo que llega en null no cambia.
create function public.metropolitano_partidas_marcar(p_ids uuid[], p_visible boolean, p_destacada boolean)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  n integer;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide qué partidas se ven.' using errcode = '42501';
  end if;
  update public.metropolitano_partidas
     set visible = coalesce(p_visible, visible), destacada = coalesce(p_destacada, destacada),
         cambiada_en = now(), cambiada_por = (select auth.uid())
   where id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end;
$function$;
revoke execute on function public.metropolitano_partidas_marcar(uuid[], boolean, boolean) from public, anon;
grant execute on function public.metropolitano_partidas_marcar(uuid[], boolean, boolean) to authenticated;

create function public.metropolitano_partida_borrar(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración borra partidas.' using errcode = '42501';
  end if;
  delete from public.metropolitano_partidas where id = p_id;
  return found;
end;
$function$;
revoke execute on function public.metropolitano_partida_borrar(uuid) from public, anon;
grant execute on function public.metropolitano_partida_borrar(uuid) to authenticated;
