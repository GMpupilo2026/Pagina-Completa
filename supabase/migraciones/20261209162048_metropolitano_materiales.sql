-- Los materiales que necesita el Metropolitano 2026 (metropolitano-materiales.html):
-- tableros, relojes, mesas, sillas, manteles, la numeración de las mesas y lo
-- que el equipo quiera agregar.
--
-- Pedido del dueño (9/12/2026): «que se vayan actualizando automáticamente la
-- cantidad de tableros y relojes, mesas y sillas, manteles y numeración para
-- los torneos», «poder ir agregando o quitando cosas» y «dar un acceso privado
-- para solo ver».
--
-- Qué hay acá:
--   · metropolitano_materiales: cada cosa, con CÓMO se cuenta, no cuántas hacen
--     falta. «por_mesa» se multiplica por las mesas que se juegan a la vez (las
--     cuenta la página con los inscritos y el horario de las bases), «fijo» es
--     una cantidad escrita. Lo que se necesita se deriva de los inscritos, así
--     que no se guarda: se calcula cada vez (ver «Lo que se deriva de otras
--     filas no se guarda» en CLAUDE.md). Sí se guarda cuántas hay ya.
--     La escribe el equipo organizador (metropolitano_en_equipo), con
--     políticas; no reparte acceso ni dinero, así que no lleva auditoría.
--   · metropolitano_materiales_enlaces: los enlaces de solo mirar
--     (metropolitano-materiales-ver.html#k=…), aparte de los de la federación
--     (metropolitano_org_enlaces): quien ve los materiales no tiene por qué ver
--     el avance de la checklist, ni al revés. Reparte acceso: auditoría.
--   · interno.metropolitano_materiales_datos(): lo que pintan las dos páginas,
--     de una sola copia: los jugadores de cada torneo (solo números, sin un
--     nombre) y la lista.
--   · metropolitano_materiales_equipo(): para el equipo.
--   · metropolitano_materiales_ver(token): para anon, con el enlace.
--
-- Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. la lista
create table public.metropolitano_materiales (
  id          bigint generated always as identity primary key,
  nombre      text not null check (char_length(btrim(nombre)) between 1 and 80),
  detalle     text check (detalle is null or char_length(detalle) <= 300),
  calculo     text not null default 'fijo' check (calculo in ('fijo', 'por_mesa')),
  -- Con «por_mesa»: cuántas por cada mesa (2 sillas, 1 tablero, 0,5 manteles
  -- si un mantel cubre dos mesas).
  por_mesa    numeric(6,2) not null default 1 check (por_mesa > 0 and por_mesa <= 100),
  -- Con «fijo»: cuántas.
  cantidad    integer not null default 0 check (cantidad between 0 and 100000),
  -- De repuesto, en porcentaje, encima de lo calculado.
  repuesto    integer not null default 0 check (repuesto between 0 and 100),
  tenemos     integer not null default 0 check (tenemos between 0 and 100000),
  orden       integer not null default 0,
  editado     timestamptz not null default now(),
  editado_por uuid references public.profiles(id) on delete set null
);
comment on table public.metropolitano_materiales is
  'Los materiales del Metropolitano 2026 y cómo se cuenta cada uno. Lo que hace falta lo calcula la página con los inscritos: no se guarda.';
alter table public.metropolitano_materiales enable row level security;
revoke all on public.metropolitano_materiales from public, anon, authenticated;
grant select, insert, update, delete on public.metropolitano_materiales to authenticated;
grant usage on sequence public.metropolitano_materiales_id_seq to authenticated;

-- El permiso no depende de la fila: se pregunta una vez por consulta.
create policy metropolitano_materiales_ver on public.metropolitano_materiales
  for select to authenticated using ((select interno.metropolitano_en_equipo()));
create policy metropolitano_materiales_agregar on public.metropolitano_materiales
  for insert to authenticated with check ((select interno.metropolitano_en_equipo()));
create policy metropolitano_materiales_cambiar on public.metropolitano_materiales
  for update to authenticated using ((select interno.metropolitano_en_equipo()))
  with check ((select interno.metropolitano_en_equipo()));
create policy metropolitano_materiales_quitar on public.metropolitano_materiales
  for delete to authenticated using ((select interno.metropolitano_en_equipo()));

-- Quién la tocó y cuándo: lo pone la base, no el navegador.
create function interno.metropolitano_material_sellar()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.editado := now();
  new.editado_por := (select auth.uid());
  return new;
end;
$$;
revoke execute on function interno.metropolitano_material_sellar() from public, anon, authenticated;
create trigger sellar before insert or update on public.metropolitano_materiales
  for each row execute function interno.metropolitano_material_sellar();

-- Lo de siempre en un torneo: una mesa por partida, con su tablero, sus
-- piezas, su reloj, su mantel, su número y dos sillas. El repuesto es para el
-- reloj que se descarga o la pieza que se pierde. El equipo lo cambia.
insert into public.metropolitano_materiales (nombre, detalle, calculo, por_mesa, repuesto, orden) values
  ('Mesas', 'Una por partida.', 'por_mesa', 1, 0, 10),
  ('Sillas', 'Dos por mesa: una por jugador.', 'por_mesa', 2, 0, 20),
  ('Tableros', null, 'por_mesa', 1, 5, 30),
  ('Juegos de piezas', null, 'por_mesa', 1, 5, 40),
  ('Relojes', 'Digitales, con el incremento de cada ritmo.', 'por_mesa', 1, 5, 50),
  ('Manteles', null, 'por_mesa', 1, 0, 60),
  ('Numeración de las mesas', 'El rótulo con el número de cada mesa.', 'por_mesa', 1, 0, 70);

-- ---------------------------------------------------------------- 2. los enlaces de solo mirar
create table public.metropolitano_materiales_enlaces (
  token      text primary key check (token ~ '^[0-9a-f]{64}$'),
  para       text not null check (char_length(btrim(para)) between 1 and 80),
  creado     timestamptz not null default now(),
  creado_por uuid references public.profiles(id) on delete set null,
  visto_at   timestamptz,
  visitas    integer not null default 0
);
comment on table public.metropolitano_materiales_enlaces is
  'Los enlaces de solo mirar los materiales del Metropolitano 2026. Sin políticas: los escriben y leen solo las funciones metropolitano_materiales_*.';
alter table public.metropolitano_materiales_enlaces enable row level security;
revoke all on public.metropolitano_materiales_enlaces from public, anon, authenticated;
-- Solo al crear y al apagar: cada visita actualiza visto_at y visitas.
create trigger auditar after insert or delete on public.metropolitano_materiales_enlaces
  for each row execute function interno.auditar();

create function public.metropolitano_materiales_enlace_crear(p_para text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina comparte los materiales del Metropolitano.';
  end if;
  if p_para is null or char_length(btrim(p_para)) not between 1 and 80 then
    raise exception 'Escribe para quién es el enlace (hasta 80 letras).';
  end if;
  insert into public.metropolitano_materiales_enlaces (token, para, creado_por)
  values (v_token, btrim(p_para), auth.uid());
  return v_token;
end;
$$;
revoke execute on function public.metropolitano_materiales_enlace_crear(text) from public, anon;
grant execute on function public.metropolitano_materiales_enlace_crear(text) to authenticated;

create function public.metropolitano_materiales_enlace_apagar(p_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina comparte los materiales del Metropolitano.';
  end if;
  delete from public.metropolitano_materiales_enlaces where token = p_token;
end;
$$;
revoke execute on function public.metropolitano_materiales_enlace_apagar(text) from public, anon;
grant execute on function public.metropolitano_materiales_enlace_apagar(text) to authenticated;

create function public.metropolitano_materiales_enlaces_ver()
returns table (token text, para text, creado timestamptz, creado_por text, visto_at timestamptz, visitas integer)
language sql stable security definer set search_path = public as $$
  select e.token, e.para, e.creado, p.full_name, e.visto_at, e.visitas
    from public.metropolitano_materiales_enlaces e
    left join public.profiles p on p.id = e.creado_por
   where coalesce((select interno.metropolitano_coordina()), false)
   order by e.creado desc;
$$;
revoke execute on function public.metropolitano_materiales_enlaces_ver() from public, anon;
grant execute on function public.metropolitano_materiales_enlaces_ver() to authenticated;

-- ---------------------------------------------------------------- 3. lo que pintan las páginas
-- Una sola copia para el equipo y para el enlace. Los jugadores cuentan como
-- en metropolitano_org_inscritos() (inscripción activa, rol jugador), pero
-- TODOS, también los GM, IM y WGM: juegan gratis, pero ocupan una mesa.
create function interno.metropolitano_materiales_datos()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'al_dia', now(),
    'inscritos', (
      select jsonb_object_agg(t.torneo, (
               select count(*) from public.metropolitano_inscripciones i
                where i.estado = 'activa' and i.rol = 'jugador' and t.torneo = any(i.torneos)))
        from unnest(array['A', 'B', 'U14', 'BLITZ']) as t(torneo)),
    'materiales', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'nombre', m.nombre, 'detalle', m.detalle, 'calculo', m.calculo,
               'por_mesa', m.por_mesa, 'cantidad', m.cantidad, 'repuesto', m.repuesto,
               'tenemos', m.tenemos, 'orden', m.orden, 'editado', m.editado)
             order by m.orden, m.id)
        from public.metropolitano_materiales m), '[]'::jsonb));
$$;
revoke execute on function interno.metropolitano_materiales_datos() from public, anon, authenticated;

create function public.metropolitano_materiales_equipo()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    return jsonb_build_object('ok', false);
  end if;
  return interno.metropolitano_materiales_datos()
         || jsonb_build_object('ok', true, 'coordina', coalesce((select interno.metropolitano_coordina()), false));
end;
$$;
revoke execute on function public.metropolitano_materiales_equipo() from public, anon;
grant execute on function public.metropolitano_materiales_equipo() to authenticated;

-- Para anon: la identidad es el token.
create function public.metropolitano_materiales_ver(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_para text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false);
  end if;
  update public.metropolitano_materiales_enlaces
     set visto_at = now(), visitas = visitas + 1
   where token = p_token
  returning para into v_para;
  if not found then return jsonb_build_object('ok', false); end if;
  return interno.metropolitano_materiales_datos() || jsonb_build_object('ok', true, 'para', v_para);
end;
$$;
revoke execute on function public.metropolitano_materiales_ver(text) from public;
grant execute on function public.metropolitano_materiales_ver(text) to anon, authenticated;
