-- Metropolitano 2026: un enlace secreto, sin cuenta, para la lista de
-- inscritos del pareo (metropolitano-pareo-enlace.html#t=…).
--
-- Pedido del dueño (9/12/2026), sobre metropolitano-pareo.html: «crear un
-- acceso privado para este espacio»; de las opciones, eligió «Enlace secreto
-- sin cuenta»: un enlace con una clave que abre solo esta lista (para quien
-- hace el pareo, aunque no tenga cuenta), y que se corta cambiando la clave.
-- Es el mismo patrón de la página de la familia (familia_enlaces).
--
-- Qué hay acá:
--   · metropolitano_pareo_enlaces: UNA fila, con el token (64 hex). Sin
--     políticas: nadie la lee desde afuera, ni administración. Reparte
--     acceso, así que lleva el trigger de auditoría.
--   · interno.metropolitano_pareo_filas(): el cuerpo de la lista, de una sola
--     copia, para las dos vías (con cuenta y con el enlace). Mismos campos y
--     misma regla que antes: inscripción activa, jugador, pago no rechazado.
--   · metropolitano_pareo_lista(): igual que antes (el equipo con cuenta),
--     ahora lee de interno.metropolitano_pareo_filas().
--   · metropolitano_pareo_enlace(renovar) / _apagar(): encender (o cambiar:
--     el anterior deja de servir) y apagar. Solo administración (soy_admin()):
--     el enlace saca la lista a gente sin cuenta, y eso lo decide quien
--     administra, no todo el equipo.
--   · metropolitano_pareo_enlace_estado(): si está encendido, desde cuándo y
--     cuándo se abrió por última vez, sin el token. Para el equipo.
--   · metropolitano_pareo_lista_enlace(token): la lista, para anon. Con un
--     token que no es el vigente contesta {ok:false} sin decir más.
--
-- Ver «El enlace sin cuenta de la lista para el pareo» en
-- docs/decisiones/cuentas-y-formularios.md.

create table public.metropolitano_pareo_enlaces (
  id          smallint primary key default 1 check (id = 1),
  token       text not null unique check (token ~ '^[0-9a-f]{64}$'),
  creado      timestamptz not null default now(),
  creado_por  uuid references public.profiles(id) on delete set null,
  visto_at    timestamptz
);
comment on table public.metropolitano_pareo_enlaces is
  'El enlace secreto (uno solo) de la lista para el pareo del Metropolitano 2026. Sin políticas: lo escriben y lo leen solo las funciones metropolitano_pareo_*.';
alter table public.metropolitano_pareo_enlaces enable row level security;
revoke all on public.metropolitano_pareo_enlaces from anon, authenticated;
create trigger auditar after insert or delete or update on public.metropolitano_pareo_enlaces
  for each row execute function interno.auditar();

-- El cuerpo de la lista, de una sola copia. Sin permiso propio: lo deciden las
-- dos funciones públicas que la llaman.
create or replace function interno.metropolitano_pareo_filas()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
             'numero', m.numero,
             'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide,
             'sexo', m.sexo, 'nacimiento_anio', extract(year from m.nacimiento)::int,
             'federacion', m.federacion, 'origen', m.origen,
             'fide_id', m.fide_id, 'titulo', m.titulo,
             'elo_estandar', m.elo_estandar, 'elo_blitz', m.elo_blitz,
             'delegacion', m.delegacion, 'club', m.club,
             'torneos', to_jsonb(m.torneos),
             'pago_al_dia', m.pago_estado in ('verificado', 'no_aplica'))
           order by m.numero)
      from public.metropolitano_inscripciones m
     where m.estado = 'activa' and m.rol = 'jugador' and m.pago_estado is distinct from 'rechazado'), '[]'::jsonb);
$$;
revoke execute on function interno.metropolitano_pareo_filas() from public, anon, authenticated;

create or replace function public.metropolitano_pareo_lista()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador bajan la lista para el pareo.' using errcode = '42501';
  end if;
  return interno.metropolitano_pareo_filas();
end;
$$;
revoke execute on function public.metropolitano_pareo_lista() from public, anon;
grant execute on function public.metropolitano_pareo_lista() to authenticated;

-- Encender el enlace (o, con p_renovar, cambiarlo: el anterior deja de servir).
create function public.metropolitano_pareo_enlace(p_renovar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v record;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración maneja el enlace de la lista para el pareo.' using errcode = '42501';
  end if;
  if p_renovar then delete from public.metropolitano_pareo_enlaces where id = 1; end if;
  insert into public.metropolitano_pareo_enlaces (id, token, creado_por)
  values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), (select auth.uid()))
  on conflict (id) do nothing;
  -- Se vuelve a leer: con el enlace ya encendido, el insert no hace nada.
  select token, creado, visto_at into v from public.metropolitano_pareo_enlaces where id = 1;
  return jsonb_build_object('token', v.token, 'creado', v.creado, 'visto_at', v.visto_at);
end;
$$;
revoke execute on function public.metropolitano_pareo_enlace(boolean) from public, anon;
grant execute on function public.metropolitano_pareo_enlace(boolean) to authenticated;

create function public.metropolitano_pareo_enlace_apagar()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración maneja el enlace de la lista para el pareo.' using errcode = '42501';
  end if;
  delete from public.metropolitano_pareo_enlaces where id = 1;
end;
$$;
revoke execute on function public.metropolitano_pareo_enlace_apagar() from public, anon;
grant execute on function public.metropolitano_pareo_enlace_apagar() to authenticated;

-- Si está encendido, sin el token. Para quien ve la lista con cuenta.
create function public.metropolitano_pareo_enlace_estado()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v record;
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador ven el enlace de la lista para el pareo.' using errcode = '42501';
  end if;
  select creado, visto_at into v from public.metropolitano_pareo_enlaces where id = 1;
  return jsonb_build_object('encendido', found, 'creado', v.creado, 'visto_at', v.visto_at,
                            'puede_manejar', coalesce((select public.soy_admin()), false));
end;
$$;
revoke execute on function public.metropolitano_pareo_enlace_estado() from public, anon;
grant execute on function public.metropolitano_pareo_enlace_estado() to authenticated;

-- La lista con el enlace, sin cuenta.
create function public.metropolitano_pareo_lista_enlace(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$'
     or not exists (select 1 from public.metropolitano_pareo_enlaces where id = 1 and token = p_token) then
    return jsonb_build_object('ok', false, 'error', 'enlace');
  end if;
  update public.metropolitano_pareo_enlaces set visto_at = now() where id = 1;
  return jsonb_build_object('ok', true, 'lista', interno.metropolitano_pareo_filas());
end;
$$;
revoke execute on function public.metropolitano_pareo_lista_enlace(text) from public;
grant execute on function public.metropolitano_pareo_lista_enlace(text) to anon, authenticated;
