-- Los ayudantes de los materiales del Metropolitano 2026
-- (metropolitano-materiales.html).
--
-- Pedido del dueño (18/12/2026): «hacer usuarios para que puedan llevar el
-- control del check list». Eligió (a) que vean SOLO los materiales, no toda la
-- organización, y (b) que la cuenta la cree quien coordina desde la misma
-- página, con un usuario sin correo y una contraseña que se ve una vez.
--
-- Qué hay acá:
--   · metropolitano_materiales_ayudantes: quién ayuda con los materiales sin
--     ser del equipo organizador. Reparte un permiso: auditoría y VIGILADAS.
--     Sin políticas: la escriben y la leen solo las funciones de abajo.
--   · interno.metropolitano_materiales_ayuda(): el equipo o un ayudante.
--   · Un ayudante VE la página (metropolitano_materiales_equipo() y la
--     checklist del equipo), MARCA la checklist y ANOTA cuántos hay de cada
--     material. Las dos cosas van por funciones que tocan UNA columna
--     (metropolitano_materiales_marcar / _hay), no por la tabla: las
--     políticas de escritura siguen siendo solo del equipo, así que un
--     ayudante no puede cambiar el nombre, la cuenta ni quitar nada aunque lo
--     intente desde la consola.
--   · Quien coordina los agrega, los ve y los quita. La cuenta la crea la Edge
--     Function metropolitano-materiales-usuario, que llama a _agregar con la
--     sesión de quien coordina (la bitácora anota quién fue).
--
-- Ver «Los ayudantes de los materiales» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. la lista
create table public.metropolitano_materiales_ayudantes (
  persona_id  uuid primary key references public.profiles(id) on delete cascade,
  agregado_por uuid references public.profiles(id) on delete set null,
  agregado_en timestamptz not null default now()
);
comment on table public.metropolitano_materiales_ayudantes is
  'Quién ayuda con los materiales del Metropolitano 2026 sin ser del equipo organizador: ve los materiales, marca la checklist y anota cuántos hay. Sin políticas: la escriben y leen las funciones metropolitano_materiales_ayudante*.';
alter table public.metropolitano_materiales_ayudantes enable row level security;
revoke all on public.metropolitano_materiales_ayudantes from public, anon, authenticated;
create trigger auditar after insert or update or delete on public.metropolitano_materiales_ayudantes
  for each row execute function interno.auditar();

-- ---------------------------------------------------------------- 2. quién ayuda
-- El equipo (y administración) siempre; además, quien esté en la lista.
create function interno.metropolitano_materiales_ayuda()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select interno.metropolitano_en_equipo()), false)
      or exists (select 1 from public.metropolitano_materiales_ayudantes a where a.persona_id = (select auth.uid()));
$$;
-- La usa una política: authenticated la necesita.
revoke execute on function interno.metropolitano_materiales_ayuda() from public, anon;
grant execute on function interno.metropolitano_materiales_ayuda() to authenticated;

-- Ver la checklist del equipo: también los ayudantes. Escribirla directo sigue
-- siendo solo del equipo (las otras tres políticas no se tocan).
drop policy metropolitano_equipo_checklist_ver on public.metropolitano_equipo_checklist;
create policy metropolitano_equipo_checklist_ver on public.metropolitano_equipo_checklist
  for select to authenticated using ((select interno.metropolitano_materiales_ayuda()));

-- ---------------------------------------------------------------- 3. lo que pinta la página
-- Igual que antes, pero abre también para los ayudantes y dice si puede
-- editar la lista (el equipo) o solo marcar y anotar (un ayudante).
create or replace function public.metropolitano_materiales_equipo()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select interno.metropolitano_materiales_ayuda()), false) then
    return jsonb_build_object('ok', false);
  end if;
  return interno.metropolitano_materiales_datos()
         || jsonb_build_object('ok', true,
                               'edita', coalesce((select interno.metropolitano_en_equipo()), false),
                               'coordina', coalesce((select interno.metropolitano_coordina()), false));
end;
$$;
revoke execute on function public.metropolitano_materiales_equipo() from public, anon;
grant execute on function public.metropolitano_materiales_equipo() to authenticated;

-- ---------------------------------------------------------------- 4. marcar y anotar
-- Una columna cada una. El sello (editado, editado_por) lo pone el trigger
-- de siempre, con auth.uid() de quien llama.
create function public.metropolitano_materiales_marcar(p_id bigint, p_listo boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select interno.metropolitano_materiales_ayuda()), false) then
    raise exception 'Solo quien ayuda con los materiales del Metropolitano marca la lista.' using errcode = '42501';
  end if;
  if p_listo is null then raise exception 'Falta decir si está listo.'; end if;
  update public.metropolitano_equipo_checklist set listo = p_listo where id = p_id;
  if not found then raise exception 'Eso ya no está en la lista: vuelve a cargar la página.'; end if;
end;
$$;
revoke execute on function public.metropolitano_materiales_marcar(bigint, boolean) from public, anon;
grant execute on function public.metropolitano_materiales_marcar(bigint, boolean) to authenticated;

create function public.metropolitano_materiales_hay(p_id bigint, p_tenemos integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select interno.metropolitano_materiales_ayuda()), false) then
    raise exception 'Solo quien ayuda con los materiales del Metropolitano anota cuántos hay.' using errcode = '42501';
  end if;
  if p_tenemos is null or p_tenemos not between 0 and 100000 then
    raise exception 'Cuántos hay: un número entero, de 0 en adelante.';
  end if;
  update public.metropolitano_materiales set tenemos = p_tenemos where id = p_id;
  if not found then raise exception 'Ese material ya no está en la lista: vuelve a cargar la página.'; end if;
end;
$$;
revoke execute on function public.metropolitano_materiales_hay(bigint, integer) from public, anon;
grant execute on function public.metropolitano_materiales_hay(bigint, integer) to authenticated;

-- ---------------------------------------------------------------- 5. los ayudantes, para quien coordina
create function public.metropolitano_materiales_ayudante_agregar(p_persona uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina agrega ayudantes de los materiales.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_persona) then
    raise exception 'Esa cuenta no existe.';
  end if;
  insert into public.metropolitano_materiales_ayudantes (persona_id, agregado_por)
  values (p_persona, (select auth.uid()))
  on conflict (persona_id) do nothing;
end;
$$;
revoke execute on function public.metropolitano_materiales_ayudante_agregar(uuid) from public, anon;
grant execute on function public.metropolitano_materiales_ayudante_agregar(uuid) to authenticated;

create function public.metropolitano_materiales_ayudante_quitar(p_persona uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina quita ayudantes de los materiales.' using errcode = '42501';
  end if;
  delete from public.metropolitano_materiales_ayudantes where persona_id = p_persona;
end;
$$;
revoke execute on function public.metropolitano_materiales_ayudante_quitar(uuid) from public, anon;
grant execute on function public.metropolitano_materiales_ayudante_quitar(uuid) to authenticated;

-- Un usuario sin correo va sin el dominio (es lo que la persona escribe al
-- entrar); una cuenta con correo de verdad, con el correo entero.
create function public.metropolitano_materiales_ayudantes_ver()
returns table (persona_id uuid, nombre text, usuario text, agregado_en timestamptz, entro boolean)
language sql stable security definer set search_path = '' as $$
  select a.persona_id, coalesce(nullif(btrim(p.full_name), ''), 'Sin nombre'),
         case when lower(u.email) like '%@alumno.ajedrez-integral.com' then split_part(u.email, '@', 1) else u.email end,
         a.agregado_en, u.last_sign_in_at is not null
    from public.metropolitano_materiales_ayudantes a
    join public.profiles p on p.id = a.persona_id
    join auth.users u on u.id = a.persona_id
   where coalesce((select interno.metropolitano_coordina()), false)
   order by a.agregado_en;
$$;
revoke execute on function public.metropolitano_materiales_ayudantes_ver() from public, anon;
grant execute on function public.metropolitano_materiales_ayudantes_ver() to authenticated;
